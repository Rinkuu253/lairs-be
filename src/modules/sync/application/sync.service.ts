import type { Clock } from '../../../shared/application/ports'
import type { SyncEntryType, SyncResultStatus } from '../../../shared/domain/types'
import type { AuthRepository } from '../../auth/application/ports'
import type { Device } from '../../devices/domain/device'
import type { EmployeeRepository } from '../../employees/application/ports'
import { toDeviceEmployee } from '../../employees/domain/employee'
import type { DiscountRepository } from '../../discounts/application/ports'
import { toPublicDiscount } from '../../discounts/domain/discount'
import type { AddonGroupRepository, AddonRepository, CategoryRepository, MenuItemRepository } from '../../menu/application/ports'
import { toPublicAddon, toPublicAddonGroup, toPublicCategory, toPublicMenuItem } from '../../menu/domain/menu'
import type { OutletProfileRepository, PaymentSettingsRepository, ReceiptSettingsRepository } from '../../settings/application/ports'
import { defaultOutletProfile } from '../../settings/domain/outlet-profile'
import { defaultReceiptSettings } from '../../settings/domain/receipt-settings'
import { defaultPaymentSettings } from '../../settings/domain/payment-settings'
import type { MembersService } from '../../members/application/members.service'
import type { MemberRepository } from '../../members/application/ports'
import { toPublicMember } from '../../members/domain/member'
import type { TableRepository } from '../../tables/application/ports'
import { toPublicTable } from '../../tables/domain/table'
import type { AttendanceService, ClockInPayload, ClockOutPayload } from '../../attendance/application/attendance.service'
import type { CashRecordedPayload, CashRemovedPayload, CashService, OpeningCashChangedPayload } from '../../cash/application/cash.service'
import type { SavedOrderClosedPayload, SavedOrderSavedPayload, SavedOrdersService } from '../../saved-orders/application/saved-orders.service'
import type { BillCancelledPayload, BillSavedPayload, BillsService } from '../../bills/application/bills.service'
import type { TaxesService } from '../../taxes/application/taxes.service'
import { detectOrderFlags, validatePaidOrder, type PaidOrder } from '../domain/order'
import { applyOrderEvent, type OrderEventPayload } from './order-events'
import type { EntryOutcome, SyncEntryRecord, SyncRepository } from './ports'

export interface PushEntry {
  id: string
  type: SyncEntryType
  entityId: string
  createdAt: string
  payload: unknown
}

export interface PushResult {
  id: string
  status: SyncResultStatus
  reason?: string
  flags?: string[]
  /** Hanya bila nomor struk diganti server karena sudah dipakai order lain. */
  number?: string
}

const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' && err !== null && ((err as { code?: string }).code === '23505' ||
    (err as { cause?: { code?: string } }).cause?.code === '23505')

/** Cursor pull dimundurkan sedikit agar tulisan yang bersamaan tidak terlewat. */
const CURSOR_OVERLAP_MS = 5_000

/** Urutan struk yang dikirim saat pull: cukup hari ini dan beberapa hari ke belakang. */
const RECEIPT_SEQUENCE_WINDOW_MS = 3 * 24 * 3600_000

export class SyncService {
  constructor(
    private readonly repo: SyncRepository,
    private readonly auth: AuthRepository,
    private readonly employees: EmployeeRepository,
    private readonly categories: CategoryRepository,
    private readonly menuItems: MenuItemRepository,
    private readonly receipts: ReceiptSettingsRepository,
    private readonly clock: Clock,
    private readonly tables: TableRepository,
    private readonly payments: PaymentSettingsRepository,
    private readonly master: {
      addons: AddonRepository
      addonGroups: AddonGroupRepository
      discounts: DiscountRepository
      profiles: OutletProfileRepository
      members: MemberRepository
      memberService: MembersService
    },
    private readonly ops: {
      taxes: TaxesService
      attendance: AttendanceService
      cash: CashService
      savedOrders: SavedOrdersService
      bills: BillsService
    },
  ) {}

