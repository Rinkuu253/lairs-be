export interface Category {
  id: string
  tenantId: string
  name: string
  sort: number
  deleted: boolean
  updatedAt: Date
}

export interface Addon {
  id: string
  name: string
  price: number
}

export interface MenuItem {
  id: string
  tenantId: string
  categoryId: string | null
  name: string
  price: number
  onlinePrice: number | null
  available: boolean
  addons: Addon[]
  deleted: boolean
  updatedAt: Date
}

export const toPublicCategory = (c: Category) => ({
  id: c.id,
  name: c.name,
  sort: c.sort,
  deleted: c.deleted,
  updatedAt: c.updatedAt.toISOString(),
})

export const toPublicMenuItem = (m: MenuItem) => ({
  id: m.id,
  categoryId: m.categoryId,
  name: m.name,
  price: m.price,
  onlinePrice: m.onlinePrice,
  available: m.available,
  addons: m.addons,
  deleted: m.deleted,
  updatedAt: m.updatedAt.toISOString(),
})
