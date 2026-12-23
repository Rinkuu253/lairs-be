import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let token = ''
const dev: Record<'a' | 'b', { id: string; token: string; code: string }> = {} as never

const push = async (d: 'a' | 'b', entries: { type: string; payload: any }[]) => {
  const r = await h.call('POST', '/api/v1/sync/push', {
    device: dev[d].token,
    body: {
      entries: entries.map((e) => ({
        id: uuid(),
        type: e.type,
        entityId: e.payload.id ?? e.payload.order.id,
        createdAt: '2026-12-23T03:00:00Z',
        payload: e.payload,
      })),
    },
  })
  expect(r.status).toBe(200)
  return r.json.data.results as { status: string; reason?: string; flags?: string[] }[]
}
const pull = async (d: 'a' | 'b', since?: string) =>
  (await h.call('GET', `/api/v1/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`, { device: dev[d].token })).json.data

const line = (name: string, qty = 1) => ({ id: uuid(), menuItemId: null, isCustom: true, name, unitPrice: 10000, menuPrice: null, qty, note: null, addons: [] })
const saved = (id: string, lines: any[], o: Record<string, unknown> = {}) => ({
  type: 'bill.saved',
  payload: { id, customerName: 'Meja 4', openedAt: '2026-12-23T03:00:00Z', savedAt: '2026-12-23T03:00:00Z', orderType: 'dine_in', table: '4', lines, removedLineIds: [], ...o },
})
let seq = 0
const paid = (d: 'a' | 'b', billId: string, lines: any[]) => {
  const total = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)
  return {
    type: 'order.paid',
    payload: {
      order: {
        id: uuid(), number: `${dev[d].code}-20261223-${String(++seq).padStart(4, '0')}`, deviceId: dev[d].id, shiftId: null, employeeId: null,
        orderType: 'dine_in', table: '4', subtotal: total, serviceCharge: 0, tax: 0, rounding: 0, total, billId,
        createdAt: '2026-12-23T03:30:00Z', paidAt: '2026-12-23T03:30:00Z',
      },
      items: lines.map((l) => ({ ...l, id: uuid(), priceChanged: false, lineTotal: l.qty * l.unitPrice })),
      payments: [{ id: uuid(), method: 'cash', amount: total, received: total, change: 0, reference: null }],
      billLineIds: lines.map((l) => l.id),
    },
  }
}
const names = (b: any) => b.lines.map((l: any) => l.name).sort()

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', { body: { cafeName: 'Kopi Bill', ownerName: 'Mat', email: 'bill@example.com', password: 'rahasia123' } })
  token = reg.json.data.accessToken
  for (const [k, name] of [['a', 'Kasir A'], ['b', 'Kasir B']] as const) {
    const r = await h.call('POST', '/api/v1/devices', { token, body: { name, code: `KS${k.toUpperCase()}` } })
    dev[k] = { id: r.json.data.device.id, token: r.json.data.deviceToken, code: r.json.data.device.code }
  }
})
afterAll(async () => {
  await h.close()
})

describe('pengaturan open bill', () => {
  test('bawaannya mati, klien lama yang tidak mengirim openBillOn tidak mengubahnya', async () => {
    const get = await h.call('GET', '/api/v1/settings/payment', { token })
    expect(get.json.data.openBillOn).toBe(false)
    const { openBillOn: _, ...old } = get.json.data
    const on = await h.call('PUT', '/api/v1/settings/payment', { token, body: { ...old, openBillOn: true } })
    expect(on.json.data.openBillOn).toBe(true)
    const legacy = await h.call('PUT', '/api/v1/settings/payment', { token, body: old })
    expect(legacy.status).toBe(200)
    expect(legacy.json.data.openBillOn).toBe(true)
    expect((await pull('a')).paymentSettings.openBillOn).toBe(true)
  })
})