  async pull(device: Device, since: Date | null) {
    const now = this.clock.now()
    const [tenant, cats, items, emps, receiptSettings, tables, paymentSettings, addons, discounts, profile, members, memberSettings] = await Promise.all([
      this.auth.findTenantById(device.tenantId),
      this.categories.changedSince(device.tenantId, since),
      this.menuItems.changedSince(device.tenantId, since),
      this.employees.changedSince(device.tenantId, since),
      this.receipts.get(device.tenantId),
      this.tables.changedSince(device.tenantId, since),
      this.payments.get(device.tenantId),
      this.master.addons.changedSince(device.tenantId, since),
      this.master.discounts.changedSince(device.tenantId, since),
      this.master.profiles.get(device.tenantId),
      this.master.members.changedSince(device.tenantId, since),
      this.master.memberService.settings(device.tenantId),
    ])
    const [taxRules, savedOrders, voidedOrders, addonGroups, attendances, receiptSequences, rejectedEntries, bills] = await Promise.all([
      this.ops.taxes.list(device.tenantId),
      this.ops.savedOrders.changedSince(device.tenantId, since),
      this.repo.voidedSince(device.tenantId, since),
      this.master.addonGroups.changedSince(device.tenantId, since),
      this.ops.attendance.current(device.tenantId, now),
      this.repo.lastReceiptSequences(device.tenantId, device.code, new Date(now.getTime() - RECEIPT_SEQUENCE_WINDOW_MS)),
      this.repo.rejectedOrderEntries(device.tenantId, device.id),
      this.ops.bills.changedSince(device.tenantId, since),
    ])
    return {
      cursor: new Date(now.getTime() - CURSOR_OVERLAP_MS).toISOString(),
      serverTime: now.toISOString(),
      tenant: { id: tenant!.id, name: tenant!.name },
      device: { id: device.id, code: device.code, name: device.name },
      categories: cats.map(toPublicCategory),
      menuItems: items.map(toPublicMenuItem),
      employees: emps.map(toDeviceEmployee),
      receiptSettings: receiptSettings ?? defaultReceiptSettings(),
      outletProfile: profile ?? defaultOutletProfile(tenant!.name),
      addons: addons.map(toPublicAddon),
      addonGroups: addonGroups.map(toPublicAddonGroup),
      discounts: discounts.map(toPublicDiscount),
      tables: tables.map(toPublicTable),
      paymentSettings: paymentSettings ?? defaultPaymentSettings(),
      members: members.map(toPublicMember),
      memberSettings,
      /** Selalu daftar lengkap (bukan perubahan saja): ganti seluruh aturan pajak di perangkat. */
      taxRules,
      savedOrders,
      /** Open bill: tanpa `since` hanya yang belum dibayar, dengan `since` yang berubah. */
      bills,
      /** Order yang dibatalkan sejak `since` (dari dashboard atau perangkat lain): tandai batal di salinan lokal. */
      voidedOrders,
      /** Selalu lengkap: absensi hari bisnis ini + yang belum absen pulang, dari semua perangkat. */
      attendances,
      /** Perangkat yang didaftarkan ulang dengan kode sama melanjutkan nomor struk dari sini. */
      receiptSequences,
      /** Transaksi yang ditolak dan belum tersimpan: perangkat yang mengira sudah terkirim mengirim ulang. */
      rejectedEntries,
    }
  }

  /** Entri diproses berurutan; hasil per entri, satu entri gagal tidak menggagalkan yang lain. */
  async push(device: Device, entries: PushEntry[]): Promise<PushResult[]> {
    const seen = await this.repo.findEntries(
      device.tenantId,
      entries.map((e) => e.id),
    )
    const results: PushResult[] = []
    for (const entry of entries) {
      const prev = seen.get(entry.id)
      // Yang dulu ditolak diproses ulang. Menjawab `duplicate` membuat perangkat mengira datanya sudah tersimpan.
      if (prev && prev.status !== 'rejected') {
        results.push({ id: entry.id, status: 'duplicate' })
        continue
      }
      const r = await this.applyOrResolve(device, entry)
      results.push(r)
      seen.set(entry.id, this.record(device, entry, r.status, r.reason))
    }
    return results
  }

