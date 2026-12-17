import { describe, expect, test } from 'bun:test'
import { calculateTotals, calculateTotalsWithTaxes, expectedTotal } from '../src/shared/domain/pricing'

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

describe('pajak per produk (sama dengan frontend)', () => {
  const rules = [
    { id: 'pb1', name: 'PB1', pct: 10, nature: 'exclusive' as const, isService: false, active: true, productIds: ['manual', 'kopi'] },
    { id: 'svc', name: 'Service', pct: 5, nature: 'exclusive' as const, isService: true, active: true, productIds: ['kopi'] },
  ]
  const kopi = { menuItemId: 'kopi', isCustom: false, unitPrice: 20000, qty: 2, addons: [] }
  const custom = { menuItemId: null, isCustom: true, unitPrice: 15000, qty: 1, addons: [] }

  test('pajak dan service paralel dari produk kena pajak, diskon pesanan dibagi rata', () => {
    const r = calculateTotalsWithTaxes([kopi, custom], rules, { orderDiscount: 5500, roundTo100: true })
    // subtotal 49.500, rasio 0,9: PB1 dari 55.000*0,9 = 4.950, service dari 40.000*0,9 = 1.800
    expect(r).toMatchObject({ subtotal: 49500, tax: 4950, serviceCharge: 1800, taxIncluded: false, total: 56300, rounding: 50 })
    expect(r.taxBreakdown.map((x) => x.amount)).toEqual([4950, 1800])
  })

  test('ojol bebas pajak dan service; pajak termasuk harga tidak menambah total', () => {
    expect(calculateTotalsWithTaxes([kopi], rules, { orderType: 'online' })).toMatchObject({ tax: 0, serviceCharge: 0, total: 40000, taxBreakdown: [] })
    const inc = calculateTotalsWithTaxes([kopi], [{ ...rules[0]!, nature: 'inclusive' }])
    expect(inc).toMatchObject({ tax: 3636, taxIncluded: true, total: 40000 })
  })
})
