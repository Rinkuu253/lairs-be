import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import type { TablesService } from '../application/tables.service'

export const DiningTable = t.Object({
  id: t.String(),
  name: t.String(),
  area: t.Nullable(t.String()),
  sort: t.Integer(),
  active: t.Boolean(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
const Body = {
  name: t.String({ minLength: 1, maxLength: 20, description: 'Nama/nomor meja, unik per tenant, mis. 5 atau Teras 2' }),
  area: t.Optional(t.Nullable(t.String({ maxLength: 30 }))),
  sort: t.Optional(t.Integer()),
  active: t.Optional(t.Boolean()),
}
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const tablesRoutes = (auth: ReturnType<typeof authPlugin>, svc: TablesService) =>
  new Elysia({ prefix: '/tables', tags: ['Meja'] })
    .use(auth)
    .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(DiningTable)), ...Errors(401) },
      detail: { summary: 'Daftar meja', description: 'Meja dine-in yang belum dihapus, urut sort lalu nama.' },
    })
    .post('/', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(Body),
      response: { 201: Envelope(DiningTable), ...Errors(400, 401, 409) },
      detail: { summary: 'Tambah meja', description: 'Nama unik per tenant tanpa beda huruf besar (`409 TABLE_NAME_TAKEN`).' },
    })
    .patch('/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(Body)),
      response: { 200: Envelope(DiningTable), ...Errors(400, 401, 404, 409) },
      detail: { summary: 'Ubah meja' },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.remove(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus meja', description: 'Soft delete; order lama menyimpan nama meja sendiri.' },
    })
