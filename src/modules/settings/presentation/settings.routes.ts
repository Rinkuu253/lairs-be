import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { SettingsService } from '../application/settings.service'

const Text = (max: number) => t.String({ maxLength: max })
const Pct = t.Number({ minimum: 0, maximum: 100 })

export const OutletProfile = t.Object({
  name: t.String({ minLength: 1, maxLength: 60 }),
  address: Text(300),
  phone: Text(30),
  social: Text(100),
  email: Text(100),
  npwp: Text(30),
  logoUrl: t.Nullable(t.String({ maxLength: 500 })),
})

export const ReceiptSettings = t.Object({
  printLogo: t.Boolean(),
  header: Text(300),
  footer: Text(300),
  serviceOn: t.Boolean(),
  servicePct: Pct,
  taxOn: t.Boolean(),
  taxType: t.Union([t.Literal('PB1'), t.Literal('PPN')]),
  taxPct: Pct,
  priceIncludesTax: t.Boolean(),
  roundTo100: t.Boolean(),
  showCashier: t.Boolean(),
  showOrderType: t.Boolean(),
  showAddons: t.Boolean(),
})

export const PaymentSettings = t.Object({
  qrisOn: t.Boolean(),
  qrisLabel: Text(60),
  edcOn: t.Boolean(),
  edcBanks: t.Array(t.String({ maxLength: 30 }), { maxItems: 10, description: 'Nama mesin/bank EDC, mis. BCA' }),
  ojolOn: t.Boolean(),
  channels: t.Object({ gofood: t.Boolean(), grabfood: t.Boolean(), shopeefood: t.Boolean() }),
  openBillOn: t.Boolean({ description: 'Open bill (bayar di akhir) tersedia di kasir. Bawaannya mati' }),
})
const PaymentSettingsBody = t.Composite([t.Omit(PaymentSettings, ['openBillOn']), t.Object({ openBillOn: t.Optional(t.Boolean()) })])

export const settingsRoutes = (auth: ReturnType<typeof authPlugin>, svc: SettingsService) =>
  new Elysia({ prefix: '/settings', tags: ['Pengaturan'] })
    .use(auth)
    .get('/receipt', async ({ owner }) => ok(await svc.getReceipt(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(ReceiptSettings), ...Errors(401) },
      detail: { summary: 'Pengaturan struk', description: 'Header, footer, logo, pembulatan, dan isi struk. Pajak dan service kini diatur di `/tax-rules`. Belum pernah disimpan = nilai bawaan.' },
    })
    .put('/receipt', async ({ owner, body }) => ok(await svc.putReceipt(owner.tenantId, body)), {
      owner: true,
      body: ReceiptSettings,
      response: { 200: Envelope(ReceiptSettings), ...Errors(400, 401) },
      detail: { summary: 'Simpan pengaturan struk' },
    })
    .get('/payment', async ({ owner }) => ok(await svc.getPayment(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(PaymentSettings), ...Errors(401) },
      detail: { summary: 'Metode bayar', description: 'QRIS statis + nama merchant, EDC + daftar bank, ojol + kanal. Tunai selalu aktif.' },
    })
    .put('/payment', async ({ owner, body }) => ok(await svc.putPayment(owner.tenantId, body)), {
      owner: true,
      body: PaymentSettingsBody,
      response: { 200: Envelope(PaymentSettings), ...Errors(400, 401) },
      detail: { summary: 'Simpan metode bayar', description: 'Bank EDC dirapikan: spasi dan nama kembar dibuang. `openBillOn` yang tidak dikirim tidak mengubah nilai tersimpan; mematikannya tidak menghapus bill yang belum dibayar.' },
    })
    .get('/outlet', async ({ owner }) => ok(await svc.getOutlet(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(OutletProfile), ...Errors(401) },
      detail: { summary: 'Profil outlet', description: 'Nama, alamat, telepon, media sosial, email, NPWP, logo untuk struk.' },
    })
    .put('/outlet', async ({ owner, body }) => ok(await svc.putOutlet(owner.tenantId, body)), {
      owner: true,
      body: OutletProfile,
      response: { 200: Envelope(OutletProfile), ...Errors(400, 401) },
      detail: { summary: 'Simpan profil outlet', description: 'Mengganti nama tenant juga.' },
    })
    .post('/outlet/logo', async ({ owner, body }) => ok(await svc.uploadLogo(owner.tenantId, body.file)), {
      owner: true,
      body: t.Object({ file: t.File() }),
      response: { 200: Envelope(t.Object({ logoUrl: t.String() })), ...Errors(400, 401, 422) },
      detail: { summary: 'Unggah logo outlet', description: 'multipart/form-data, PNG/JPEG/WebP maksimal 512 KB, field `file`. File salah jenis `422 INVALID_FILE_TYPE`, terlalu besar `422 FILE_TOO_LARGE`.' },
    })
