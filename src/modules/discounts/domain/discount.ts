export type DiscountKind = 'percent' | 'amount'
export type DiscountScope = 'order' | 'item'

/**
 * Diskon/promo master. Kasir memilihnya di layar kasir; nama dan potongan
 * disalin ke order (orders.discount_* / order_items.discount_*), jadi
 * mengubah atau menghapus diskon tidak mengubah transaksi lama.
 */
export interface Discount {
  id: string
  tenantId: string
  name: string
  kind: DiscountKind
  /** Persen (1-100) untuk kind=percent, rupiah untuk kind=amount. */
  value: number
  scope: DiscountScope
  maxAmount: number | null
  /** Hanya tampil di kasir bila transaksi punya member. */
  membersOnly: boolean
  active: boolean
  sort: number
  deleted: boolean
  updatedAt: Date
}

export const toPublicDiscount = (d: Discount) => ({
  id: d.id,
  name: d.name,
  kind: d.kind,
  value: d.value,
  scope: d.scope,
  maxAmount: d.maxAmount,
  membersOnly: d.membersOnly,
  active: d.active,
  sort: d.sort,
  deleted: d.deleted,
  updatedAt: d.updatedAt.toISOString(),
})

/**
 * Potongan rupiah dari dasar `base`. Sama persis dengan frontend
 * (laris-fe src/domain/entities/discount.ts): persen dibulatkan Math.round,
 * dibatasi maxAmount, dan tidak pernah melebihi base.
 */
export const discountAmount = (d: { kind: DiscountKind; value: number; maxAmount?: number | null }, base: number): number => {
  if (base <= 0) return 0
  const raw = d.kind === 'percent' ? Math.round((base * d.value) / 100) : d.value
  const capped = d.maxAmount != null ? Math.min(raw, d.maxAmount) : raw
  return Math.max(0, Math.min(base, capped))
}
