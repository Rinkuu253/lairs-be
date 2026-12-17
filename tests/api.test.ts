import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { derivePinHash } from '../src/infrastructure/security/pin-hasher'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
const s: Record<string, any> = {}

beforeAll(async () => {
  h = await setupApp()
})
afterAll(async () => {
  await h.close()
})

const paidOrder = (o: {
  number: string
  items: any[]
  paidAt?: string
  createdAt?: string
  employeeId?: string | null
  method?: 'cash' | 'qris' | 'edc'
}) => {
  const id = uuid()
  const subtotal = o.items.reduce((a, i) => a + i.lineTotal, 0)
  const total = subtotal
  const paidAt = o.paidAt ?? '2026-11-29T05:00:00.000Z'
  const payload = {
    order: {
      id,
      number: o.number,
      deviceId: s.deviceId,
      shiftId: s.shiftId ?? null,
      employeeId: o.employeeId === undefined ? s.kasirId : o.employeeId,
      orderType: 'dine_in',
      table: '5',
      subtotal,
      serviceCharge: 0,
      tax: 0,
      rounding: 0,
      total,
      createdAt: o.createdAt ?? paidAt,
      paidAt,
    },
    items: o.items,
    payments: [
      o.method && o.method !== 'cash'
        ? { id: uuid(), method: o.method, amount: total, received: null, change: null, reference: 'REF1' }
        : { id: uuid(), method: 'cash', amount: total, received: total + 1000, change: 1000, reference: null },
    ],
  }
  return { id: uuid(), type: 'order.paid', entityId: id, createdAt: paidAt, payload }
}

const menuLine = (menu: any, qty: number, extra: Partial<any> = {}) => {
  const unitPrice = extra.unitPrice ?? menu.price
  const addons = extra.addons ?? []
  return {
    id: uuid(),
    menuItemId: menu.id,
    isCustom: false,
    name: menu.name,
    unitPrice,
    menuPrice: extra.priceChanged ? menu.price : null,
    priceChanged: !!extra.priceChanged,
    qty,
    note: null,
    addons,
    lineTotal: (unitPrice + addons.reduce((a: number, x: any) => a + x.price, 0)) * qty,
  }
}

describe('auth pemilik', () => {
  test('register, login, me, refresh berotasi', async () => {
    const reg = await h.call('POST', '/api/v1/auth/register', {
      body: { cafeName: 'Kopi Mat', ownerName: 'Mat', email: 'Mat@Example.com', password: 'rahasia123' },
    })
    expect(reg.status).toBe(201)
    expect(reg.json.data.tenant.name).toBe('Kopi Mat')

    const dup = await h.call('POST', '/api/v1/auth/register', {
      body: { cafeName: 'X', ownerName: 'X', email: 'mat@example.com', password: 'rahasia123' },
    })
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('EMAIL_TAKEN')

    const bad = await h.call('POST', '/api/v1/auth/login', { body: { email: 'mat@example.com', password: 'salah' } })
    expect(bad.status).toBe(401)

    const login = await h.call('POST', '/api/v1/auth/login', {
      body: { email: 'mat@example.com', password: 'rahasia123' },
    })
    expect(login.status).toBe(200)
    s.token = login.json.data.accessToken

    const me = await h.call('GET', '/api/v1/auth/me', { token: s.token })
    expect(me.json.data.owner.email).toBe('mat@example.com')

    const r1 = await h.call('POST', '/api/v1/auth/refresh', { body: { refreshToken: login.json.data.refreshToken } })
    expect(r1.status).toBe(200)
    const reuse = await h.call('POST', '/api/v1/auth/refresh', { body: { refreshToken: login.json.data.refreshToken } })
    expect(reuse.status).toBe(401)
    const out = await h.call('POST', '/api/v1/auth/logout', { body: { refreshToken: r1.json.data.refreshToken } })
    expect(out.json.data.ok).toBe(true)
  })

  test('tanpa token ditolak dengan envelope error', async () => {
    const r = await h.call('GET', '/api/v1/menu-items')
    expect(r.status).toBe(401)
    expect(r.json.error.code).toBe('UNAUTHORIZED')
  })
})

