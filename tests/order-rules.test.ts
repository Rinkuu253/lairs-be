import { describe, expect, test } from 'bun:test'
import { detectOrderFlags, validatePaidOrder, type PaidOrder } from '../src/modules/sync/domain/order'

const deviceId = '01937a00-0000-7000-8000-000000000001'
const base = (): PaidOrder => ({
  order: {
    id: '01937a00-0000-7000-8000-0000000000a1',
    number: 'KSR1-20261129-0001',
    deviceId,
    shiftId: null,
    employeeId: null,
    orderType: 'take_away',
    table: null,
    subtotal: 23000,
    serviceCharge: 0,
    tax: 0,
    rounding: 0,
    total: 23000,
    createdAt: '2026-11-29T05:00:00Z',
    paidAt: '2026-11-29T05:01:00Z',
  },
  items: [
    {
      id: '01937a00-0000-7000-8000-0000000000b1',
      menuItemId: null,
      isCustom: true,
      name: 'Teh tarik less sugar',
      unitPrice: 18000,
      menuPrice: null,
      priceChanged: false,
      qty: 1,
      note: null,
      addons: [{ addonId: null, name: 'Extra keju', price: 5000, isCustom: true }],
      lineTotal: 23000,
    },
  ],
  payments: [{ id: '01937a00-0000-7000-8000-0000000000c1', method: 'cash', amount: 23000, received: 50000, change: 27000, reference: null }],
})
const ctx = { deviceId, deviceCode: 'KSR1' }

describe('validatePaidOrder', () => {
  test('order valid', () => expect(validatePaidOrder(base(), ctx)).toEqual([]))

  test('lineTotal salah ditolak', () => {
    const p = base()
    p.items[0]!.lineTotal = 18000
    expect(validatePaidOrder(p, ctx).join()).toContain('lineTotal')
  })

  test('kembalian salah dan pembayaran kurang ditolak', () => {
    const p = base()
    p.payments[0]!.change = 1
    p.payments[0]!.amount = 20000
    const errs = validatePaidOrder(p, ctx).join()
    expect(errs).toContain('jumlah pembayaran')
  })

  test('harga diubah wajib menyimpan harga asli', () => {
    const p = base()
    Object.assign(p.items[0]!, { isCustom: false, menuItemId: deviceId, priceChanged: true, menuPrice: null })
    expect(validatePaidOrder(p, ctx).join()).toContain('menuPrice')
  })

  test('prefiks nomor struk harus kode perangkat', () => {
    const p = base()
    p.order.number = 'KSR2-20261129-0001'
    expect(validatePaidOrder(p, ctx).join()).toContain('kode perangkat')
  })
})

describe('detectOrderFlags', () => {
  test('jam perangkat di masa depan ditandai', () => {
    const flags = detectOrderFlags(base(), {
      receivedAt: new Date('2026-11-29T04:00:00Z'),
      knownMenuItemIds: new Set(),
      knownEmployeeIds: new Set(),
    })
    expect(flags).toContain('clock_skew')
  })
})

describe('diskon di order', () => {
  test('diskon item melebihi harga ditolak', () => {
    const p = base()
    Object.assign(p.items[0]!, { discount: 30000, discountName: 'X', lineTotal: -7000 })
    expect(validatePaidOrder(p, ctx).join()).toContain('melebihi harga item')
  })
  test('diskon transaksi valid', () => {
    const p = base()
    Object.assign(p.order, { discount: 3000, discountName: 'Promo', subtotal: 20000, total: 20000 })
    p.payments[0]!.amount = 20000
    p.payments[0]!.change = 30000
    expect(validatePaidOrder(p, ctx)).toEqual([])
  })
})
