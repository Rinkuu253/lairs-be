import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { BillsService } from '../application/bills.service'

const Status = t.Union([t.Literal('open'), t.Literal('paid'), t.Literal('cancelled')], {
  description: '`open` belum dibayar; `paid` lunas; `cancelled` dibatalkan kasir',
})

export const Bill = t.Object(
  {
    id: t.String({ format: 'uuid' }),
    customerName: t.String({ examples: ['Meja 4'] }),
    orderType: t.String({ description: 'dine_in atau take_away' }),
    table: t.Nullable(t.String()),
    lines: t.Array(t.Unknown(), { description: 'OrderLine[] yang belum dibayar' }),
    orderDiscount: t.Unknown({ description: 'AppliedDiscount | null' }),
    member: t.Nullable(t.Object({ id: t.String(), name: t.String(), phone: t.String() })),
    employeeId: t.Nullable(t.String({ description: 'Karyawan yang membuka bill' })),
    deviceId: t.String({ format: 'uuid' }),
    itemCount: t.Integer({ description: 'Jumlah qty baris yang belum dibayar' }),
    status: Status,
    openedAt: t.String({ format: 'date-time' }),
    closedAt: t.Nullable(t.String({ format: 'date-time' })),
    cancelReason: t.Nullable(t.String()),
    cancelledBy: t.Nullable(t.String()),
    updatedAt: t.String({ format: 'date-time' }),
  },
  { title: 'Bill' },
)

export const billsRoutes = (auth: ReturnType<typeof authPlugin>, svc: BillsService) =>
  new Elysia({ prefix: '/bills', tags: ['Open bill'] })
    .use(auth)
    .get('/', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query.status)), {
      owner: true,
      query: t.Object({ status: t.Optional(Status) }),
      response: { 200: Envelope(t.Array(Bill)), ...Errors(400, 401) },
      detail: {
        summary: 'Daftar open bill',
        description:
          'Pesanan yang dibayar di akhir. Maksimal 500 terbaru. Perangkat menulis lewat `bill.saved` dan `bill.cancelled`, dan menutupnya lewat `order.paid` dengan `order.billId`. Fitur dinyalakan dari `openBillOn` di `/settings/payment`.',
      },
    })
