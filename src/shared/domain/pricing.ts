import type { Rupiah } from './types'

/**
 * Rumus hitung struk Laris. Frontend WAJIB memakai rumus yang identik
 * (lihat docs/API.md bagian "Rumus hitung").
 *
 * Semua angka bilangan bulat rupiah. Pembulatan persentase memakai
 * Math.round (setengah ke atas).
 */
export interface PricingAddon {
  price: Rupiah
}

export interface PricingLine {
  unitPrice: Rupiah
  qty: number
  discount?: Rupiah
  addons: PricingAddon[]
}

export interface PricingRates {
  serviceOn: boolean
  servicePct: number
  taxOn: boolean
  taxPct: number
  priceIncludesTax: boolean
  roundTo100: boolean
}

export interface PricingResult {
  lines: Rupiah[]
  subtotal: Rupiah
  serviceCharge: Rupiah
  tax: Rupiah
  rounding: Rupiah
  total: Rupiah
}

export const lineTotal = (line: PricingLine): Rupiah => {
  const addons = line.addons.reduce((sum, a) => sum + a.price, 0)
  return (line.unitPrice + addons) * line.qty - (line.discount ?? 0)
}

export const calculateTotals = (
  lines: PricingLine[],
  rates: PricingRates,
  orderDiscount: Rupiah = 0,
): PricingResult => {
  const lineTotals = lines.map(lineTotal)
  const subtotal = lineTotals.reduce((s, v) => s + v, 0) - orderDiscount
  const serviceCharge = rates.serviceOn ? Math.round((subtotal * rates.servicePct) / 100) : 0
  const base = subtotal + serviceCharge
  let tax = 0
  if (rates.taxOn) {
    tax = rates.priceIncludesTax
      ? // pajak sudah termasuk harga: bagian pajak dari base
        Math.round((base * rates.taxPct) / (100 + rates.taxPct))
      : Math.round((base * rates.taxPct) / 100)
  }
  const beforeRounding = rates.priceIncludesTax ? base : base + tax
  const rounded = rates.roundTo100 ? Math.round(beforeRounding / 100) * 100 : beforeRounding
  return {
    lines: lineTotals,
    subtotal,
    serviceCharge,
    tax,
    rounding: rounded - beforeRounding,
    total: rounded,
  }
}

/** Total yang konsisten dengan komponen struk yang dikirim perangkat. */
export const expectedTotal = (o: {
  subtotal: Rupiah
  serviceCharge: Rupiah
  tax: Rupiah
  rounding: Rupiah
  taxIncluded?: boolean
}): Rupiah => o.subtotal + o.serviceCharge + (o.taxIncluded ? 0 : o.tax) + o.rounding

/** Aturan pajak per produk yang dipakai rumus (lihat modul taxes). */
export interface PricingTaxRule {
  id: string
  name: string
  pct: number
  nature: 'exclusive' | 'inclusive'
  isService: boolean
  active: boolean
  /** Format frontend: id menu + "manual" untuk item custom. */
  productIds: string[]
}

export interface PricingTaxLine extends PricingLine {
  menuItemId: string | null
  isCustom: boolean
}

export interface TaxBreakdownRow {
  taxId: string
  name: string
  pct: number
  amount: Rupiah
  included: boolean
  isService: boolean
}

/**
 * Rumus pajak per produk, identik dengan frontend calculateTotalsWithTaxes (laris-fe
 * src/domain/usecases/calculate-totals.ts):
 * - subtotal = jumlah baris (setelah diskon item) - diskon pesanan
 * - setiap aturan aktif dihitung PARALEL dari baris yang kena aturan itu, dikali rasio diskon pesanan
 * - di luar harga: round(dasar * pct / 100); termasuk harga: round(dasar * pct / (100 + pct))
 * - service = aturan isService di luar harga; pajak = jumlah di luar harga bukan service,
 *   atau jumlah termasuk harga bila tidak ada pajak di luar harga
 * - pesanan ojol bebas pajak dan service; pembulatan Rp100 setelah pajak
 */
export const calculateTotalsWithTaxes = (
  lines: PricingTaxLine[],
  rules: PricingTaxRule[],
  opts: { orderDiscount?: Rupiah; orderType?: 'dine_in' | 'take_away' | 'online'; roundTo100?: boolean } = {},
) => {
  const totals = lines.map(lineTotal)
  const itemsTotal = totals.reduce((s, v) => s + v, 0)
  const subtotal = itemsTotal - (opts.orderDiscount ?? 0)
  const ratio = itemsTotal > 0 ? subtotal / itemsTotal : 1
  const taxBreakdown: TaxBreakdownRow[] = []
  let serviceCharge = 0
  let exclusive = 0
  let inclusive = 0
  if (opts.orderType !== 'online' && subtotal > 0) {
    for (const r of rules) {
      if (!r.active || r.pct <= 0) continue
      const ids = new Set(r.productIds)
      const gross = lines.reduce((s, l, i) => (ids.has(l.isCustom || !l.menuItemId ? 'manual' : l.menuItemId) ? s + totals[i]! : s), 0)
      if (gross <= 0) continue
      const base = gross * ratio
      const included = r.nature === 'inclusive'
      const amount = included ? Math.round((base * r.pct) / (100 + r.pct)) : Math.round((base * r.pct) / 100)
      taxBreakdown.push({ taxId: r.id, name: r.name, pct: r.pct, amount, included, isService: r.isService })
      if (included) inclusive += amount
      else if (r.isService) serviceCharge += amount
      else exclusive += amount
    }
  }
  const raw = subtotal + serviceCharge + exclusive
  const total = opts.roundTo100 && raw > 0 ? Math.round(raw / 100) * 100 : raw
  return {
    subtotal,
    serviceCharge,
    tax: exclusive > 0 ? exclusive : inclusive,
    taxIncluded: exclusive === 0 && inclusive > 0,
    rounding: total - raw,
    total,
    taxBreakdown,
  }
}
