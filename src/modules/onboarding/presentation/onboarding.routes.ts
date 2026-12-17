import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { OnboardingService } from '../application/onboarding.service'
import { PIN_PATTERN } from '../../employees/domain/employee'

const Employee = t.Object({
  id: t.String(),
  name: t.String(),
  role: t.Union([t.Literal('kasir'), t.Literal('supervisor'), t.Literal('pemilik')]),
  active: t.Boolean(),
  updatedAt: t.String(),
})
const Progress = t.Object({
  ownerPin: t.Boolean({ description: 'Ada karyawan aktif berperan pemilik' }),
  outletProfile: t.Boolean({ description: 'Profil outlet punya alamat atau telepon' }),
  device: t.Boolean({ description: 'Ada perangkat kasir aktif' }),
  menu: t.Boolean({ description: 'Ada minimal satu menu' }),
  employees: t.Boolean({ description: 'Ada karyawan aktif selain pemilik' }),
})

export const onboardingRoutes = (auth: ReturnType<typeof authPlugin>, svc: OnboardingService) =>
  new Elysia({ prefix: '/onboarding', tags: ['Onboarding'] })
    .use(auth)
    .get('/', async ({ owner }) => ok(await svc.status(owner.tenantId)), {
      owner: true,
      response: {
        200: Envelope(t.Object({ onboardedAt: t.Nullable(t.String()), ownerEmployee: t.Nullable(Employee), progress: Progress })),
        ...Errors(401),
      },
      detail: {
        summary: 'Status onboarding pemilik',
        description: '`onboardedAt` null = persiapan belum selesai. `progress` dipakai frontend untuk melanjutkan dari langkah yang belum dikerjakan; `ownerEmployee` adalah karyawan berperan pemilik (tanpa hash PIN).',
      },
    })
    .put('/owner', async ({ owner, body }) => ok(await svc.setOwner(owner.tenantId, body)), {
      owner: true,
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 60 }),
        pin: t.String({ pattern: PIN_PATTERN, description: 'PIN 6 digit; server hanya menyimpan hash' }),
      }),
      response: { 200: Envelope(Employee), ...Errors(400, 401, 409) },
      detail: {
        summary: 'Buat atau ganti PIN pemilik',
        description: 'Membuat karyawan berperan `pemilik` (sekali per tenant) atau mengganti nama dan PIN-nya bila sudah ada. Dipakai pemilik untuk masuk ke kasir dan area kelola dengan PIN. Ikut terkirim ke perangkat lewat `/sync/pull`.',
      },
    })
    .post('/complete', async ({ owner }) => ok(await svc.complete(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Object({ onboardedAt: t.String() })), ...Errors(401, 422) },
      detail: {
        summary: 'Tandai onboarding selesai',
        description: 'Mengisi `tenant.onboardedAt` (dipertahankan bila sudah terisi). Ditolak `422 OWNER_PIN_REQUIRED` bila belum ada PIN pemilik.',
      },
    })
