import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, ok } from '../../../presentation/http/response'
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
})

export const settingsRoutes = (auth: ReturnType<typeof authPlugin>, svc: SettingsService) =>
  new Elysia({ prefix: '/settings', tags: ['Pengaturan'] })
    .use(auth)
    .get('/receipt', async ({ owner }) => ok(await svc.getReceipt(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(ReceiptSettings) },
    })
    .put('/receipt', async ({ owner, body }) => ok(await svc.putReceipt(owner.tenantId, body)), {
      owner: true,
      body: ReceiptSettings,
      response: { 200: Envelope(ReceiptSettings) },
    })
    .get('/payment', async ({ owner }) => ok(await svc.getPayment(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(PaymentSettings) },
      detail: { summary: 'Metode bayar dan kanal ojol yang tampil di kasir' },
    })
    .put('/payment', async ({ owner, body }) => ok(await svc.putPayment(owner.tenantId, body)), {
      owner: true,
      body: PaymentSettings,
      response: { 200: Envelope(PaymentSettings) },
    })
    .get('/outlet', async ({ owner }) => ok(await svc.getOutlet(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(OutletProfile) },
      detail: { summary: 'Profil outlet: nama, alamat, kontak, NPWP, logo' },
    })
    .put('/outlet', async ({ owner, body }) => ok(await svc.putOutlet(owner.tenantId, body)), {
      owner: true,
      body: OutletProfile,
      response: { 200: Envelope(OutletProfile) },
      detail: { summary: 'Simpan profil outlet (nama ikut mengganti nama kafe)' },
    })
    .post('/outlet/logo', async ({ owner, body }) => ok(await svc.uploadLogo(owner.tenantId, body.file)), {
      owner: true,
      body: t.Object({ file: t.File() }),
      response: { 200: Envelope(t.Object({ logoUrl: t.String() })) },
      detail: { summary: 'Unggah logo outlet (multipart, field "file", PNG/JPEG/WebP maks 512 KB)' },
    })
