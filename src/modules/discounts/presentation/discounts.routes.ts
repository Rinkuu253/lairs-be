import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import type { DiscountsService } from '../application/discounts.service'

const Kind = t.Union([t.Literal('percent'), t.Literal('amount')])
const Scope = t.Union([t.Literal('order'), t.Literal('item')])

export const Discount = t.Object({
  id: t.String(),
  name: t.String(),
  kind: Kind,
  value: t.Integer(),
  scope: Scope,
  maxAmount: t.Nullable(t.Integer()),
  membersOnly: t.Boolean(),
  active: t.Boolean(),
  sort: t.Integer(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
const Body = {
  name: t.String({ minLength: 1, maxLength: 40, description: 'Tercetak di struk, mis. "Member 10%"' }),
  kind: Kind,
  value: t.Integer({ minimum: 1, description: 'Persen (1-100) atau rupiah' }),
  scope: Scope,
  maxAmount: t.Optional(t.Nullable(t.Integer({ minimum: 1, description: 'Batas potongan untuk diskon persen' }))),
  membersOnly: t.Optional(t.Boolean({ description: 'Hanya bisa dipakai bila transaksi punya member' })),
  active: t.Optional(t.Boolean()),
  sort: t.Optional(t.Integer()),
}
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const discountsRoutes = (auth: ReturnType<typeof authPlugin>, svc: DiscountsService) =>
  new Elysia({ prefix: '/discounts', tags: ['Diskon'] })
    .use(auth)
    .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Discount)), ...Errors(401) },
      detail: { summary: 'Daftar diskon', description: 'Diskon master yang belum dihapus, urut sort lalu nama.' },
    })
    .post('/', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(Body),
      response: { 201: Envelope(Discount), ...Errors(400, 401) },
      detail: { summary: 'Tambah diskon', description: 'Persen (1-100, opsional maxAmount) atau nominal rupiah; cakupan item atau pesanan; bisa khusus member.' },
    })
    .patch('/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(Body)),
      response: { 200: Envelope(Discount), ...Errors(400, 401, 404) },
      detail: { summary: 'Ubah diskon', description: 'Field yang tidak dikirim tidak berubah. Order lama menyimpan nama dan potongan sendiri.' },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.remove(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus diskon', description: 'Soft delete; perangkat ikut menghapus lewat `/sync/pull`.' },
    })
