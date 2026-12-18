import { Elysia, t } from 'elysia'
import type { AuthService } from '../application/auth.service'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import type { authPlugin } from '../../../presentation/http/plugins/auth'

const Tenant = t.Object({
  id: t.String(),
  name: t.String(),
  onboardedAt: t.Nullable(t.String({ description: 'Null = akun baru; frontend menampilkan onboarding pemilik sampai `POST /onboarding/complete`.' })),
})
const Owner = t.Object({
  id: t.String(),
  name: t.String(),
  email: t.String(),
  isPlatformAdmin: t.Boolean({ description: 'true = email ada di env `PLATFORM_ADMIN_EMAILS`; boleh mengundang akun kafe baru (tag Undangan).' }),
})
const AuthSession = t.Object({
  accessToken: t.String(),
  refreshToken: t.String(),
  tenant: Tenant,
  owner: Owner,
})
const Email = t.String({ format: 'email', maxLength: 254 })

export { AuthSession as AuthSessionSchema }

export const authRoutes = (auth: ReturnType<typeof authPlugin>, svc: AuthService) =>
  new Elysia({ prefix: '/auth', tags: ['Auth'] })
    .use(auth)
    .post('/register', async ({ body, set }) => {
      set.status = 201
      return ok(await svc.register(body))
    }, {
      body: t.Object({
        cafeName: t.String({ minLength: 1, maxLength: 100 }),
        ownerName: t.String({ minLength: 1, maxLength: 100 }),
        email: Email,
        password: t.String({ minLength: 8, maxLength: 200 }),
      }),
      response: { 201: Envelope(AuthSession), ...Errors(400, 403, 409) },
      detail: { summary: 'Daftar kafe baru beserta akun pemilik', description: 'Membuat tenant, satu outlet, akun pemilik, profil outlet, pengaturan struk bawaan, dan aturan pajak bawaan (PB1 10%, Service 5%, PPN 11% nonaktif). Belum ada karyawan: `tenant.onboardedAt` bernilai null dan frontend membuka onboarding (PIN pemilik lewat `PUT /onboarding/owner`). Langsung mengembalikan sesi login.\n\n**Bawaan tertutup** (env `ALLOW_REGISTER` kosong/false): endpoint ini menolak `403 REGISTRATION_CLOSED`, akun baru hanya lewat undangan (`POST /invitations/{token}/accept`). Buka dengan `ALLOW_REGISTER=true`. Frontend membaca status ini dari `GET /config`.' },
    })
    .post('/login', async ({ body }) => ok(await svc.login(body)), {
      body: t.Object({ email: Email, password: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(AuthSession), ...Errors(400, 401) },
      detail: { summary: 'Masuk dengan email dan kata sandi', description: 'Untuk halaman `/masuk`. Mengembalikan access token (Bearer, umur pendek) dan refresh token. Salah email/kata sandi dijawab `401 INVALID_CREDENTIALS`.' },
    })
    .post('/refresh', async ({ body }) => ok(await svc.refresh(body.refreshToken)), {
      body: t.Object({ refreshToken: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(t.Object({ accessToken: t.String(), refreshToken: t.String() })), ...Errors(400, 401) },
      detail: { summary: 'Perbarui access token', description: 'Rotasi: refresh token lama dicabut dan pasangan token baru diterbitkan. Token yang sudah dipakai ditolak `401`.' },
    })
    .post('/logout', async ({ body }) => ok(await svc.logout(body.refreshToken)), {
      body: t.Object({ refreshToken: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(OkSchema), ...Errors(400) },
      detail: { summary: 'Keluar', description: 'Mencabut refresh token. Access token yang masih berlaku habis sendiri.' },
    })
    .get('/me', async ({ owner }) => ok(await svc.me(owner.ownerId)), {
      owner: true,
      response: { 200: Envelope(t.Object({ tenant: Tenant, owner: Owner })), ...Errors(401) },
      detail: { summary: 'Akun yang sedang masuk', description: 'Tenant dan pemilik dari access token.' },
    })
