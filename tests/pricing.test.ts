import { describe, expect, test } from 'bun:test'
import { calculateTotals, expectedTotal } from '../src/shared/domain/pricing'

const rates = { serviceOn: true, servicePct: 5, taxOn: true, taxPct: 10, priceIncludesTax: false, roundTo100: true }

describe('calculateTotals', () => {
  test('contoh kontrak: subtotal 76000, service 5%, PB1 10%, bulat ke 100', () => {
    const r = calculateTotals(
      [
        { unitPrice: 22000, qty: 2, addons: [] },
        { unitPrice: 18000, qty: 1, addons: [{ price: 5000 }] },
        { unitPrice: 9000, qty: 1, addons: [] },
      ],
      rates,
    )
    expect(r.subtotal).toBe(76000)
    expect(r.serviceCharge).toBe(3800)
    expect(r.tax).toBe(7980)
    expect(r.rounding).toBe(20)
    expect(r.total).toBe(87800)
    expect(expectedTotal(r)).toBe(r.total)
  })

  test('tanpa service, pajak, dan pembulatan', () => {
    const r = calculateTotals([{ unitPrice: 15500, qty: 3, discount: 500, addons: [] }], {
      ...rates,
      serviceOn: false,
      taxOn: false,
      roundTo100: false,
    })
    expect(r).toMatchObject({ subtotal: 46000, serviceCharge: 0, tax: 0, rounding: 0, total: 46000 })
  })

  test('harga sudah termasuk pajak', () => {
    const r = calculateTotals([{ unitPrice: 11000, qty: 1, addons: [] }], {
      ...rates,
      serviceOn: false,
      priceIncludesTax: true,
      roundTo100: false,
    })
    expect(r.tax).toBe(1000)
    expect(r.total).toBe(11000)
    expect(expectedTotal({ ...r, taxIncluded: true })).toBe(11000)
  })
})
