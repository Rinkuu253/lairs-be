/** Pajak dan biaya layanan per produk. Sumber kebenaran ada di server; perangkat menarik lewat /sync/pull. */
export type TaxNature = 'exclusive' | 'inclusive'
export const TAX_NATURES: TaxNature[] = ['exclusive', 'inclusive']

/** Penanda item custom / tagihan tambahan di daftar produk frontend (productIds). */
export const MANUAL_PRODUCT_ID = 'manual'

export interface TaxRule {
  id: string
  tenantId: string
  name: string
  pct: number
  nature: TaxNature
  isService: boolean
  appliesToAllItems: boolean
  appliesToCustom: boolean
  active: boolean
  sort: number
  deleted: boolean
  updatedAt: Date
  /** Menu yang kena pajak ini (diabaikan bila appliesToAllItems). */
  menuItemIds: string[]
}

/** Sama dengan frontend: nama berisi "service" atau "layanan" dianggap biaya layanan. */
export const isServiceTaxName = (name: string) => /service|layanan/i.test(name)

export const defaultTaxRules = (tenantId: string, nextId: () => string, now: Date): TaxRule[] =>
  [
    { name: 'PB1 (Pajak Restoran)', pct: 10, isService: false, all: true, active: true },
    { name: 'Service', pct: 5, isService: true, all: true, active: true },
    { name: 'PPN', pct: 11, isService: false, all: false, active: false },
  ].map((d, i) => ({
    id: nextId(),
    tenantId,
    name: d.name,
    pct: d.pct,
    nature: 'exclusive' as const,
    isService: d.isService,
    appliesToAllItems: d.all,
    appliesToCustom: d.all,
    active: d.active,
    sort: i + 1,
    deleted: false,
    updatedAt: now,
    menuItemIds: [],
  }))

/**
 * Bentuk publik. `productIds` mengikuti format frontend (TaxRule.productIds):
 * id menu yang kena pajak ditambah "manual" bila berlaku untuk item custom.
 */
export const toPublicTaxRule = (r: TaxRule, allMenuItemIds: string[]) => {
  const menuIds = r.appliesToAllItems ? allMenuItemIds : r.menuItemIds
  return {
    id: r.id,
    name: r.name,
    pct: r.pct,
    nature: r.nature,
    isService: r.isService,
    active: r.active,
    appliesToAllItems: r.appliesToAllItems,
    appliesToCustom: r.appliesToCustom,
    menuItemIds: r.appliesToAllItems ? [] : r.menuItemIds,
    productIds: [...(r.appliesToCustom ? [MANUAL_PRODUCT_ID] : []), ...menuIds],
    sort: r.sort,
    deleted: r.deleted,
    updatedAt: r.updatedAt.toISOString(),
  }
}
