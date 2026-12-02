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

/** Add-on bersama: satu master, dipakai banyak menu lewat MenuItem.addonIds. */
export interface SharedAddon {
  id: string
  tenantId: string
  name: string
  price: number
  available: boolean
  sort: number
  deleted: boolean
  updatedAt: Date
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
  addonIds: string[]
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
  addonIds: m.addonIds,
  deleted: m.deleted,
  updatedAt: m.updatedAt.toISOString(),
})

export const toPublicAddon = (a: SharedAddon) => ({
  id: a.id,
  name: a.name,
  price: a.price,
  available: a.available,
  sort: a.sort,
  deleted: a.deleted,
  updatedAt: a.updatedAt.toISOString(),
})