  /**
   * Unique violation belum tentu kiriman ganda: bisa juga nomor struk yang direbut order lain pada saat bersamaan.
   * `duplicate` hanya dijawab bila entrinya memang sudah diterima; selain itu dicoba sekali lagi, lalu ditolak.
   */
  private async applyOrResolve(device: Device, entry: PushEntry): Promise<PushResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.apply(device, entry)
      } catch (err) {
        if (!isUniqueViolation(err)) throw err
        const stored = (await this.repo.findEntries(device.tenantId, [entry.id])).get(entry.id)
        if (stored && stored.status !== 'rejected') return { id: entry.id, status: 'duplicate' }
      }
    }
    return this.reject(device, entry, 'ID data sudah dipakai data lain')
  }

  /** Nomor sudah dipakai order lain: tambahkan akhiran, mis. KSR1-20261129-0001-2. */
  private async freeOrderNumber(tenantId: string, number: string): Promise<string> {
    for (let n = 2; ; n++) {
      const candidate = `${number}-${n}`
      if (!(await this.repo.orderNumberTaken(tenantId, candidate))) return candidate
    }
  }

  private record(device: Device, e: PushEntry, status: SyncResultStatus, reason?: string): SyncEntryRecord {
    return {
      id: e.id,
      tenantId: device.tenantId,
      deviceId: device.id,
      type: e.type,
      entityId: e.entityId,
      status,
      reason: reason ?? null,
    }
  }

  private async reject(device: Device, e: PushEntry, reason: string): Promise<PushResult> {
    await this.repo.recordEntry(this.record(device, e, 'rejected', reason))
    return { id: e.id, status: 'rejected', reason }
  }

  private async apply(device: Device, e: PushEntry): Promise<PushResult> {
    switch (e.type) {
      case 'order.paid':
        return this.applyPaid(device, e, e.payload as PaidOrder)
      case 'order.voided':
      case 'order.refunded': {
        const p = e.payload as OrderEventPayload
        const outcome = await applyOrderEvent(
          { repo: this.repo, employees: this.employees },
          { tenantId: device.tenantId, type: e.type === 'order.voided' ? 'void' : 'refund', source: 'device', payload: p },
          (status, reason) => this.record(device, e, status, reason),
        )
        if (outcome.status === 'rejected') return this.reject(device, e, outcome.reason!)
        return { id: e.id, ...outcome }
      }
      case 'shift.opened': {
        const p = e.payload as { id: string; employeeId: string; deviceId: string; openedAt: string; openingCash: number }
        if (p.deviceId !== device.id) return this.reject(device, e, 'shift.deviceId tidak sama dengan perangkat')
        if (await this.repo.shiftExists(device.tenantId, p.id)) {
          await this.repo.recordEntry(this.record(device, e, 'duplicate'))
          return { id: e.id, status: 'duplicate' }
        }
        await this.repo.insertShift(this.record(device, e, 'ok'), {
          id: p.id,
          tenantId: device.tenantId,
          deviceId: device.id,
          employeeId: p.employeeId,
          openedAt: new Date(p.openedAt),
          openingCash: p.openingCash,
        })
        return { id: e.id, status: 'ok' }
      }
      case 'shift.closed': {
        const p = e.payload as { id: string; closedAt: string; closingCash: number; expectedCash: number; difference: number }
        if (p.closingCash - p.expectedCash !== p.difference)
          return this.reject(device, e, 'difference harus closingCash - expectedCash')
        const ok = await this.repo.closeShift(this.record(device, e, 'ok'), device.tenantId, p.id, {
          closedAt: new Date(p.closedAt),
          closingCash: p.closingCash,
          expectedCash: p.expectedCash,
          difference: p.difference,
        })
        if (!ok) return this.reject(device, e, 'Shift tidak ditemukan; kirim shift.opened lebih dulu')
        return { id: e.id, status: 'ok' }
      }
      case 'member.created': {
        const p = e.payload as Parameters<MembersService['createFromDevice']>[1]
        if (e.entityId !== p.id) return this.reject(device, e, 'entityId harus sama dengan member id')
        const r = await this.master.memberService.createFromDevice(device.tenantId, p)
        if (r.status === 'rejected') return this.reject(device, e, r.reason)
        const flags = r.status === 'conflict' ? r.flags : undefined
        await this.repo.recordEntry(this.record(device, e, r.status, flags?.join(',')))
        return flags ? { id: e.id, status: r.status, flags } : { id: e.id, status: r.status }
      }
      case 'attendance.clock_in':
        return this.applyOp(device, e, (rec) => this.ops.attendance.clockIn(device, e.payload as ClockInPayload, rec))
      case 'attendance.clock_out':
        return this.applyOp(device, e, (rec) => this.ops.attendance.clockOut(device, e.payload as ClockOutPayload, rec))
      case 'shift.opening_cash_changed':
        return this.applyOp(device, e, (rec) => this.ops.cash.changeOpeningCash(device, e.payload as OpeningCashChangedPayload, rec))
      case 'cash.recorded':
        return this.applyOp(device, e, (rec) => this.ops.cash.recordMovement(device, e.payload as CashRecordedPayload, rec))
      case 'cash.removed':
        return this.applyOp(device, e, (rec) => this.ops.cash.removeMovement(device, e.payload as CashRemovedPayload, rec))
      case 'saved_order.saved':
        return this.applyOp(device, e, (rec) => this.ops.savedOrders.save(device, e.payload as SavedOrderSavedPayload, rec))
      case 'saved_order.closed':
        return this.applyOp(device, e, (rec) => this.ops.savedOrders.close(device, e.payload as SavedOrderClosedPayload, rec))
      case 'bill.saved':
        return this.applyOp(device, e, (rec) => this.ops.bills.save(device, e.payload as BillSavedPayload, rec))
      case 'bill.cancelled':
        return this.applyOp(device, e, (rec) => this.ops.bills.cancel(device, e.payload as BillCancelledPayload, rec))
      default:
        return this.reject(device, e, `Tipe entri tidak dikenal: ${String(e.type)}`)
    }
  }

  /**
   * Entri modul lain: payload.id harus sama dengan entityId. Modul menulis data + sync_entries
   * dalam satu transaksi untuk hasil ok; duplicate dan rejected dicatat di sini.
   */
  private async applyOp(
    device: Device,
    e: PushEntry,
    run: (record: (status: 'ok' | 'duplicate' | 'rejected', reason?: string) => SyncEntryRecord) => Promise<EntryOutcome>,
  ): Promise<PushResult> {
    const id = (e.payload as { id?: string }).id
    if (id !== e.entityId) return this.reject(device, e, 'entityId harus sama dengan payload.id')
    const r = await run((status, reason) => this.record(device, e, status, reason))
    if (r.status === 'rejected') return this.reject(device, e, r.reason!)
    if (r.status === 'duplicate') await this.repo.recordEntry(this.record(device, e, 'duplicate'))
    return { id: e.id, status: r.status }
  }

  private async applyPaid(device: Device, e: PushEntry, p: PaidOrder): Promise<PushResult> {
    if (e.entityId !== p.order.id) return this.reject(device, e, 'entityId harus sama dengan order.id')
    if (await this.repo.orderExists(device.tenantId, p.order.id)) {
      await this.repo.recordEntry(this.record(device, e, 'duplicate'))
      return { id: e.id, status: 'duplicate' }
    }
    const errors = validatePaidOrder(p, { deviceId: device.id, deviceCode: device.code })
    if (errors.length > 0) return this.reject(device, e, errors.join('; '))
    // Uangnya sudah diterima, jadi nomor bentrok tidak menolak transaksi: nomornya diganti dan ditandai.
    const numberTaken = await this.repo.orderNumberTaken(device.tenantId, p.order.number)
    const number = numberTaken ? await this.freeOrderNumber(device.tenantId, p.order.number) : p.order.number

    const menuIds = [...new Set(p.items.flatMap((i) => (i.menuItemId ? [i.menuItemId] : [])))]
    const empIds = p.order.employeeId ? [p.order.employeeId] : []
    const [menu, emps, member, pointsPaused] = await Promise.all([
      this.menuItems.findManyByIds(device.tenantId, menuIds),
      this.employees.findManyByIds(device.tenantId, empIds),
      p.order.memberId ? this.master.members.findById(device.tenantId, p.order.memberId) : null,
      p.order.memberId ? this.master.memberService.pointsPausedAt(device.tenantId, new Date(p.order.paidAt)) : false,
    ])
    const flags = detectOrderFlags(p, {
      receivedAt: this.clock.now(),
      knownMenuItemIds: new Set(menu.filter((m) => !m.deleted).map((m) => m.id)),
      knownEmployeeIds: new Set(emps.map((x) => x.id)),
      memberKnown: !p.order.memberId || !!member,
      memberPoints: member?.points,
      pointsPaused,
    })
    // Dibayar saat poin dibekukan: tidak menambah poin, walau perangkat belum tahu atau baru mengirim sekarang.
    const order: PaidOrder = { ...p, order: { ...p.order, number, ...(pointsPaused ? { pointsEarned: 0 } : {}) } }
    // Pesanan tersimpan yang sama sudah dibayar lewat order lain: kemungkinan dobel, tinjau dan void salah satu.
    if (p.order.savedOrderId && (await this.repo.otherOrderForSavedOrder(device.tenantId, p.order.savedOrderId, p.order.id)))
      flags.push('saved_order_paid_twice')
    if (numberTaken) flags.push('receipt_number_conflict')
    if (p.order.billId && (await this.ops.bills.paidTwice(device.tenantId, p.order.billId, p.billLineIds ?? []))) flags.push('bill_paid_twice')
    const status: SyncResultStatus = flags.length > 0 ? 'conflict' : 'ok'
    await this.repo.insertPaidOrder(this.record(device, e, status, flags.join(',') || undefined), order, {
      tenantId: device.tenantId,
      outletId: device.outletId,
      flags,
    })
    return {
      id: e.id,
      status,
      ...(flags.length > 0 ? { flags } : {}),
      ...(numberTaken ? { number } : {}),
    }
  }
}
