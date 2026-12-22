import { and, asc, eq, gt, inArray } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { addonGroups, addons, categories, menuItems } from '../../../infrastructure/db/schema'
import type { AddonGroupRepository, AddonRepository, CategoryRepository, MenuItemRepository } from '../application/ports'
import type { AddonGroup, Category, MenuItem, SharedAddon } from '../domain/menu'

const stripCat = ({ createdAt: _c, ...r }: typeof categories.$inferSelect): Category => r
const stripItem = ({ createdAt: _c, ...r }: typeof menuItems.$inferSelect): MenuItem => r
const stripAddon = ({ createdAt: _c, ...r }: typeof addons.$inferSelect): SharedAddon => r
const stripGroup = ({ createdAt: _c, ...r }: typeof addonGroups.$inferSelect): AddonGroup => r

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(categories)
      .where(and(eq(categories.tenantId, tenantId), eq(categories.deleted, false)))
      .orderBy(asc(categories.sort), asc(categories.name))
    return rows.map(stripCat)
  }

  async findById(tenantId: string, id: string) {
    const [r] = await this.db
      .select()
      .from(categories)
      .where(and(eq(categories.tenantId, tenantId), eq(categories.id, id)))
    return r ? stripCat(r) : null
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(categories)
      .where(since ? and(eq(categories.tenantId, tenantId), gt(categories.updatedAt, since)) : eq(categories.tenantId, tenantId))
    return rows.map(stripCat)
  }

  async insert(c: Category) {
    const [r] = await this.db.insert(categories).values(c).returning()
    return stripCat(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<Category>) {
    const [r] = await this.db
      .update(categories)
      .set(patch)
      .where(and(eq(categories.tenantId, tenantId), eq(categories.id, id)))
      .returning()
    return r ? stripCat(r) : null
  }
}

export class DrizzleMenuItemRepository implements MenuItemRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.tenantId, tenantId), eq(menuItems.deleted, false)))
      .orderBy(asc(menuItems.name))
    return rows.map(stripItem)
  }

  async existsInCategory(tenantId: string, categoryId: string) {
    const [r] = await this.db
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(and(eq(menuItems.tenantId, tenantId), eq(menuItems.categoryId, categoryId), eq(menuItems.deleted, false)))
      .limit(1)
    return !!r
  }

  async findManyByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return []
    const rows = await this.db
      .select()
      .from(menuItems)
      .where(and(eq(menuItems.tenantId, tenantId), inArray(menuItems.id, ids)))
    return rows.map(stripItem)
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(menuItems)
      .where(since ? and(eq(menuItems.tenantId, tenantId), gt(menuItems.updatedAt, since)) : eq(menuItems.tenantId, tenantId))
    return rows.map(stripItem)
  }

  async insert(m: MenuItem) {
    const [r] = await this.db.insert(menuItems).values(m).returning()
    return stripItem(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<MenuItem>) {
    const [r] = await this.db
      .update(menuItems)
      .set(patch)
      .where(and(eq(menuItems.tenantId, tenantId), eq(menuItems.id, id)))
      .returning()
    return r ? stripItem(r) : null
  }
}

export class DrizzleAddonRepository implements AddonRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(addons)
      .where(and(eq(addons.tenantId, tenantId), eq(addons.deleted, false)))
      .orderBy(asc(addons.sort), asc(addons.name))
    return rows.map(stripAddon)
  }

  async findManyByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return []
    const rows = await this.db
      .select()
      .from(addons)
      .where(and(eq(addons.tenantId, tenantId), inArray(addons.id, ids)))
    return rows.map(stripAddon)
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(addons)
      .where(since ? and(eq(addons.tenantId, tenantId), gt(addons.updatedAt, since)) : eq(addons.tenantId, tenantId))
    return rows.map(stripAddon)
  }

  async insert(a: SharedAddon) {
    const [r] = await this.db.insert(addons).values(a).returning()
    return stripAddon(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<SharedAddon>) {
    const [r] = await this.db
      .update(addons)
      .set(patch)
      .where(and(eq(addons.tenantId, tenantId), eq(addons.id, id)))
      .returning()
    return r ? stripAddon(r) : null
  }
}

export class DrizzleAddonGroupRepository implements AddonGroupRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(addonGroups)
      .where(and(eq(addonGroups.tenantId, tenantId), eq(addonGroups.deleted, false)))
      .orderBy(asc(addonGroups.sort), asc(addonGroups.name))
    return rows.map(stripGroup)
  }

  async findManyByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return []
    const rows = await this.db
      .select()
      .from(addonGroups)
      .where(and(eq(addonGroups.tenantId, tenantId), inArray(addonGroups.id, ids)))
    return rows.map(stripGroup)
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(addonGroups)
      .where(since ? and(eq(addonGroups.tenantId, tenantId), gt(addonGroups.updatedAt, since)) : eq(addonGroups.tenantId, tenantId))
    return rows.map(stripGroup)
  }

  async insert(g: AddonGroup) {
    const [r] = await this.db.insert(addonGroups).values(g).returning()
    return stripGroup(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<AddonGroup>) {
    const [r] = await this.db
      .update(addonGroups)
      .set(patch)
      .where(and(eq(addonGroups.tenantId, tenantId), eq(addonGroups.id, id)))
      .returning()
    return r ? stripGroup(r) : null
  }
}
