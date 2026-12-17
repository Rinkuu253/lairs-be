import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let token = ''
const devs: { id: string; code: string; token: string }[] = []
let kasir = ''
let supervisor = ''

const paid = (dev: { id: string; code: string }, seq: number, savedOrderId?: string) => {
  const now = new Date().toISOString()
  const id = uuid()
  return {
    id: uuid(),
    type: 'order.paid',
    entityId: id,
    createdAt: now,
    payload: {
      order: {
        id, number: `${dev.code}-20261217-${String(seq).padStart(4, '0')}`, deviceId: dev.id, shiftId: null, employeeId: null,
        orderType: 'take_away', table: null, subtotal: 23000, serviceCharge: 0, tax: 0, rounding: 0, total: 23000,
        createdAt: now, paidAt: now, ...(savedOrderId ? { savedOrderId } : {}),
      },
      items: [{ id: uuid(), menuItemId: null, isCustom: true, name: 'Teh tarik', unitPrice: 23000, menuPrice: null, priceChanged: false, qty: 1, note: null, addons: [], lineTotal: 23000 }],
      payments: [{ id: uuid(), method: 'cash', amount: 23000, received: 50000, change: 27000, reference: null }],
    },
  }
}

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kafe Void', ownerName: 'Ani', email: 'void@example.com', password: 'rahasia123' },
  })
  token = reg.json.data.accessToken
  for (const code of ['KSR1', 'KSR2']) {
    const r = await h.call('POST', '/api/v1/devices', { token, body: { name: code, code } })
    devs.push({ id: r.json.data.device.id, code, token: r.json.data.deviceToken })
  }
  kasir = (await h.call('POST', '/api/v1/employees', { token, body: { name: 'Rina', role: 'kasir', pin: '246813' } })).json.data.id
  supervisor = (await h.call('POST', '/api/v1/employees', { token, body: { name: 'Budi', role: 'supervisor', pin: '135792' } })).json.data.id
})
afterAll(async () => {
  await h.close()
})

describe('void transaksi dari admin', () => {
  let first = ''
  let second = ''
  test('pesanan tersimpan yang sama dibayar di dua perangkat: order kedua ditandai saved_order_paid_twice', async () => {
    const saved = uuid()
    const a = paid(devs[0]!, 1, saved)
    const b = paid(devs[1]!, 1, saved)
    first = a.entityId
    second = b.entityId
    const ra = await h.call('POST', '/api/v1/sync/push', { device: devs[0]!.token, body: { entries: [a] } })
    expect(ra.json.data.results[0].status).toBe('ok')
    const rb = await h.call('POST', '/api/v1/sync/push', { device: devs[1]!.token, body: { entries: [b] } })
    expect(rb.json.data.results[0].status).toBe('conflict')
    expect(rb.json.data.results[0].flags).toContain('saved_order_paid_twice')

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
    const list = await h.call('GET', `/api/v1/orders?from=${today}&to=${today}`, { token })
    const row = list.json.data.items.find((o: { id: string }) => o.id === second)
    expect(row.flags).toContain('saved_order_paid_twice')
  })

  test('penyetuju kasir ditolak 403; supervisor tercatat; void kedua 409', async () => {
    const bad = await h.call('POST', `/api/v1/orders/${second}/void`, { token, body: { reason: 'Dobel', approvedBy: kasir } })
    expect(bad.status).toBe(403)
    expect(bad.json.error.code).toBe('APPROVER_NOT_ALLOWED')

    const ok = await h.call('POST', `/api/v1/orders/${second}/void`, { token, body: { reason: 'Dobel bayar pesanan tersimpan', approvedBy: supervisor } })
    expect(ok.status).toBe(200)
    expect(ok.json.data.order.status).toBe('voided')
    const ev = ok.json.data.events[0]
    expect(ev.type).toBe('void')
    expect(ev.approvedBy).toBe(supervisor)
    expect(ev.approvedByName).toBe('Budi')
    expect(ev.reason).toBe('Dobel bayar pesanan tersimpan')
    expect(ev.source).toBe('dashboard')

    const again = await h.call('POST', `/api/v1/orders/${second}/void`, { token, body: { reason: 'lagi' } })
    expect(again.status).toBe(409)
  })

  test('order batal dikirim ke semua perangkat lewat voidedOrders; omzet dashboard tidak menghitungnya', async () => {
    const pull = await h.call('GET', '/api/v1/sync/pull', { device: devs[0]!.token })
    expect(pull.json.data.voidedOrders.map((v: { orderId: string }) => v.orderId)).toEqual([second])
    const later = await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`, { device: devs[0]!.token })
    expect(later.json.data.voidedOrders).toEqual([])

    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
    const dash = await h.call('GET', `/api/v1/dashboard/summary?from=${today}&to=${today}`, { token })
    expect(dash.status).toBe(200)
    expect(dash.json.data.omzet).toBe(23000)
    expect(dash.json.data.trxCount).toBe(1)
    expect(first).not.toBe('')
  })
})
