import type { Clock } from '../../../shared/application/ports'
import type { Device } from '../../devices/domain/device'
import type { EntryOutcome, EntryRecorder } from '../../sync/application/ports'
import { alreadyPaid, applyCancel, applyChange, toPublicBill, type Bill, type BillLine, type BillMember, type BillStatus } from '../domain/bill'
import type { BillRepository } from './ports'

export interface BillSavedPayload {
  id: string
  customerName: string
  openedAt: string
  savedAt: string
  orderType: 'dine_in' | 'take_away'
  table: string | null
  lines: BillLine['line'][]
  removedLineIds: string[]
  orderDiscount?: unknown
  member?: BillMember | null
  employeeId?: string | null
}
export interface BillCancelledPayload {
  id: string
  cancelledAt: string
  lineIds: string[]
  reason: string
  employeeId?: string | null
}

export class BillsService {
  constructor(
    private readonly repo: BillRepository,
    private readonly clock: Clock,
  ) {}

  /** Selalu diterima walau open bill sudah dimatikan: perangkat bisa membuat bill saat offline sebelum pengaturan berubah. */
  async save(device: Device, p: BillSavedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const change = {
      customerName: p.customerName.trim(),
      orderType: p.orderType,
      tableName: p.table,
      orderDiscount: p.orderDiscount ?? null,
      member: p.member ?? null,
      lines: p.lines,
      removedLineIds: p.removedLineIds,
    }
    await this.repo.upsert(
      record('ok'),
      {
        id: p.id,
        tenantId: device.tenantId,
        outletId: device.outletId,
        deviceId: device.id,
        employeeId: p.employeeId ?? null,
        customerName: change.customerName,
        orderType: change.orderType,
        tableName: change.tableName,
        lines: [],
        orderDiscount: change.orderDiscount,
        member: change.member,
        status: 'open',
        openedAt: new Date(p.openedAt),
        closedAt: null,
        cancelReason: null,
        cancelledBy: null,
        updatedAt: this.clock.now(),
      },
      (b) => applyChange(b, change, new Date(p.savedAt)),
    )
    return { status: 'ok' }
  }

  async cancel(device: Device, p: BillCancelledPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const b = await this.repo.findById(device.tenantId, p.id)
    if (!b) return { status: 'rejected', reason: 'Bill tidak ditemukan; kirim bill.saved lebih dulu' }
    if (b.status !== 'open') return { status: 'duplicate' }
    await this.repo.upsert(record('ok'), b, (cur) =>
      applyCancel(cur, p.lineIds, { reason: p.reason, employeeId: p.employeeId ?? null, at: new Date(p.cancelledAt) }),
    )
    return { status: 'ok' }
  }

  /** Baris bill yang sama sudah dibayar lewat order lain: kemungkinan dobel. */
  async paidTwice(tenantId: string, billId: string, lineIds: string[]): Promise<boolean> {
    const b = await this.repo.findById(tenantId, billId)
    return !!b && alreadyPaid(b, lineIds)
  }

  async changedSince(tenantId: string, since: Date | null) {
    return (await this.repo.changedSince(tenantId, since)).map(toPublicBill)
  }

  async list(tenantId: string, status?: BillStatus) {
    return (await this.repo.list(tenantId, status)).map(toPublicBill)
  }
}
