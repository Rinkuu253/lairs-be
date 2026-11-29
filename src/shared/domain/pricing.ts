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