describe('master data', () => {
  test('kategori, menu dengan add-on, karyawan dengan PIN, pengaturan struk', async () => {
    const cat = await h.call('POST', '/api/v1/categories', { token: s.token, body: { name: 'Kopi', sort: 1 } })
    expect(cat.status).toBe(201)
    s.catId = cat.json.data.id

    const latte = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: s.catId, name: 'Kopi Susu Gula Aren', price: 22000, addons: [{ name: 'Extra shot', price: 5000 }] },
    })
    expect(latte.status).toBe(201)
    expect(latte.json.data.addons[0].id).toBeString()
    s.latte = latte.json.data

    const seasonal = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: s.catId, name: 'Pumpkin Latte', price: 30000 },
    })
    s.seasonal = seasonal.json.data

    const negative = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: s.catId, name: 'X', price: -1 },
    })
    expect(negative.status).toBe(400)
    expect(negative.json.error.code).toBe('VALIDATION_ERROR')

    const kasir = await h.call('POST', '/api/v1/employees', { token: s.token, body: { name: 'Rina', role: 'kasir', pin: '284613' } })
    expect(kasir.status).toBe(201)
    expect(kasir.json.data.pinHash).toBeUndefined()
    s.kasirId = kasir.json.data.id
    const spv = await h.call('POST', '/api/v1/employees', { token: s.token, body: { name: 'Dodi', role: 'supervisor', pin: '907153' } })
    s.spvId = spv.json.data.id

    const badPin = await h.call('POST', '/api/v1/employees', { token: s.token, body: { name: 'X', role: 'kasir', pin: '12' } })
    expect(badPin.status).toBe(400)

    const outlet = await h.call('GET', '/api/v1/settings/outlet', { token: s.token })
    expect(outlet.json.data).toMatchObject({ name: 'Kopi Mat', address: '', logoUrl: null })
    const rs = await h.call('GET', '/api/v1/settings/receipt', { token: s.token })
    expect(rs.json.data.name).toBeUndefined()
    const put = await h.call('PUT', '/api/v1/settings/receipt', {
      token: s.token,
      body: { ...rs.json.data, serviceOn: true, servicePct: 5, taxOn: true, taxType: 'PB1', taxPct: 10 },
    })
    expect(put.status).toBe(200)
    expect(put.json.data.servicePct).toBe(5)
  })

  test('profil outlet: simpan, nama kafe ikut berganti', async () => {
    const cur = (await h.call('GET', '/api/v1/settings/outlet', { token: s.token })).json.data
    const put = await h.call('PUT', '/api/v1/settings/outlet', {
      token: s.token,
      body: { ...cur, name: ' Kopi Mat ', address: 'Jl. Contoh No. 12', phone: '0812', social: 'IG @kopimat', email: 'HALO@KOPI.ID' },
    })
    expect(put.status).toBe(200)
    expect(put.json.data).toMatchObject({ name: 'Kopi Mat', email: 'halo@kopi.id', social: 'IG @kopimat' })
    const empty = await h.call('PUT', '/api/v1/settings/outlet', { token: s.token, body: { ...put.json.data, name: '   ' } })
    expect(empty.status).toBe(422)
  })

  test('unggah logo outlet', async () => {
    const form = new FormData()
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    form.append('file', new File([png], 'logo.png', { type: 'image/png' }))
    const up = await h.call('POST', '/api/v1/settings/outlet/logo', { token: s.token, form })
    expect(up.status).toBe(200)
    expect(up.json.data.logoUrl).toContain('/uploads/logos/')
    const rs = await h.call('GET', '/api/v1/settings/outlet', { token: s.token })
    expect(rs.json.data.logoUrl).toBe(up.json.data.logoUrl)
  })
})

