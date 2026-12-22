import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { conflict, notFound, unprocessable } from '../../../shared/domain/errors'
import { toPublicAddon, toPublicAddonGroup, toPublicCategory, toPublicMenuItem, type Addon, type AddonGroupOption } from '../domain/menu'
import type { AddonGroupRepository, AddonRepository, CategoryRepository, MenuItemRepository } from './ports'

type AddonInput = { id?: string; name: string; price: number }

export interface MenuItemInput {
  categoryId: string | null
  name: string
  price: number
  onlinePrice?: number | null
  available?: boolean
  addons?: AddonInput[]
  addonIds?: string[]
  addonGroupIds?: string[]
}

export interface AddonGroupInput {
  name: string
  required?: boolean
  multiple?: boolean
  maxSelect?: number | null
  options: { id?: string; name: string; price: number; available?: boolean }[]
  sort?: number
}

export interface SharedAddonInput {
  name: string
  price: number
  available?: boolean
  sort?: number
}

/** Hapus = soft delete (deleted=true) agar perubahan sampai ke perangkat lewat /sync/pull. */
export class MenuService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly items: MenuItemRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly addons: AddonRepository,
    private readonly addonGroups: AddonGroupRepository,
  ) {}

  // ----- kategori -----
  async listCategories(tenantId: string) {
    return (await this.categories.list(tenantId)).map(toPublicCategory)
  }

  async createCategory(tenantId: string, input: { name: string; sort?: number }) {
    const c = await this.categories.insert({
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      sort: input.sort ?? 0,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicCategory(c)
  }

  async updateCategory(tenantId: string, id: string, input: { name?: string; sort?: number }) {
    const c = await this.categories.update(tenantId, id, { ...input, updatedAt: this.clock.now() })
    if (!c || c.deleted) throw notFound('Kategori')
    return toPublicCategory(c)
  }

  async deleteCategory(tenantId: string, id: string) {
    if (await this.items.existsInCategory(tenantId, id))
      throw conflict('CATEGORY_IN_USE', 'Kategori masih punya menu. Pindahkan atau hapus menunya dulu.')
    const c = await this.categories.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!c) throw notFound('Kategori')
    return { ok: true as const }
  }

  // ----- item menu -----
  async listMenuItems(tenantId: string) {
    return (await this.items.list(tenantId)).map(toPublicMenuItem)
  }

  async createMenuItem(tenantId: string, input: MenuItemInput) {
    await this.assertCategory(tenantId, input.categoryId)
    const addonIds = await this.cleanAddonIds(tenantId, input.addonIds ?? [])
    const addonGroupIds = await this.cleanAddonGroupIds(tenantId, input.addonGroupIds ?? [])
    const m = await this.items.insert({
      id: this.ids.next(),
      tenantId,
      categoryId: input.categoryId,
      name: input.name.trim(),
      price: input.price,
      onlinePrice: input.onlinePrice ?? null,
      available: input.available ?? true,
      addons: this.normalizeAddons(input.addons ?? []),
      addonIds,
      addonGroupIds,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicMenuItem(m)
  }

  async updateMenuItem(tenantId: string, id: string, input: Partial<MenuItemInput>) {
    if (input.categoryId !== undefined) await this.assertCategory(tenantId, input.categoryId)
    const { addons, addonIds, addonGroupIds, ...rest } = input
    const ids = addonIds ? await this.cleanAddonIds(tenantId, addonIds) : undefined
    const groupIds = addonGroupIds ? await this.cleanAddonGroupIds(tenantId, addonGroupIds) : undefined
    const m = await this.items.update(tenantId, id, {
      ...rest,
      ...(addons ? { addons: this.normalizeAddons(addons) } : {}),
      ...(ids ? { addonIds: ids } : {}),
      ...(groupIds ? { addonGroupIds: groupIds } : {}),
      updatedAt: this.clock.now(),
    })
    if (!m || m.deleted) throw notFound('Menu')
    return toPublicMenuItem(m)
  }

  async deleteMenuItem(tenantId: string, id: string) {
    const m = await this.items.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!m) throw notFound('Menu')
    return { ok: true as const }
  }

  // ----- add-on bersama -----
  async listAddons(tenantId: string) {
    return (await this.addons.list(tenantId)).map(toPublicAddon)
  }

  async createAddon(tenantId: string, input: SharedAddonInput) {
    let sort = input.sort
    if (sort === undefined) sort = (await this.addons.list(tenantId)).reduce((m, a) => Math.max(m, a.sort), 0) + 1
    const a = await this.addons.insert({
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      price: input.price,
      available: input.available ?? true,
      sort,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicAddon(a)
  }

  async updateAddon(tenantId: string, id: string, input: Partial<SharedAddonInput>) {
    const a = await this.addons.update(tenantId, id, {
      ...input,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      updatedAt: this.clock.now(),
    })
    if (!a || a.deleted) throw notFound('Add-on')
    return toPublicAddon(a)
  }

  /** Soft delete. Menu yang masih menyimpan id-nya cukup mengabaikannya di kasir. */
  async deleteAddon(tenantId: string, id: string) {
    const a = await this.addons.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!a) throw notFound('Add-on')
    return { ok: true as const }
  }

  // ----- kategori add-on -----
  async listAddonGroups(tenantId: string) {
    return (await this.addonGroups.list(tenantId)).map(toPublicAddonGroup)
  }

  async createAddonGroup(tenantId: string, input: AddonGroupInput) {
    const sort = input.sort ?? (await this.addonGroups.list(tenantId)).reduce((m, g) => Math.max(m, g.sort), 0) + 1
    const multiple = input.multiple ?? false
    const g = await this.addonGroups.insert({
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      required: input.required ?? false,
      multiple,
      maxSelect: multiple ? (input.maxSelect ?? null) : null,
      options: this.normalizeOptions(input.options),
      sort,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicAddonGroup(g)
  }

  async updateAddonGroup(tenantId: string, id: string, input: Partial<AddonGroupInput>) {
    const [cur] = await this.addonGroups.findManyByIds(tenantId, [id])
    if (!cur || cur.deleted) throw notFound('Kategori add-on')
    const { name, options, ...rest } = input
    const multiple = input.multiple ?? cur.multiple
    const g = await this.addonGroups.update(tenantId, id, {
      ...rest,
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(options ? { options: this.normalizeOptions(options) } : {}),
      // Batas hanya berlaku untuk pilih lebih dari satu.
      ...(multiple ? {} : { maxSelect: null }),
      updatedAt: this.clock.now(),
    })
    if (!g) throw notFound('Kategori add-on')
    return toPublicAddonGroup(g)
  }

  /** Soft delete. Menu yang masih menyimpan id-nya cukup mengabaikannya di kasir. */
  async deleteAddonGroup(tenantId: string, id: string) {
    const g = await this.addonGroups.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!g) throw notFound('Kategori add-on')
    return { ok: true as const }
  }

  private async cleanAddonGroupIds(tenantId: string, ids: string[]) {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return []
    const found = await this.addonGroups.findManyByIds(tenantId, unique)
    const alive = new Set(found.filter((g) => !g.deleted).map((g) => g.id))
    if (unique.some((id) => !alive.has(id))) throw unprocessable('ADDON_GROUP_NOT_FOUND', 'Kategori add-on tidak ditemukan')
    return unique
  }

  private normalizeOptions(options: AddonGroupInput['options']): AddonGroupOption[] {
    return options.map((o) => ({ id: o.id ?? this.ids.next(), name: o.name.trim(), price: o.price, available: o.available ?? true }))
  }

  /** Id unik, urutan dipertahankan, semua harus add-on hidup milik tenant ini. */
  private async cleanAddonIds(tenantId: string, ids: string[]) {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return []
    const found = await this.addons.findManyByIds(tenantId, unique)
    const alive = new Set(found.filter((a) => !a.deleted).map((a) => a.id))
    if (unique.some((id) => !alive.has(id))) throw unprocessable('ADDON_NOT_FOUND', 'Add-on tidak ditemukan')
    return unique
  }

  private normalizeAddons(addons: AddonInput[]): Addon[] {
    return addons.map((a) => ({ id: a.id ?? this.ids.next(), name: a.name.trim(), price: a.price }))
  }

  private async assertCategory(tenantId: string, categoryId: string | null) {
    if (categoryId === null) return
    const c = await this.categories.findById(tenantId, categoryId)
    if (!c || c.deleted) throw unprocessable('CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan')
  }
}