describe('open bill', () => {
  test('dua perangkat menambah item ke bill yang sama tanpa saling menimpa, lalu dibayar', async () => {
    const id = uuid()
    const kopi = line('Kopi', 2)
    const roti = line('Roti')
    const teh = line('Teh')
    expect((await push('a', [saved(id, [kopi])]))[0]!.status).toBe('ok')
    const first = await pull('b')
    expect(first.bills).toHaveLength(1)
    expect(first.bills[0]).toMatchObject({ id, customerName: 'Meja 4', itemCount: 2, status: 'open' })

    await push('b', [saved(id, [roti])])
    await push('a', [saved(id, [teh, { ...kopi, qty: 1 }])])
    const all = (await pull('b')).bills[0]
    expect(names(all)).toEqual(['Kopi', 'Roti', 'Teh'])
    expect(all.itemCount).toBe(3)

    expect((await push('b', [paid('b', id, all.lines)]))[0]!.status).toBe('ok')
    expect((await pull('a')).bills).toEqual([])
    expect((await pull('a', first.cursor)).bills[0]).toMatchObject({ id, status: 'paid', lines: [] })
  })

  test('item yang datang setelah bill dibayar tetap tampil sebagai sisa, diskon tidak dipotong lagi', async () => {
    const id = uuid()
    const kopi = line('Kopi')
    const roti = line('Roti')
    const orderDiscount = { discountId: null, name: 'Potongan', kind: 'amount', value: 1000, maxAmount: null }
    await push('a', [saved(id, [kopi], { orderDiscount })])
    await push('a', [paid('a', id, [kopi])])
    expect((await push('b', [saved(id, [roti, { ...kopi, qty: 5 }], { orderDiscount })]))[0]!.status).toBe('ok')
    const b = (await pull('a')).bills.find((x: any) => x.id === id)
    expect(names(b)).toEqual(['Roti'])
    expect(b).toMatchObject({ status: 'open', orderDiscount: null, closedAt: null })
    await push('a', [paid('a', id, [roti])])
    expect((await pull('a')).bills).toEqual([])
  })

  test('dibayar di dua perangkat: kedua order tersimpan, yang kedua ditandai', async () => {
    const id = uuid()
    const kopi = line('Kopi')
    await push('a', [saved(id, [kopi])])
    expect((await push('a', [paid('a', id, [kopi])]))[0]!.status).toBe('ok')
    const second = (await push('b', [paid('b', id, [kopi])]))[0]!
    expect(second).toMatchObject({ status: 'conflict', flags: ['bill_paid_twice'] })
  })

  test('batal hanya menutup item yang terlihat kasir, dan tercatat alasannya', async () => {
    const id = uuid()
    const kopi = line('Kopi')
    const roti = line('Roti')
    await push('a', [saved(id, [kopi])])
    await push('b', [saved(id, [roti])])
    const cancel = (lineIds: string[]) => ({ type: 'bill.cancelled', payload: { id, cancelledAt: '2026-12-23T03:40:00Z', lineIds, reason: 'Tamu pergi' } })
    expect((await push('a', [cancel([kopi.id])]))[0]!.status).toBe('ok')
    expect(names((await pull('a')).bills[0])).toEqual(['Roti'])
    await push('a', [cancel([roti.id])])
    expect((await push('b', [cancel([roti.id])]))[0]!.status).toBe('duplicate')
    const list = await h.call('GET', '/api/v1/bills?status=cancelled', { token })
    expect(list.status).toBe(200)
    expect(list.json.data[0]).toMatchObject({ id, cancelReason: 'Tamu pergi', status: 'cancelled' })
  })

  test('dua perangkat mengirim bersamaan: semua item masuk', async () => {
    const id = uuid()
    await push('a', [saved(id, [line('Awal')])])
    await Promise.all(Array.from({ length: 6 }, (_, i) => push(i % 2 ? 'a' : 'b', [saved(id, [line(`T${i}`)])])))
    expect((await pull('a')).bills.find((b: any) => b.id === id).lines).toHaveLength(7)
  })

  test('bill yang belum dibayar tetap ada setelah open bill dimatikan', async () => {
    const cur = (await h.call('GET', '/api/v1/settings/payment', { token })).json.data
    await h.call('PUT', '/api/v1/settings/payment', { token, body: { ...cur, openBillOn: false } })
    const p = await pull('b')
    expect(p.paymentSettings.openBillOn).toBe(false)
    expect(p.bills).toHaveLength(1)
    expect((await h.call('GET', '/api/v1/bills?status=open', { token })).json.data).toHaveLength(1)
  })
})