describe('perangkat dan sinkronisasi', () => {
  test('daftar perangkat dan pull awal', async () => {
    const dev = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir depan', code: 'KSR1' } })
    expect(dev.status).toBe(201)
    s.deviceId = dev.json.data.device.id
    s.deviceToken = dev.json.data.deviceToken

    const dupCode = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'x', code: 'KSR1' } })
    expect(dupCode.status).toBe(409)
    // satu perangkat kasir per outlet
    const second = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir 2', code: 'KSR2' } })
    expect(second.status).toBe(409)
    expect(second.json.error.code).toBe('DEVICE_LIMIT_REACHED')

    const ownerTokenOnDevice = await h.call('GET', '/api/v1/sync/pull', { token: s.token })
    expect(ownerTokenOnDevice.status).toBe(401)

    const pull = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(pull.status).toBe(200)
    const d = pull.json.data
    expect(d.device.code).toBe('KSR1')
    expect(d.menuItems).toHaveLength(2)
    expect(d.receiptSettings.taxType).toBe('PB1')
    expect(d.outletProfile.address).toBe('Jl. Contoh No. 12')
    expect(d.addons).toEqual([])
    expect(d.discounts).toEqual([])
    const rina = d.employees.find((e: any) => e.id === s.kasirId)
    // PIN bisa diverifikasi offline dengan rumus yang sama (WebCrypto)
    expect(await derivePinHash('284613', rina.pinSalt)).toBe(rina.pinHash)
    s.cursor = d.cursor

    const again = await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`, {
      device: s.deviceToken,
    })
    expect(again.json.data.menuItems).toHaveLength(0)
  })

  test('shift dibuka', async () => {
    s.shiftId = uuid()
    const r = await h.call('POST', '/api/v1/sync/push', {
      device: s.deviceToken,
      body: {
        entries: [
          {
            id: uuid(),
            type: 'shift.opened',
            entityId: s.shiftId,
            createdAt: '2026-11-29T01:00:00Z',
            payload: { id: s.shiftId, employeeId: s.kasirId, deviceId: s.deviceId, openedAt: '2026-11-29T01:00:00Z', openingCash: 200000 },
          },
        ],
      },
    })
    expect(r.json.data.results[0].status).toBe('ok')
  })

  test('order paid: menu, item custom, add-on custom, harga diubah', async () => {
    const custom = {
      id: uuid(),
      menuItemId: null,
      isCustom: true,
      name: 'Teh tarik less sugar',
      unitPrice: 18000,
      menuPrice: null,
      priceChanged: false,
      qty: 1,
      note: 'tanpa es',
      addons: [{ addonId: null, name: 'Extra keju', price: 5000, isCustom: true }],
      lineTotal: 23000,
    }
    const e1 = paidOrder({
      number: 'KSR1-20261129-0001',
      items: [
        menuLine(s.latte, 2, { addons: [{ addonId: s.latte.addons[0].id, name: 'Extra shot', price: 5000, isCustom: false }] }),
        custom,
      ],
    })
    const e2 = paidOrder({
      number: 'KSR1-20261129-0002',
      items: [menuLine(s.latte, 1, { unitPrice: 20000, priceChanged: true })],
      method: 'qris',
      paidAt: '2026-11-29T12:30:00.000Z', // 19.30 WIB
    })
    const r = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [e1, e2] } })
    expect(r.status).toBe(200)
    expect(r.json.data.results.map((x: any) => x.status)).toEqual(['ok', 'ok'])
    s.order1 = e1
    s.order2 = e2

    // kirim ulang: idempoten
    const again = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [e1] } })
    expect(again.json.data.results[0].status).toBe('duplicate')
    // ID entri baru tetapi order yang sama: tetap duplicate
    const sameOrder = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [{ ...e1, id: uuid() }] } })
    expect(sameOrder.json.data.results[0].status).toBe('duplicate')
  })

  test('data tidak valid ditolak per entri tanpa menahan entri lain', async () => {
    const bad = paidOrder({ number: 'KSR1-20261129-0003', items: [menuLine(s.latte, 1)] })
    bad.payload.order.total = 1
    const broken = { id: uuid(), type: 'order.paid', entityId: uuid(), createdAt: '2026-11-29T05:00:00Z', payload: { foo: 1 } }
    const good = paidOrder({ number: 'KSR1-20261129-0004', items: [menuLine(s.latte, 1)], method: 'edc' })
    const r = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [bad, broken, good] } })
    expect(r.json.data.results.map((x: any) => x.status)).toEqual(['rejected', 'rejected', 'ok'])
    expect(r.json.data.results[0].reason).toContain('order.total')
    s.order4 = good
  })

  test('menu dihapus saat kasir offline: diterima dan ditandai', async () => {
    await h.call('DELETE', `/api/v1/menu-items/${s.seasonal.id}`, { token: s.token })
    const e = paidOrder({ number: 'KSR1-20261129-0005', items: [menuLine(s.seasonal, 1)] })
    const r = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [e] } })
    expect(r.json.data.results[0]).toMatchObject({ status: 'conflict', flags: ['menu_item_missing'] })

    const pull = await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(s.cursor)}`, { device: s.deviceToken })
    const deleted = pull.json.data.menuItems.find((m: any) => m.id === s.seasonal.id)
    expect(deleted.deleted).toBe(true)
  })

  test('void dan refund', async () => {
    const voidEntry = (orderId: string, approvedBy: string) => {
      const id = uuid()
      return {
        id,
        type: 'order.voided',
        entityId: id,
        createdAt: '2026-11-29T06:00:00Z',
        payload: { id, orderId, amount: 0, reason: 'salah input', approvedBy, createdAt: '2026-11-29T06:00:00Z' },
      }
    }
    const v = await h.call('POST', '/api/v1/sync/push', {
      device: s.deviceToken,
      body: { entries: [voidEntry(s.order4.entityId, s.kasirId)] },
    })
    // kasir biasa menyetujui sendiri: tetap dicatat, tetapi ditandai
    expect(v.json.data.results[0]).toMatchObject({ status: 'conflict', flags: ['approver_not_supervisor'] })
    const v2 = await h.call('POST', '/api/v1/sync/push', {
      device: s.deviceToken,
      body: { entries: [voidEntry(s.order4.entityId, s.spvId)] },
    })
    expect(v2.json.data.results[0].status).toBe('duplicate')

    const over = await h.call('POST', `/api/v1/orders/${s.order2.entityId}/refund`, {
      token: s.token,
      body: { amount: 999999, reason: 'x' },
    })
    expect(over.status).toBe(422)
    const refund = await h.call('POST', `/api/v1/orders/${s.order2.entityId}/refund`, {
      token: s.token,
      body: { amount: 5000, reason: 'kurang manis' },
    })
    expect(refund.status).toBe(200)
    expect(refund.json.data.order.status).toBe('refunded')
  })

  test('shift ditutup', async () => {
    const r = await h.call('POST', '/api/v1/sync/push', {
      device: s.deviceToken,
      body: {
        entries: [
          {
            id: uuid(),
            type: 'shift.closed',
            entityId: s.shiftId,
            createdAt: '2026-11-29T15:00:00Z',
            payload: { id: s.shiftId, closedAt: '2026-11-29T15:00:00Z', closingCash: 270000, expectedCash: 271000, difference: -1000 },
          },
        ],
      },
    })
    expect(r.json.data.results[0].status).toBe('ok')
  })
})

