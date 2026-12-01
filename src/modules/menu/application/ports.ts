import type { Category, MenuItem } from '../domain/menu'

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
