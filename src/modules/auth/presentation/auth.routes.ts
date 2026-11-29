import { Elysia, t } from 'elysia'
import type { AuthService } from '../application/auth.service'
import { Envelope, ok, OkSchema } from '../../../presentation/http/response'
import type { authPlugin } from '../../../presentation/http/plugins/auth'

const Tenant = t.Object({ id: t.String(), name: t.String() })
const Owner = t.Object({ id: t.String(), name: t.String(), email: t.String() })
const AuthSession = t.Object({
  accessToken: t.String(),
  refreshToken: t.String(),
  tenant: Tenant,
  owner: Owner,
})
const Email = t.String({ format: 'email', maxLength: 254 })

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
      response: { 201: Envelope(AuthSession) },
      detail: { summary: 'Daftar tenant (kafe) baru beserta akun pemilik' },
    })
    .post('/login', async ({ body }) => ok(await svc.login(body)), {
      body: t.Object({ email: Email, password: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(AuthSession) },
      detail: { summary: 'Masuk dashboard dengan email dan password' },
    })
    .post('/refresh', async ({ body }) => ok(await svc.refresh(body.refreshToken)), {
      body: t.Object({ refreshToken: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(t.Object({ accessToken: t.String(), refreshToken: t.String() })) },
      detail: { summary: 'Tukar refresh token (rotasi, token lama dicabut)' },
    })
    .post('/logout', async ({ body }) => ok(await svc.logout(body.refreshToken)), {
      body: t.Object({ refreshToken: t.String({ minLength: 1 }) }),
      response: { 200: Envelope(OkSchema) },
    })
    .get('/me', async ({ owner }) => ok(await svc.me(owner.ownerId)), {
      owner: true,
      response: { 200: Envelope(t.Object({ tenant: Tenant, owner: Owner })) },
    })
