import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { discountAmount } from '../src/modules/discounts/domain/discount'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
const s: Record<string, any> = {}

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kopi Promo', ownerName: 'Mat', email: 'promo@example.com', password: 'rahasia123' },
  })
  s.token = reg.json.data.accessToken
  const dev = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir depan', code: 'KSR1' } })
  s.device = dev.json.data.deviceToken
  s.deviceId = dev.json.data.device.id
  s.cat = (await h.call('POST', '/api/v1/categories', { token: s.token, body: { name: 'Kopi' } })).json.data
})
afterAll(async () => {
  await h.close()
})

describe('add-on bersama', () => {
  test('buat, urut otomatis, pasang ke banyak menu', async () => {
    const shot = await h.call('POST', '/api/v1/addons', { token: s.token, body: { name: ' Extra shot ', price: 5000 } })
    expect(shot.status).toBe(201)
    expect(shot.json.data).toMatchObject({ name: 'Extra shot', price: 5000, available: true, sort: 1 })
    const oat = await h.call('POST', '/api/v1/addons', { token: s.token, body: { name: 'Oat milk', price: 6000 } })
    expect(oat.json.data.sort).toBe(2)
    s.shot = shot.json.data
    s.oat = oat.json.data

    const latte = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: s.cat.id, name: 'Latte', price: 25000, addonIds: [s.shot.id, s.oat.id, s.shot.id] },
    })
    expect(latte.status).toBe(201)
    expect(latte.json.data.addonIds).toEqual([s.shot.id, s.oat.id])
    const ame = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: s.cat.id, name: 'Americano', price: 20000, addonIds: [s.shot.id] },
    })
    s.latte = latte.json.data
    s.ame = ame.json.data

    const bad = await h.call('PATCH', `/api/v1/menu-items/${s.ame.id}`, { token: s.token, body: { addonIds: [uuid()] } })
    expect(bad.status).toBe(422)
    expect(bad.json.error.code).toBe('ADDON_NOT_FOUND')

    const off = await h.call('PATCH', `/api/v1/addons/${s.oat.id}`, { token: s.token, body: { available: false, price: 7000 } })
    expect(off.json.data).toMatchObject({ available: false, price: 7000 })
  })

  test('hapus add-on = soft delete, tidak bisa dipasang lagi', async () => {
    const del = await h.call('DELETE', `/api/v1/addons/${s.oat.id}`, { token: s.token })
    expect(del.status).toBe(200)
    const list = await h.call('GET', '/api/v1/addons', { token: s.token })
    expect(list.json.data.map((a: any) => a.name)).toEqual(['Extra shot'])
    const re = await h.call('PATCH', `/api/v1/menu-items/${s.ame.id}`, { token: s.token, body: { addonIds: [s.oat.id] } })
    expect(re.status).toBe(422)
  })
})

