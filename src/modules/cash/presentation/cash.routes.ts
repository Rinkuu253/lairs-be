import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { CashService } from '../application/cash.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis dari waktu buka shift', examples: ['2026-12-17'] })
const Time = t.String({ format: 'date-time' })

export const ShiftSummary = t.Object(
  {
    id: t.String({ format: 'uuid' }),
    deviceId: t.String({ format: 'uuid' }),
    deviceCode: t.String({ examples: ['KSR1'] }),
    employeeId: t.String({ format: 'uuid' }),
    employeeName: t.Nullable(t.String()),
    openedAt: Time,
    closedAt: t.Nullable(Time, { description: 'null = shift masih berjalan' }),
    openingCash: t.Integer({ description: 'Modal awal terakhir (setelah semua perubahan)' }),
    closingCash: t.Nullable(t.Integer({ description: 'Uang yang dihitung kasir saat tutup' })),
    expectedCash: t.Nullable(t.Integer({ description: 'Kas seharusnya menurut perangkat saat tutup' })),
    difference: t.Nullable(t.Integer({ description: 'closingCash - expectedCash' })),
    orderCount: t.Integer({ description: 'Order lunas yang tidak dibatalkan' }),
    omzet: t.Integer({ description: 'Jumlah total - pajak (aturan omzet dashboard)' }),
    cashSales: t.Integer({ description: 'Pembayaran tunai' }),
    cashIn: t.Integer({ description: 'Kas masuk yang belum dihapus' }),
    cashOut: t.Integer({ description: 'Kas keluar yang belum dihapus' }),
    serverExpectedCash: t.Integer({ description: 'openingCash + cashSales + cashIn - cashOut, dihitung server' }),
  },
  { title: 'ShiftSummary' },
)

const ShiftDetail = t.Object({
  shift: ShiftSummary,
  cashMovements: t.Array(
    t.Object({
      id: t.String({ format: 'uuid' }),
      shiftId: t.String({ format: 'uuid' }),
      employeeId: t.Nullable(t.String()),
      type: t.Union([t.Literal('in'), t.Literal('out')]),
      amount: t.Integer(),
      note: t.String({ examples: ['Beli es batu'] }),
      createdAt: Time,
      removedAt: t.Nullable(Time, { description: 'Terisi bila kasir menghapus catatan ini' }),
    }),
  ),
  openingCashChanges: t.Array(
    t.Object({
      id: t.String({ format: 'uuid' }),
      employeeId: t.Nullable(t.String()),
      previousAmount: t.Integer(),
      newAmount: t.Integer(),
      reason: t.Nullable(t.String()),
      changedAt: Time,
    }),
  ),
  payments: t.Array(t.Object({ method: t.String({ examples: ['cash'] }), amount: t.Integer(), count: t.Integer() })),
})

export const cashRoutes = (auth: ReturnType<typeof authPlugin>, svc: CashService) =>
  new Elysia({ prefix: '/shifts', tags: ['Rekap kas'] })
    .use(auth)
    .get('/', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query)), {
      owner: true,
      query: t.Object({ from: DateOnly, to: DateOnly }),
      response: { 200: Envelope(t.Array(ShiftSummary)), ...Errors(400, 401, 422) },
      detail: {
        summary: 'Daftar shift dan rekap kas',
        description:
          'Satu baris per shift yang dibuka di rentang hari bisnis, terbaru dulu. Modal awal, kas masuk/keluar, dan tutup shift ditulis perangkat lewat `/sync/push` (`shift.opened`, `shift.opening_cash_changed`, `cash.recorded`, `cash.removed`, `shift.closed`).',
      },
    })
    .get('/:id', async ({ owner, params }) => ok(await svc.detail(owner.tenantId, params.id)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(ShiftDetail), ...Errors(401, 404) },
      detail: {
        summary: 'Detail rekap kas satu shift',
        description: 'Ringkasan shift, semua catatan kas (termasuk yang dihapus, ditandai removedAt), riwayat perubahan modal awal, dan pembayaran per metode.',
      },
    })
