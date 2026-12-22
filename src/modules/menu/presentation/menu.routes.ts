import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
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
  addonGroupIds: t.Array(t.String()),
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
  addonGroupIds: t.Optional(t.Array(t.String({ format: 'uuid' }), { maxItems: 50, description: 'Kategori add-on yang tampil di menu ini' })),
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

export const AddonGroup = t.Object({
  id: t.String(),
  name: t.String(),
  required: t.Boolean({ description: 'Kasir wajib memilih minimal satu' }),
  multiple: t.Boolean({ description: 'Boleh memilih lebih dari satu' }),
  maxSelect: t.Nullable(t.Integer({ description: 'Batas pilihan bila multiple; null = tanpa batas' })),
  options: t.Array(t.Object({ id: t.String(), name: t.String(), price: t.Integer(), available: t.Boolean() })),
  sort: t.Integer(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})
const AddonGroupBody = {
  name: t.String({ minLength: 1, maxLength: 60 }),
  required: t.Optional(t.Boolean()),
  multiple: t.Optional(t.Boolean()),
  maxSelect: t.Optional(t.Nullable(t.Integer({ minimum: 2, maximum: 50, description: 'Diabaikan (null) bila multiple = false' }))),
  options: t.Array(
    t.Object({
      id: t.Optional(t.String({ format: 'uuid' })),
      name: t.String({ minLength: 1, maxLength: 60 }),
      price: Rupiah,
      available: t.Optional(t.Boolean()),
    }),
    { minItems: 1, maxItems: 50 },
  ),
  sort: t.Optional(t.Integer()),
}

export const menuRoutes = (auth: ReturnType<typeof authPlugin>, svc: MenuService) =>
  new Elysia({ tags: ['Menu'] })
    .use(auth)
    .get('/categories', async ({ owner }) => ok(await svc.listCategories(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Category)), ...Errors(401) },
      detail: { summary: 'Daftar kategori menu' },
    })
    .post('/categories', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createCategory(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 60 }), sort: t.Optional(t.Integer()) }),
      response: { 201: Envelope(Category), ...Errors(400, 401) },
      detail: { summary: 'Tambah kategori' },
    })
    .patch('/categories/:id', async ({ owner, params, body }) =>
      ok(await svc.updateCategory(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Object({ name: t.Optional(t.String({ minLength: 1, maxLength: 60 })), sort: t.Optional(t.Integer()) }),
      response: { 200: Envelope(Category), ...Errors(400, 401, 404) },
      detail: { summary: 'Ubah kategori' },
    })
    .delete('/categories/:id', async ({ owner, params }) => ok(await svc.deleteCategory(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404, 409) },
      detail: { summary: 'Hapus kategori', description: 'Ditolak `409 CATEGORY_IN_USE` bila masih punya menu yang belum dihapus.' },
    })
    .get('/menu-items', async ({ owner }) => ok(await svc.listMenuItems(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(MenuItem)), ...Errors(401) },
      detail: { summary: 'Daftar menu', description: 'Harga, harga ojol (`onlinePrice`, null = sama dengan harga biasa), status habis, add-on khusus menu, dan add-on bersama (`addonIds`).' },
    })
    .post('/menu-items', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createMenuItem(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(MenuItemBody),
      response: { 201: Envelope(MenuItem), ...Errors(400, 401, 422) },
      detail: { summary: 'Tambah menu', description: 'Aturan pajak yang berlaku untuk semua menu otomatis mengenai menu baru.' },
    })
    .patch('/menu-items/:id', async ({ owner, params, body }) =>
      ok(await svc.updateMenuItem(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(MenuItemBody)),
      response: { 200: Envelope(MenuItem), ...Errors(400, 401, 404, 422) },
      detail: { summary: 'Ubah menu', description: 'Field yang tidak dikirim tidak berubah. Mengirim `addons` mengganti seluruh add-on khusus menu.' },
    })
    .get('/addons', async ({ owner }) => ok(await svc.listAddons(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(SharedAddon)), ...Errors(401) },
      detail: { summary: 'Daftar add-on bersama', description: 'Satu master add-on yang dipasang ke banyak menu lewat `menuItems[].addonIds`.' },
    })
    .post('/addons', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createAddon(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(SharedAddonBody),
      response: { 201: Envelope(SharedAddon), ...Errors(400, 401) },
      detail: { summary: 'Tambah add-on bersama' },
    })
    .patch('/addons/:id', async ({ owner, params, body }) => ok(await svc.updateAddon(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(SharedAddonBody)),
      response: { 200: Envelope(SharedAddon), ...Errors(400, 401, 404) },
      detail: { summary: 'Ubah add-on bersama' },
    })
    .delete('/addons/:id', async ({ owner, params }) => ok(await svc.deleteAddon(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus add-on bersama', description: 'Soft delete; otomatis hilang dari kasir.' },
    })
    .get('/addon-groups', async ({ owner }) => ok(await svc.listAddonGroups(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(AddonGroup)), ...Errors(401) },
      detail: { summary: 'Daftar kategori add-on', description: 'Kelompok pilihan dengan aturan wajib/opsional dan pilih satu/lebih dari satu. Dipasang ke menu lewat `menuItems[].addonGroupIds`.' },
    })
    .post('/addon-groups', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.createAddonGroup(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(AddonGroupBody),
      response: { 201: Envelope(AddonGroup), ...Errors(400, 401) },
      detail: { summary: 'Tambah kategori add-on' },
    })
    .patch('/addon-groups/:id', async ({ owner, params, body }) => ok(await svc.updateAddonGroup(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(AddonGroupBody)),
      response: { 200: Envelope(AddonGroup), ...Errors(400, 401, 404) },
      detail: { summary: 'Ubah kategori add-on', description: 'Mengirim `options` mengganti seluruh pilihan; sertakan `id` pilihan lama agar tetap dikenali.' },
    })
    .delete('/addon-groups/:id', async ({ owner, params }) => ok(await svc.deleteAddonGroup(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus kategori add-on', description: 'Soft delete; otomatis hilang dari kasir.' },
    })
    .delete('/menu-items/:id', async ({ owner, params }) => ok(await svc.deleteMenuItem(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus menu', description: 'Soft delete. Order lama menyimpan nama dan harga sendiri.' },
    })
