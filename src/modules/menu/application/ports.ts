import type { AddonGroup, Category, MenuItem, SharedAddon } from '../domain/menu'

export interface CategoryRepository {
  list(tenantId: string): Promise<Category[]>
  findById(tenantId: string, id: string): Promise<Category | null>
  changedSince(tenantId: string, since: Date | null): Promise<Category[]>
  insert(c: Category): Promise<Category>
  update(tenantId: string, id: string, patch: Partial<Category>): Promise<Category | null>
}

export interface MenuItemRepository {
  list(tenantId: string): Promise<MenuItem[]>
  /** Ada item menu hidup di kategori ini? */
  existsInCategory(tenantId: string, categoryId: string): Promise<boolean>
  findManyByIds(tenantId: string, ids: string[]): Promise<MenuItem[]>
  changedSince(tenantId: string, since: Date | null): Promise<MenuItem[]>
  insert(m: MenuItem): Promise<MenuItem>
  update(tenantId: string, id: string, patch: Partial<MenuItem>): Promise<MenuItem | null>
}

export interface AddonRepository {
  list(tenantId: string): Promise<SharedAddon[]>
  findManyByIds(tenantId: string, ids: string[]): Promise<SharedAddon[]>
  changedSince(tenantId: string, since: Date | null): Promise<SharedAddon[]>
  insert(a: SharedAddon): Promise<SharedAddon>
  update(tenantId: string, id: string, patch: Partial<SharedAddon>): Promise<SharedAddon | null>
}

export interface AddonGroupRepository {
  list(tenantId: string): Promise<AddonGroup[]>
  findManyByIds(tenantId: string, ids: string[]): Promise<AddonGroup[]>
  changedSince(tenantId: string, since: Date | null): Promise<AddonGroup[]>
  insert(g: AddonGroup): Promise<AddonGroup>
  update(tenantId: string, id: string, patch: Partial<AddonGroup>): Promise<AddonGroup | null>
}
