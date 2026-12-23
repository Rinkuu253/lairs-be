import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { DevicesService } from '../../devices/application/devices.service'
import type { PushResult as PushResultT, SyncService } from '../application/sync.service'
import { Discount } from '../../discounts/presentation/discounts.routes'
import { Member, MemberSettings } from '../../members/presentation/members.routes'
import { AddonGroup, Category, MenuItem, SharedAddon } from '../../menu/presentation/menu.routes'
import { OutletProfile, PaymentSettings, ReceiptSettings } from '../../settings/presentation/settings.routes'
import { DiningTable } from '../../tables/presentation/tables.routes'
import { Bill } from '../../bills/presentation/bills.routes'
import { SavedOrder } from '../../saved-orders/presentation/saved-orders.routes'
import { TaxRule } from '../../taxes/presentation/taxes.routes'
import { payloadErrors, PushBody, PushResult } from './sync.schemas'

const PullResponse = t.Object({
  cursor: t.String(),
  serverTime: t.String(),
  tenant: t.Object({ id: t.String(), name: t.String() }),
  device: t.Object({ id: t.String(), code: t.String(), name: t.String() }),
  categories: t.Array(Category),
  menuItems: t.Array(MenuItem),
  employees: t.Array(
    t.Object({
      id: t.String(),
      name: t.String(),
      role: t.String(),
      pinHash: t.String(),
      pinSalt: t.String(),
      active: t.Boolean(),
    }),
  ),
  receiptSettings: ReceiptSettings,
  outletProfile: OutletProfile,
  addons: t.Array(SharedAddon),
  addonGroups: t.Array(AddonGroup),
  discounts: t.Array(Discount),
  tables: t.Array(DiningTable),
  paymentSettings: PaymentSettings,
  members: t.Array(Member),
  memberSettings: MemberSettings,
  taxRules: t.Array(TaxRule, { description: 'Selalu daftar lengkap aturan pajak hidup; ganti seluruh daftar di perangkat' }),
  voidedOrders: t.Array(
    t.Object({ orderId: t.String(), voidedAt: t.String(), reason: t.String() }),
    { description: 'Order yang dibatalkan sejak `since` (semua bila kosong). Perangkat menandai order lokal batal supaya laporan lokal tidak menghitungnya.' },
  ),
  attendances: t.Array(
    t.Object({
      id: t.String(),
      employeeId: t.String(),
      employeeName: t.String(),
      role: t.String(),
      businessDate: t.String(),
      clockInAt: t.String({ format: 'date-time' }),
      clockOutAt: t.Nullable(t.String({ format: 'date-time' })),
    }),
    { description: 'Selalu lengkap: absensi hari bisnis ini ditambah sesi yang belum absen pulang, dari semua perangkat' },
  ),
  receiptSequences: t.Array(t.Object({ date: t.String({ examples: ['2026-12-23'] }), seq: t.Integer() }), {
    description: 'Urutan struk tertinggi per tanggal untuk kode perangkat ini, 3 hari terakhir. Penghitung lokal tidak boleh lebih kecil.',
  }),
  rejectedEntries: t.Array(t.Object({ id: t.String(), reason: t.Nullable(t.String()) }), {
    description: 'Entri order.* dari perangkat ini yang ditolak dan belum tersimpan. Bila di perangkat tercatat terkirim, kirim ulang dengan id yang sama.',
  }),
  savedOrders: t.Array(SavedOrder, { description: 'Tanpa since: yang masih open. Dengan since: yang berubah (status bukan open = hapus dari perangkat)' }),
  bills: t.Array(Bill, { description: 'Open bill. Tanpa since: yang belum dibayar. Dengan since: yang berubah (status bukan open = hapus dari perangkat). `lines` hanya yang belum dibayar' }),
})

export const syncRoutes = (auth: ReturnType<typeof authPlugin>, svc: SyncService, devices: DevicesService) =>
  new Elysia({ prefix: '/sync', tags: ['Sinkronisasi'] })
    .use(auth)
    .get('/pull', async ({ device, query }) => {
      const since = query.since ? new Date(query.since) : null
      const data = await svc.pull(device, since && !Number.isNaN(since.getTime()) ? since : null)
      await devices.touchSync(device.id)
      return ok(data)
    }, {
      device: true,
      query: t.Object({ since: t.Optional(t.String({ description: 'cursor dari pull sebelumnya; kosong = semua' })) }),
      response: { 200: Envelope(PullResponse), ...Errors(401) },
      detail: { summary: 'Tarik data untuk perangkat kasir', description: 'Menu, kategori, add-on, diskon, meja, member, karyawan (dengan hash PIN), pengaturan, aturan pajak (`taxRules`, selalu lengkap), absensi hari ini, dan pesanan tersimpan. Kirim `since` = `cursor` dari pull sebelumnya untuk perubahan saja; upsert berdasarkan id dan hapus yang `deleted`.' },
    })
    .post('/push', async ({ device, body }) => {
      const results: PushResultT[] = new Array(body.entries.length)
      const valid: { idx: number; entry: (typeof body.entries)[number] }[] = []
      body.entries.forEach((entry, idx) => {
        const err = payloadErrors(entry.type, entry.payload)
        if (err) results[idx] = { id: entry.id, status: 'rejected', reason: err }
        else valid.push({ idx, entry })
      })
      const applied = await svc.push(device, valid.map((v) => v.entry))
      valid.forEach((v, i) => (results[v.idx] = applied[i]!))
      await devices.touchSync(device.id)
      return ok({ results })
    }, {
      device: true,
      body: PushBody,
      response: { 200: Envelope(t.Object({ results: t.Array(PushResult) })), ...Errors(400, 401) },
      detail: { summary: 'Kirim antrean outbox perangkat', description: 'Maksimal 100 entri, diproses berurutan, idempoten per `entries[].id`. Hasil per entri: `ok`, `duplicate` (sudah pernah diterima), `conflict` (diterima tetapi ditandai untuk ditinjau, lihat `flags`), atau `rejected` (lihat `reason`; belum tersimpan, boleh dikirim ulang dengan id yang sama dan akan diproses lagi). Payload per tipe ada di skema komponen `*Payload`.\n\nTipe: `order.paid`, `order.voided`, `order.refunded`, `shift.opened`, `shift.closed`, `shift.opening_cash_changed`, `cash.recorded`, `cash.removed`, `attendance.clock_in`, `attendance.clock_out`, `saved_order.saved`, `saved_order.closed`, `bill.saved`, `bill.cancelled`, `member.created`.' },
    })
