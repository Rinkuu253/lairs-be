import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { conflict, notFound, unprocessable } from '../../../shared/domain/errors'
import { toPublicCategory, toPublicMenuItem, type Addon } from '../domain/menu'
import type { CategoryRepository, MenuItemRepository } from './ports'

type AddonInput = { id?: string; name: string; price: number }

export interface MenuItemInput {
  categoryId: string | null
  name: string
  price: number
  onlinePrice?: number | null
  available?: boolean
  addons?: AddonInput[]
}

/** Hapus = soft delete (deleted=true) agar perubahan sampai ke perangkat lewat /sync/pull. */
export class MenuService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly items: MenuItemRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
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
    const m = await this.items.insert({
      id: this.ids.next(),
      tenantId,
      categoryId: input.categoryId,
      name: input.name.trim(),
      price: input.price,
      onlinePrice: input.onlinePrice ?? null,
      available: input.available ?? true,
      addons: this.normalizeAddons(input.addons ?? []),
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicMenuItem(m)
  }

  async updateMenuItem(tenantId: string, id: string, input: Partial<MenuItemInput>) {
    if (input.categoryId !== undefined) await this.assertCategory(tenantId, input.categoryId)
    const { addons, ...rest } = input
    const m = await this.items.update(tenantId, id, {
      ...rest,
      ...(addons ? { addons: this.normalizeAddons(addons) } : {}),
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

  private normalizeAddons(addons: AddonInput[]): Addon[] {
    return addons.map((a) => ({ id: a.id ?? this.ids.next(), name: a.name.trim(), price: a.price }))
  }

  private async assertCategory(tenantId: string, categoryId: string | null) {
    if (categoryId === null) return
    const c = await this.categories.findById(tenantId, categoryId)
    if (!c || c.deleted) throw unprocessable('CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan')
  }
}
