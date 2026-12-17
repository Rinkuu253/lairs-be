import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { SavedOrdersService } from '../application/saved-orders.service'

const Status = t.Union([t.Literal('open'), t.Literal('loaded'), t.Literal('deleted')], {
  description: '`open` masih ditahan; `loaded` sudah dibuka lagi ke keranjang; `deleted` dihapus kasir',
})

export const SavedOrder = t.Object(
  {
    id: t.String({ format: 'uuid' }),
    customerName: t.String({ examples: ['Mbak baju merah'] }),
    isMember: t.Boolean(),
    savedAt: t.String({ format: 'date-time' }),
    lines: t.Array(t.Unknown(), { description: 'OrderLine[] dari frontend, disimpan apa adanya' }),
    orderType: t.Union([t.Literal('dine_in'), t.Literal('take_away'), t.Literal('online')]),
    channel: t.Nullable(t.Union([t.Literal('gofood'), t.Literal('grabfood'), t.Literal('shopeefood')])),
    table: t.Nullable(t.String()),
    orderDiscount: t.Unknown({ description: 'AppliedDiscount | null' }),
    member: t.Nullable(t.Object({ id: t.String(), name: t.String(), phone: t.String() })),
    employeeId: t.Nullable(t.String()),
    deviceId: t.String({ format: 'uuid' }),
    itemCount: t.Integer({ description: 'Jumlah qty semua baris' }),
    status: Status,
    closedAt: t.Nullable(t.String({ format: 'date-time' })),
    updatedAt: t.String({ format: 'date-time' }),
  },
  { title: 'SavedOrder' },
)

export const savedOrdersRoutes = (auth: ReturnType<typeof authPlugin>, svc: SavedOrdersService) =>
  new Elysia({ prefix: '/saved-orders', tags: ['Pesanan tersimpan'] })
    .use(auth)
    .get('/', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query.status)), {
      owner: true,
      query: t.Object({ status: t.Optional(Status) }),
      response: { 200: Envelope(t.Array(SavedOrder)), ...Errors(400, 401) },
      detail: {
        summary: 'Daftar pesanan tersimpan',
        description:
          'Keranjang yang ditahan kasir lewat tombol "Simpan pesanan". Bukan open bill: pesanan tetap dibayar di depan saat dibuka lagi. Maksimal 500 terbaru. Perangkat menulis lewat `saved_order.saved` dan `saved_order.closed`.',
      },
    })
