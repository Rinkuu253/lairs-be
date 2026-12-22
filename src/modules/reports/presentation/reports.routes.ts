import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { ReportsService } from '../application/reports.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis (berakhir 04.00 waktu outlet)', examples: ['2026-12-22'] })
const Range = t.Object({ from: DateOnly, to: DateOnly })

const ProductSales = t.Object({
  from: t.String(),
  to: t.String(),
  rows: t.Array(
    t.Object({
      menuItemId: t.Nullable(t.String({ format: 'uuid' }), { description: 'null untuk gabungan item custom' }),
      isManual: t.Boolean({ description: 'true = gabungan semua item custom' }),
      name: t.String(),
      categoryId: t.Nullable(t.String()),
      categoryName: t.Nullable(t.String()),
      sold: t.Integer(),
      gross: t.Integer({ description: 'Jumlah baris setelah diskon item' }),
      service: t.Integer({ description: 'Bagian service, proporsional terhadap nilai baris' }),
      tax: t.Integer({ description: 'Bagian pajak di luar harga, proporsional terhadap nilai baris' }),
      sales: t.Integer({ description: 'gross + service + tax' }),
    }),
  ),
})

const EmployeeSales = t.Object({
  from: t.String(),
  to: t.String(),
  rows: t.Array(t.Object({ employeeId: t.Nullable(t.String()), trxCount: t.Integer(), totalSales: t.Integer() })),
})

export const reportsRoutes = (auth: ReturnType<typeof authPlugin>, svc: ReportsService) =>
  new Elysia({ prefix: '/reports', tags: ['Laporan'] })
    .use(auth)
    .get('/products', async ({ owner, query }) => ok(await svc.products(owner.tenantId, query)), {
      owner: true,
      query: Range,
      response: { 200: Envelope(ProductSales), ...Errors(400, 401, 422) },
      detail: {
        summary: 'Penjualan per produk',
        description: 'Dari semua perangkat; order batal tidak dihitung. Dipakai juga untuk laporan per kategori (jumlahkan per `categoryId`).',
      },
    })
    .get('/employees', async ({ owner, query }) => ok(await svc.employees(owner.tenantId, query)), {
      owner: true,
      query: Range,
      response: { 200: Envelope(EmployeeSales), ...Errors(400, 401, 422) },
      detail: {
        summary: 'Penjualan per karyawan',
        description: 'Jumlah transaksi dan total bayar per karyawan dari semua perangkat. Rinciannya: `GET /orders?employeeId=...&excludeVoided=true` dan `GET /shifts`.',
      },
    })
