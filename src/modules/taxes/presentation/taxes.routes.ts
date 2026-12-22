import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import type { TaxesService } from '../application/taxes.service'

const Nature = t.Union([t.Literal('exclusive'), t.Literal('inclusive')], {
  description: '`exclusive` = ditambahkan di atas harga (Di Luar Harga Produk); `inclusive` = sudah termasuk harga produk.',
})

export const TaxRule = t.Object(
  {
    id: t.String({ format: 'uuid' }),
    name: t.String({ examples: ['PB1 (Pajak Restoran)'] }),
    pct: t.Number({ description: 'Persen, boleh desimal 2 angka', examples: [10] }),
    nature: Nature,
    isService: t.Boolean({ description: 'true = biaya layanan (service charge), dijumlahkan ke serviceCharge order' }),
    active: t.Boolean(),
    appliesToAllItems: t.Boolean({ description: 'Berlaku untuk semua menu, termasuk menu baru' }),
    appliesToCustom: t.Boolean({ description: 'Berlaku untuk item custom / tagihan tambahan di kasir' }),
    menuItemIds: t.Array(t.String({ format: 'uuid' }), { description: 'Menu yang dipilih; kosong bila appliesToAllItems' }),
    productIds: t.Array(t.String(), {
      description: 'Format frontend (TaxRule.productIds): id menu yang kena pajak (sudah diperluas bila semua menu) ditambah "manual" bila appliesToCustom',
    }),
    sort: t.Integer(),
    deleted: t.Boolean(),
    updatedAt: t.String({ format: 'date-time' }),
  },
  { title: 'TaxRule' },
)

const Body = {
  name: t.String({ minLength: 1, maxLength: 40, description: 'Tercetak di struk dan laporan pajak', examples: ['PB1 (Pajak Restoran)'] }),
  pct: t.Number({ minimum: 0, maximum: 100, description: 'Dibulatkan ke 2 angka desimal', examples: [10] }),
  nature: t.Optional(Nature),
  isService: t.Optional(t.Boolean({ description: 'Bawaan: true bila nama berisi "service" atau "layanan"' })),
  active: t.Optional(t.Boolean({ default: true })),
  appliesToAllItems: t.Optional(t.Boolean({ default: false })),
  appliesToCustom: t.Optional(t.Boolean({ description: 'Bawaan: ikut "manual" di productIds, atau false' })),
  menuItemIds: t.Optional(t.Array(t.String({ format: 'uuid' }), { maxItems: 2000 })),
  productIds: t.Optional(
    t.Array(t.String(), { maxItems: 2000, description: 'Alternatif menuItemIds dengan format frontend (id menu + "manual")' }),
  ),
  sort: t.Optional(t.Integer()),
}
const Id = t.Object({ id: t.String({ format: 'uuid' }) })
const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis (berakhir 04.00 waktu outlet)', examples: ['2026-12-17'] })

const TaxReport = t.Object({
  from: t.String(),
  to: t.String(),
  rows: t.Array(
    t.Object({
      name: t.String(),
      pct: t.Number(),
      included: t.Boolean({ description: 'Pajak sudah termasuk harga (tidak menambah total)' }),
      isService: t.Boolean(),
      orderCount: t.Integer(),
      amount: t.Integer({ description: 'Jumlah rupiah dari order_taxes' }),
    }),
  ),
  totalTax: t.Integer({ description: 'Jumlah semua baris bukan service' }),
  totalService: t.Integer(),
})

export const taxesRoutes = (auth: ReturnType<typeof authPlugin>, svc: TaxesService) =>
  new Elysia({ tags: ['Pajak'] })
    .use(auth)
    .group('/tax-rules', (g) =>
      g
        .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
          owner: true,
          response: { 200: Envelope(t.Array(TaxRule), 'Aturan yang belum dihapus, urut sort lalu nama'), ...Errors(401) },
          detail: {
            summary: 'Daftar aturan pajak dan service',
            description:
              'Sumber halaman Produk → Pajak. Bawaan tenant baru: PB1 10% dan Service 5% (di luar harga, semua menu + item custom), PPN 11% nonaktif. Perangkat menerima daftar yang sama lewat `/sync/pull` (`taxRules`).',
          },
        })
        .post('/', async ({ owner, body, set }) => {
          set.status = 201
          return ok(await svc.create(owner.tenantId, body))
        }, {
          owner: true,
          body: t.Object(Body),
          response: { 201: Envelope(TaxRule), ...Errors(400, 401, 422) },
          detail: {
            summary: 'Tambah aturan pajak',
            description: 'Kirim `menuItemIds` + `appliesToCustom`, atau `productIds` format frontend. Menu yang tidak dikenal ditolak `422 MENU_ITEM_NOT_FOUND`.',
          },
        })
        .patch('/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
          owner: true,
          params: Id,
          body: t.Partial(t.Object(Body)),
          response: { 200: Envelope(TaxRule), ...Errors(400, 401, 404, 422) },
          detail: {
            summary: 'Ubah aturan pajak',
            description: 'Field yang tidak dikirim tidak berubah. Mengirim `menuItemIds` atau `productIds` mengganti seluruh daftar menu.',
          },
        })
        .delete('/:id', async ({ owner, params }) => ok(await svc.remove(owner.tenantId, params.id)), {
          owner: true,
          params: Id,
          response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
          detail: { summary: 'Hapus aturan pajak', description: 'Soft delete. Order lama tetap menyimpan rincian pajaknya di `order_taxes`.' },
        }),
    )
    .get('/reports/taxes', async ({ owner, query }) => ok(await svc.report(owner.tenantId, query)), {
      owner: true,
      query: t.Object({ from: DateOnly, to: DateOnly }),
      response: { 200: Envelope(TaxReport), ...Errors(400, 401, 422) },
      detail: {
        summary: 'Laporan pajak per jenis',
        description: 'Dijumlah dari rincian pajak setiap order (`taxBreakdown` saat `order.paid`). Order yang dibatalkan tidak dihitung. Order lama tanpa rincian dijumlahkan di baris `... (tanpa rincian)` dengan `pct` 0.',
      },
    })