describe('dashboard dan transaksi', () => {
  test('ringkasan penjualan', async () => {
    const r = await h.call('GET', '/api/v1/dashboard/summary?from=2026-11-29&to=2026-11-29', { token: s.token })
    expect(r.status).toBe(200)
    const d = r.json.data
    // order1 = 2x(22000+5000) + 23000 = 77000; order2 = 20000 - refund 5000; order4 batal; order5 = 30000
    expect(d.omzet).toBe(77000 + 15000 + 30000)
    expect(d.trxCount).toBe(3)
    expect(d.avgTicket).toBe(Math.round(122000 / 3))
    expect(d.customAmount).toBe(23000)
    expect(d.review).toMatchObject({
      customCount: 1,
      priceChangedCount: 1,
      priceChangedDiff: -2000,
      voidCount: 1,
      voidAmount: 22000,
      refundCount: 1,
      refundAmount: 5000,
      flaggedCount: 1,
    })
    expect(d.topItems[0]).toMatchObject({ name: 'Kopi Susu Gula Aren', qty: 3 })
    expect(d.topItems.find((i: any) => i.isCustom)).toMatchObject({ name: 'Item custom', qty: 1 })
    const payments = Object.fromEntries(d.payments.map((p: any) => [p.method, p.amount]))
    expect(payments).toEqual({ cash: 107000, qris: 20000 })
    expect(d.daily).toEqual([{ date: '2026-11-29', omzet: 122000 }])
    // 2026-11-29 hari Minggu (dow 0); 19.30 WIB
    expect(d.heatmap).toContainEqual({ dow: 0, hour: 19, count: 1 })
    expect(d.deltaPct).toBeNull()
  })

  test('penjualan lewat tengah malam masuk hari bisnis sebelumnya', async () => {
    const e = paidOrder({ number: 'KSR1-20261130-0001', items: [menuLine(s.latte, 1)], paidAt: '2026-11-29T18:30:00.000Z' }) // 01.30 WIB 30 Nov
    await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [e] } })
    const r = await h.call('GET', '/api/v1/dashboard/summary?from=2026-11-29&to=2026-11-30', { token: s.token })
    expect(r.json.data.daily).toEqual([
      { date: '2026-11-29', omzet: 144000 },
      { date: '2026-11-30', omzet: 0 },
    ])
  })

  test('daftar dan detail transaksi', async () => {
    const list = await h.call('GET', '/api/v1/orders?from=2026-11-29&to=2026-11-29', { token: s.token })
    expect(list.json.data.total).toBe(5)
    expect(list.json.data.items[0].deviceCode).toBe('KSR1')
    const detail = await h.call('GET', `/api/v1/orders/${s.order1.entityId}`, { token: s.token })
    expect(detail.json.data.items).toHaveLength(2)
    expect(detail.json.data.order.employeeName).toBe('Rina')
    const custom = detail.json.data.items.find((i: any) => i.isCustom)
    expect(custom).toMatchObject({ menuItemId: null, categoryName: 'Custom', name: 'Teh tarik less sugar' })
  })

  test('pesanan ojol: kanal, harga ojol, metode ojol, omzet tanpa pajak', async () => {
    const upd = await h.call('PATCH', `/api/v1/menu-items/${s.latte.id}`, { token: s.token, body: { onlinePrice: 26000 } })
    expect(upd.json.data.onlinePrice).toBe(26000)

    const paidAt = '2026-11-27T05:00:00.000Z'
    const item = { ...menuLine(s.latte, 2, { unitPrice: 26000 }), menuPrice: 26000 }
    const e = paidOrder({ number: 'KSR1-20261127-0001', items: [item], paidAt, method: 'cash' })
    const o = e.payload.order as any
    o.orderType = 'online'
    o.channel = 'gofood'
    o.table = null
    o.tax = 5200 // PB1 10% dari 52000
    o.total = 57200
    e.payload.payments = [{ id: uuid(), method: 'ojol', amount: 57200, received: null, change: null, reference: 'GF-123' }] as any

    const noChannel = structuredClone(e)
    noChannel.id = uuid()
    ;(noChannel.payload.order as any).channel = null
    const ojolDineIn = paidOrder({ number: 'KSR1-20261127-0002', items: [menuLine(s.latte, 1)], paidAt })
    ojolDineIn.payload.payments[0] = { id: uuid(), method: 'ojol', amount: 22000, received: null, change: null, reference: null } as any

    const r = await h.call('POST', '/api/v1/sync/push', { device: s.deviceToken, body: { entries: [noChannel, ojolDineIn, e] } })
    expect(r.json.data.results.map((x: any) => x.status)).toEqual(['rejected', 'rejected', 'ok'])
    expect(r.json.data.results[0].reason).toContain('channel')
    expect(r.json.data.results[1].reason).toContain('ojol')

    const d = (await h.call('GET', '/api/v1/dashboard/summary?from=2026-11-27&to=2026-11-27', { token: s.token })).json.data
    expect(d.omzet).toBe(52000) // tanpa pajak
    expect(d.channels).toEqual([{ channel: 'gofood', amount: 52000, count: 1 }])
    expect(d.payments).toEqual([{ method: 'ojol', amount: 57200, count: 1 }])
  })

  test('rentang tidak valid', async () => {
    const r = await h.call('GET', '/api/v1/dashboard/summary?from=2026-11-30&to=2026-11-01', { token: s.token })
    expect(r.status).toBe(422)
  })
})

describe('isolasi tenant dan pencabutan perangkat', () => {
  test('tenant lain tidak melihat data', async () => {
    const reg = await h.call('POST', '/api/v1/auth/register', {
      body: { cafeName: 'Warung Lain', ownerName: 'B', email: 'b@example.com', password: 'rahasia123' },
    })
    const other = reg.json.data.accessToken
    expect((await h.call('GET', '/api/v1/menu-items', { token: other })).json.data).toHaveLength(0)
    expect((await h.call('GET', `/api/v1/orders/${s.order1.entityId}`, { token: other })).status).toBe(404)
    expect((await h.call('DELETE', `/api/v1/devices/${s.deviceId}`, { token: other })).status).toBe(404)
  })

  test('perangkat dicabut tidak bisa sinkron', async () => {
    const del = await h.call('DELETE', `/api/v1/devices/${s.deviceId}`, { token: s.token })
    expect(del.status).toBe(200)
    const pull = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(pull.status).toBe(401)
  })
})
