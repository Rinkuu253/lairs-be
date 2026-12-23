import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Errors, ok } from '../../../presentation/http/response'
import type { OrdersService } from '../application/orders.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis' })
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const ordersRoutes = (auth: ReturnType<typeof authPlugin>, svc: OrdersService) =>
  new Elysia({ prefix: '/orders', tags: ['Transaksi'] })
    .use(auth)
    .get('/', async ({ owner, query }) =>
      ok(await svc.list(owner.tenantId, { from: query.from, to: query.to, page: query.page ?? 1, limit: query.limit ?? 50, employeeId: query.employeeId, excludeVoided: query.excludeVoided })), {
      owner: true,
      query: t.Object({
        from: DateOnly,
        to: DateOnly,
        page: t.Optional(t.Numeric({ minimum: 1 })),
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 200 })),
        employeeId: t.Optional(t.String({ format: 'uuid' })),
        excludeVoided: t.Optional(t.BooleanString({ description: 'true = tanpa order batal' })),
      }),
      response: { ...Errors(400, 401, 422) },
      detail: { summary: 'Daftar transaksi', description: 'Per hari bisnis, terbaru dulu, dengan status paid/voided/refunded dan `flags` (mis. `saved_order_paid_twice` = pesanan tersimpan yang sama sudah dibayar lewat order lain, kemungkinan dobel; `bill_paid_twice` = item open bill yang sama dibayar dua kali).' },
    })
    .get('/:id', async ({ owner, params }) => ok(await svc.detail(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { ...Errors(401, 404) },
      detail: { summary: 'Detail transaksi', description: 'Item, pembayaran, rincian pajak (`taxBreakdown`), dan catatan batal/refund.' },
    })
    .post('/:id/void', async ({ owner, params, body }) =>
      ok(await svc.addEvent(owner.tenantId, params.id, 'void', body)), {
      owner: true,
      params: Id,
      body: t.Object({
        reason: t.String({ minLength: 1, maxLength: 200 }),
        approvedBy: t.Optional(t.Nullable(t.String({ format: 'uuid', description: 'Karyawan (pemilik/supervisor) yang menyetujui, yaitu yang masuk area kelola dengan PIN' }))),
      }),
      response: { ...Errors(400, 401, 403, 404, 409) },
      detail: { summary: 'Batalkan transaksi (void)', description: 'Dicatat sebagai event (siapa: `approvedBy`, kapan: `createdAt`, alasan wajib); order asal tidak diubah. Order batal tidak dihitung di omzet, laporan, maupun poin member, dan dikirim ke semua perangkat lewat `voidedOrders` di `/sync/pull`. `approvedBy` kasir/nonaktif ditolak `403 APPROVER_NOT_ALLOWED`. Membatalkan dua kali dijawab `409 ALREADY_VOIDED`.' },
    })
    .post('/:id/refund', async ({ owner, params, body }) =>
      ok(await svc.addEvent(owner.tenantId, params.id, 'refund', body)), {
      owner: true,
      params: Id,
      body: t.Object({
        amount: t.Integer({ minimum: 1 }),
        reason: t.String({ minLength: 1, maxLength: 200 }),
        approvedBy: t.Optional(t.Nullable(t.String({ format: 'uuid' }))),
      }),
      response: { ...Errors(400, 401, 403, 404, 409, 422) },
      detail: { summary: 'Refund sebagian', description: 'Total refund tidak boleh melebihi total bayar (`422 INVALID_AMOUNT`).' },
    })