describe('kategori add-on', () => {
  test('buat, aturan pilihan, pasang ke menu', async () => {
    const rice = await h.call('POST', '/api/v1/addon-groups', {
      token: s.token,
      body: { name: ' Nasi ', required: true, maxSelect: 3, options: [{ name: 'Nasi putih', price: 0 }, { name: 'Nasi uduk', price: 3000 }] },
    })
    expect(rice.status).toBe(201)
    // Pilih satu: batas maksimal diabaikan.
    expect(rice.json.data).toMatchObject({ name: 'Nasi', required: true, multiple: false, maxSelect: null, sort: 1 })
    expect(rice.json.data.options[0]).toMatchObject({ name: 'Nasi putih', price: 0, available: true })
    const topping = await h.call('POST', '/api/v1/addon-groups', {
      token: s.token,
      body: { name: 'Topping', multiple: true, options: [{ name: 'Keju', price: 5000 }] },
    })
    expect(topping.json.data).toMatchObject({ required: false, multiple: true, maxSelect: null, sort: 2 })
    s.rice = rice.json.data
    s.topping = topping.json.data

    const m = await h.call('PATCH', `/api/v1/menu-items/${s.ame.id}`, { token: s.token, body: { addonGroupIds: [s.rice.id, s.topping.id, s.rice.id] } })
    expect(m.json.data.addonGroupIds).toEqual([s.rice.id, s.topping.id])
    expect(m.json.data.addonIds).toEqual([s.shot.id])
    const bad = await h.call('PATCH', `/api/v1/menu-items/${s.ame.id}`, { token: s.token, body: { addonGroupIds: [uuid()] } })
    expect(bad.status).toBe(422)
    expect(bad.json.error.code).toBe('ADDON_GROUP_NOT_FOUND')
  })

  test('ubah: id pilihan tetap, batas hilang saat kembali ke pilih satu', async () => {
    const path = `/api/v1/addon-groups/${s.topping.id}`
    const max = await h.call('PATCH', path, { token: s.token, body: { maxSelect: 2, options: [...s.topping.options, { name: 'Telur', price: 4000 }] } })
    expect(max.json.data.maxSelect).toBe(2)
    expect(max.json.data.options[0].id).toBe(s.topping.options[0].id)
    const rename = await h.call('PATCH', path, { token: s.token, body: { name: 'Ekstra' } })
    expect(rename.json.data).toMatchObject({ name: 'Ekstra', maxSelect: 2 })
    expect(rename.json.data.options).toHaveLength(2)
    const single = await h.call('PATCH', path, { token: s.token, body: { multiple: false } })
    expect(single.json.data).toMatchObject({ multiple: false, maxSelect: null })
    expect((await h.call('PATCH', path, { token: s.token, body: { options: [] } })).status).toBe(400)
  })

  test('hapus = soft delete dan ikut sync pull; tenant lain tidak bisa mengubah', async () => {
    const other = await h.call('POST', '/api/v1/auth/register', {
      body: { cafeName: 'Lain', ownerName: 'X', email: 'lain@example.com', password: 'rahasia123' },
    })
    expect((await h.call('PATCH', `/api/v1/addon-groups/${s.rice.id}`, { token: other.json.data.accessToken, body: { name: 'Y' } })).status).toBe(404)
    expect((await h.call('DELETE', `/api/v1/addon-groups/${s.topping.id}`, { token: s.token })).status).toBe(200)
    expect((await h.call('GET', '/api/v1/addon-groups', { token: s.token })).json.data.map((g: any) => g.name)).toEqual(['Nasi'])
    const d = (await h.call('GET', '/api/v1/sync/pull', { device: s.device })).json.data
    expect(d.addonGroups.find((g: any) => g.id === s.topping.id).deleted).toBe(true)
    expect(d.addonGroups.find((g: any) => g.id === s.rice.id).options).toHaveLength(2)
    expect(d.menuItems.find((m: any) => m.id === s.ame.id).addonGroupIds).toEqual([s.rice.id, s.topping.id])
  })
})

