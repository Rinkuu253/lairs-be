import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, ok, OkSchema } from '../../../presentation/http/response'
import type { MenuService } from '../application/menu.service'

const Rupiah = t.Integer({ minimum: 0, description: 'Rupiah, bilangan bulat' })
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const Category = t.Object({
  id: t.String(),
  name: t.String(),
  sort: t.Integer(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
export const Addon = t.Object({ id: t.String(), name: t.String(), price: t.Integer() })
export const MenuItem = t.Object({
  id: t.String(),
  categoryId: t.Nullable(t.String()),
  name: t.String(),
  price: t.Integer(),
  onlinePrice: t.Nullable(t.Integer()),
  available: t.Boolean(),
  addons: t.Array(Addon),
  addonIds: t.Array(t.String()),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
const AddonInput = t.Object({
  id: t.Optional(t.String({ format: 'uuid' })),
  name: t.String({ minLength: 1, maxLength: 60 }),
  price: Rupiah,
})
const MenuItemBody = {
  categoryId: t.Nullable(t.String({ format: 'uuid' })),
  name: t.String({ minLength: 1, maxLength: 100 }),
  price: Rupiah,
  onlinePrice: t.Optional(t.Nullable(t.Integer({ minimum: 0, description: 'Harga untuk pesanan ojol; null = sama dengan price' }))),
  available: t.Optional(t.Boolean()),
  addons: t.Optional(t.Array(AddonInput, { maxItems: 50 })),
  addonIds: t.Optional(t.Array(t.String({ format: 'uuid' }), { maxItems: 50, description: 'Add-on bersama yang tampil di menu ini' })),
}
export const SharedAddon = t.Object({
  id: t.String(),
  name: t.String(),
  price: t.Integer(),
  available: t.Boolean(),
  sort: t.Integer(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
const SharedAddonBody = {
  name: t.String({ minLength: 1, maxLength: 60 }),
  price: Rupiah,
  available: t.Optional(t.Boolean()),
  sort: t.Optional(t.Integer()),
}

export const menuRoutes = (auth: ReturnType<typeof authPlugin>, svc: MenuService) =>
  new Elysia({ tags: ['Menu'] })
    .use(auth)
    .get('/categories', async ({ owner }) => ok(await svc.listCategories(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Category)) },
    })
    .post('/categories', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createCategory(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 60 }), sort: t.Optional(t.Integer()) }),
      response: { 201: Envelope(Category) },
    })
    .patch('/categories/:id', async ({ owner, params, body }) =>
      ok(await svc.updateCategory(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Object({ name: t.Optional(t.String({ minLength: 1, maxLength: 60 })), sort: t.Optional(t.Integer()) }),
      response: { 200: Envelope(Category) },
    })
    .delete('/categories/:id', async ({ owner, params }) => ok(await svc.deleteCategory(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema) },
    })
    .get('/menu-items', async ({ owner }) => ok(await svc.listMenuItems(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(MenuItem)) },
    })
    .post('/menu-items', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createMenuItem(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(MenuItemBody),
      response: { 201: Envelope(MenuItem) },
    })
    .patch('/menu-items/:id', async ({ owner, params, body }) =>
      ok(await svc.updateMenuItem(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(MenuItemBody)),
      response: { 200: Envelope(MenuItem) },
    })
    .get('/addons', async ({ owner }) => ok(await svc.listAddons(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(SharedAddon)) },
      detail: { summary: 'Add-on bersama (dipakai banyak menu)' },
    })
    .post('/addons', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createAddon(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(SharedAddonBody),
      response: { 201: Envelope(SharedAddon) },
    })
    .patch('/addons/:id', async ({ owner, params, body }) => ok(await svc.updateAddon(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(SharedAddonBody)),
      response: { 200: Envelope(SharedAddon) },
    })
    .delete('/addons/:id', async ({ owner, params }) => ok(await svc.deleteAddon(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema) },
    })
    .delete('/menu-items/:id', async ({ owner, params }) => ok(await svc.deleteMenuItem(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema) },
    })
