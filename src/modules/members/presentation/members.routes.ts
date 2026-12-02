import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, ok, OkSchema } from '../../../presentation/http/response'
import type { MembersService } from '../application/members.service'

export const Member = t.Object({
  id: t.String(),
  name: t.String(),
  phone: t.String(),
  email: t.Nullable(t.String()),
  birthDate: t.Nullable(t.String()),
  note: t.Nullable(t.String()),
  points: t.Integer(),
  visitCount: t.Integer(),
  totalSpent: t.Integer(),
  lastVisitAt: t.Nullable(t.String()),
  joinedAt: t.String(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})

export const MemberSettings = t.Object({
  pointsOn: t.Boolean(),
  pointsPerAmount: t.Integer({ minimum: 100, description: 'Rupiah belanja (subtotal setelah diskon) untuk 1 poin' }),
})

const MemberOrder = t.Object({
  id: t.String(),
  number: t.String(),
  paidAt: t.String(),
  total: t.Integer(),
  pointsEarned: t.Integer(),
  itemCount: t.Integer(),
  voided: t.Boolean(),
  refunded: t.Integer(),
})

const Body = {
  name: t.String({ minLength: 1, maxLength: 60 }),
  phone: t.String({ minLength: 6, maxLength: 20, description: 'Dinormalisasi ke 08xxxx; unik per tenant' }),
  email: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  birthDate: t.Optional(t.Nullable(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD' }))),
  note: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
}
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const membersRoutes = (auth: ReturnType<typeof authPlugin>, svc: MembersService) =>
  new Elysia({ tags: ['Member'] })
    .use(auth)
    .get('/settings/member', async ({ owner }) => ok(await svc.settings(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(MemberSettings) },
    })
    .put('/settings/member', async ({ owner, body }) => ok(await svc.saveSettings(owner.tenantId, body)), {
      owner: true,
      body: MemberSettings,
      response: { 200: Envelope(MemberSettings) },
    })
    .get('/members', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query.q)), {
      owner: true,
      query: t.Object({ q: t.Optional(t.String({ description: 'Cari nama atau no HP' })) }),
      response: { 200: Envelope(t.Array(Member)) },
    })
    .get('/members/:id', async ({ owner, params }) => ok(await svc.detail(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(t.Object({ member: Member, orders: t.Array(MemberOrder) })) },
      detail: { summary: 'Member dan 50 transaksi terakhirnya' },
    })
    .post('/members', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(Body),
      response: { 201: Envelope(Member) },
    })
    .patch('/members/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(Body)),
      response: { 200: Envelope(Member) },
    })
    .delete('/members/:id', async ({ owner, params }) => ok(await svc.remove(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema) },
    })