describe('diskon', () => {
  test('buat dan validasi', async () => {
    const member = await h.call('POST', '/api/v1/discounts', {
      token: s.token,
      body: { name: 'Member 10%', kind: 'percent', value: 10, scope: 'order', maxAmount: 20000 },
    })
    expect(member.status).toBe(201)
    expect(member.json.data).toMatchObject({ kind: 'percent', value: 10, scope: 'order', maxAmount: 20000, active: true })
    s.member = member.json.data

    const potong = await h.call('POST', '/api/v1/discounts', {
      token: s.token,
      body: { name: 'Potong 5rb', kind: 'amount', value: 5000, scope: 'item', maxAmount: 1000 },
    })
    // batas hanya untuk diskon persen
    expect(potong.json.data.maxAmount).toBeNull()
    s.potong = potong.json.data

    const over = await h.call('POST', '/api/v1/discounts', { token: s.token, body: { name: 'X', kind: 'percent', value: 150, scope: 'order' } })
    expect(over.status).toBe(422)
    const toPercent = await h.call('PATCH', `/api/v1/discounts/${s.potong.id}`, { token: s.token, body: { kind: 'percent' } })
    expect(toPercent.status).toBe(422)
  })

  test('rumus potongan', () => {
    expect(discountAmount({ kind: 'percent', value: 10 }, 45500)).toBe(4550)
    expect(discountAmount({ kind: 'percent', value: 10, maxAmount: 3000 }, 45500)).toBe(3000)
    expect(discountAmount({ kind: 'amount', value: 50000 }, 20000)).toBe(20000)
    expect(discountAmount({ kind: 'percent', value: 15 }, 333)).toBe(50)
  })

  test('pull membawa profil outlet, add-on, dan diskon', async () => {
    const d = (await h.call('GET', '/api/v1/sync/pull', { device: s.device })).json.data
    expect(d.outletProfile.name).toBe('Kopi Promo')
    expect(d.addons.find((a: any) => a.id === s.oat.id).deleted).toBe(true)
    expect(d.menuItems.find((m: any) => m.id === s.latte.id).addonIds).toEqual([s.shot.id, s.oat.id])
    expect(d.discounts.map((x: any) => x.name).sort()).toEqual(['Member 10%', 'Potong 5rb'])
  })

  test('order dengan diskon item dan diskon transaksi diterima dan masuk dashboard', async () => {
    // Latte 25.000 + shot 5.000 = 30.000, potong 5.000 → 25.000; Americano 20.000. Jumlah 45.000, member 10% = 4.500.
    const orderId = uuid()
    const paidAt = new Date().toISOString()
    const payload = {
      order: {
        id: orderId, number: 'KSR1-20261202-0001', deviceId: s.deviceId, shiftId: null, employeeId: null,
        orderType: 'take_away', table: null,
        subtotal: 40500, discount: 4500, discountName: 'Member 10%', discountId: s.member.id,
        serviceCharge: 0, tax: 0, rounding: 0, total: 40500, createdAt: paidAt, paidAt,
      },
      items: [
        {
          id: uuid(), menuItemId: s.latte.id, isCustom: false, name: 'Latte', unitPrice: 25000, menuPrice: 25000, priceChanged: false, qty: 1,
          discount: 5000, discountName: 'Potong 5rb', discountId: s.potong.id, note: null,
          addons: [{ addonId: s.shot.id, name: 'Extra shot', price: 5000, isCustom: false }], lineTotal: 25000,
        },
        { id: uuid(), menuItemId: s.ame.id, isCustom: false, name: 'Americano', unitPrice: 20000, menuPrice: 20000, priceChanged: false, qty: 1, note: null, addons: [], lineTotal: 20000 },
      ],
      payments: [{ id: uuid(), method: 'cash', amount: 40500, received: 50000, change: 9500, reference: null }],
    }
    const push = await h.call('POST', '/api/v1/sync/push', {
      device: s.device,
      body: { entries: [{ id: uuid(), type: 'order.paid', entityId: orderId, createdAt: paidAt, payload }] },
    })
    expect(push.json.data.results[0].status).toBe('ok')

    const noName = structuredClone(payload)
    noName.order.id = uuid()
    noName.order.number = 'KSR1-20261202-0002'
    noName.order.discountName = '' as any
    const rej = await h.call('POST', '/api/v1/sync/push', {
      device: s.device,
      body: { entries: [{ id: uuid(), type: 'order.paid', entityId: noName.order.id, createdAt: paidAt, payload: noName }] },
    })
    expect(rej.json.data.results[0].status).toBe('rejected')
    expect(rej.json.data.results[0].reason).toContain('discountName')

    const today = paidAt.slice(0, 10)
    const sum = await h.call('GET', `/api/v1/dashboard/summary?from=${today}&to=${today}`, { token: s.token })
    expect(sum.json.data.review.discountTotal).toBe(9500)
  })
})
