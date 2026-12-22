import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
const s: Record<string, any> = {}

const push = async (entries: { type: string; payload: any; entityId?: string }[]) => {
  const r = await h.call('POST', '/api/v1/sync/push', {
    device: s.deviceToken,
    body: {
      entries: entries.map((e) => ({
        id: uuid(),
        type: e.type,
        entityId: e.entityId ?? e.payload.id ?? e.payload.order?.id,
        createdAt: '2026-12-17T02:00:00Z',
        payload: e.payload,
      })),
    },
  })
  expect(r.status).toBe(200)
  return r.json.data.results as { status: string; reason?: string }[]
}

/** Order dine-in 1 item dengan PB1 10% + Service 5% di luar harga, dihitung paralel dari harga. */
const taxedOrder = (o: { number: string; price: number; service?: number; tax?: number; breakdown?: any[] }) => {
  const id = uuid()
  const service = o.service ?? Math.round(o.price * 0.05)
  const tax = o.tax ?? Math.round(o.price * 0.1)
  const total = o.price + service + tax
  return {
    order: {
      id,
      number: o.number,
      deviceId: s.deviceId,
      shiftId: s.shiftId,
      employeeId: s.kasirId,
      orderType: 'dine_in',
      table: '3',
      subtotal: o.price,
      serviceCharge: service,
      tax,
      taxIncluded: false,
      rounding: 0,
      total,
      createdAt: '2026-12-17T03:00:00Z',
      paidAt: '2026-12-17T03:00:00Z',
    },
    items: [
      {
        id: uuid(),
        menuItemId: s.menu.id,
        isCustom: false,
        name: s.menu.name,
        unitPrice: o.price,
        menuPrice: null,
        priceChanged: false,
        qty: 1,
        note: null,
        addons: [],
        lineTotal: o.price,
      },
    ],
    payments: [{ id: uuid(), method: 'cash', amount: total, received: total, change: 0, reference: null }],
    taxBreakdown: o.breakdown ?? [
      { taxId: s.pb1.id, name: 'PB1 (Pajak Restoran)', pct: 10, amount: tax, included: false, isService: false },
      { taxId: s.service.id, name: 'Service', pct: 5, amount: service, included: false, isService: true },
    ],
  }
}

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kopi Pajak', ownerName: 'Mat', email: 'pajak@example.com', password: 'rahasia123' },
  })
  s.token = reg.json.data.accessToken
  const cat = await h.call('POST', '/api/v1/categories', { token: s.token, body: { name: 'Kopi' } })
  const menu = await h.call('POST', '/api/v1/menu-items', {
    token: s.token,
    body: { categoryId: cat.json.data.id, name: 'Kopi Susu', price: 20000 },
  })
  s.menu = menu.json.data
  const kasir = await h.call('POST', '/api/v1/employees', { token: s.token, body: { name: 'Rina', role: 'kasir', pin: '246813' } })
  s.kasirId = kasir.json.data.id
  const dev = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir depan', code: 'KSR1' } })
  s.deviceId = dev.json.data.device.id
  s.deviceToken = dev.json.data.deviceToken
})
afterAll(async () => {
  await h.close()
})

describe('pajak per produk', () => {
  test('tenant baru punya PB1 10% + Service 5% untuk semua menu dan item custom, PPN nonaktif', async () => {
    const r = await h.call('GET', '/api/v1/tax-rules', { token: s.token })
    expect(r.status).toBe(200)
    const [pb1, service, ppn] = r.json.data
    expect(pb1).toMatchObject({ name: 'PB1 (Pajak Restoran)', pct: 10, nature: 'exclusive', isService: false, active: true, appliesToAllItems: true })
    expect(pb1.productIds).toEqual(['manual', s.menu.id])
    expect(service).toMatchObject({ name: 'Service', pct: 5, isService: true, active: true })
    expect(ppn).toMatchObject({ name: 'PPN', pct: 11, active: false, productIds: [] })
    s.pb1 = pb1
    s.service = service
    s.ppn = ppn
  })

  test('tambah, ubah dengan productIds frontend, dan hapus aturan', async () => {
    const c = await h.call('POST', '/api/v1/tax-rules', {
      token: s.token,
      body: { name: 'Biaya layanan malam', pct: 2.5, productIds: [s.menu.id] },
    })
    expect(c.status).toBe(201)
    expect(c.json.data).toMatchObject({ pct: 2.5, isService: true, appliesToCustom: false, menuItemIds: [s.menu.id], productIds: [s.menu.id] })

    const u = await h.call('PATCH', `/api/v1/tax-rules/${c.json.data.id}`, {
      token: s.token,
      body: { productIds: ['manual'], nature: 'inclusive' },
    })
    expect(u.status).toBe(200)
    expect(u.json.data).toMatchObject({ appliesToCustom: true, menuItemIds: [], productIds: ['manual'], nature: 'inclusive' })

    const bad = await h.call('POST', '/api/v1/tax-rules', { token: s.token, body: { name: 'X', pct: 1, menuItemIds: [uuid()] } })
    expect(bad.status).toBe(422)
    expect(bad.json.error.code).toBe('MENU_ITEM_NOT_FOUND')

    const tooHigh = await h.call('POST', '/api/v1/tax-rules', { token: s.token, body: { name: 'X', pct: 120 } })
    expect(tooHigh.status).toBe(400)

    const d = await h.call('DELETE', `/api/v1/tax-rules/${c.json.data.id}`, { token: s.token })
    expect(d.json.data.ok).toBe(true)
    const list = await h.call('GET', '/api/v1/tax-rules', { token: s.token })
    expect(list.json.data).toHaveLength(3)
  })

  test('/sync/pull membawa taxRules lengkap', async () => {
    const r = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(r.json.data.taxRules.map((x: any) => x.name)).toEqual(['PB1 (Pajak Restoran)', 'Service', 'PPN'])
    expect(r.json.data.savedOrders).toEqual([])
  })
})

describe('shift, modal awal, kas', () => {
  test('modal awal diubah dari Rekap Kas tercatat dengan nilai lama', async () => {
    s.shiftId = uuid()
    const res = await push([
      { type: 'shift.opened', payload: { id: s.shiftId, employeeId: s.kasirId, deviceId: s.deviceId, openedAt: '2026-12-17T01:00:00Z', openingCash: 0 } },
      { type: 'shift.opening_cash_changed', payload: { id: (s.chg = uuid()), shiftId: s.shiftId, employeeId: s.kasirId, openingCash: 150000, changedAt: '2026-12-17T01:05:00Z' } },
      { type: 'shift.opening_cash_changed', payload: { id: uuid(), shiftId: s.shiftId, openingCash: 200000, reason: 'Tambah receh', changedAt: '2026-12-17T01:10:00Z' } },
      { type: 'shift.opening_cash_changed', payload: { id: uuid(), shiftId: uuid(), openingCash: 1, changedAt: '2026-12-17T01:10:00Z' } },
    ])
    expect(res.map((r) => r.status)).toEqual(['ok', 'ok', 'ok', 'rejected'])
    const again = await push([{ type: 'shift.opening_cash_changed', payload: { id: s.chg, shiftId: s.shiftId, openingCash: 150000, changedAt: '2026-12-17T01:05:00Z' } }])
    expect(again[0]!.status).toBe('duplicate')
  })

  test('kas masuk/keluar dan hapus catatan', async () => {
    s.cashOut = uuid()
    const res = await push([
      { type: 'cash.recorded', payload: { id: uuid(), shiftId: s.shiftId, employeeId: s.kasirId, type: 'in', amount: 50000, note: 'Tambah kembalian', createdAt: '2026-12-17T02:00:00Z' } },
      { type: 'cash.recorded', payload: { id: s.cashOut, shiftId: s.shiftId, type: 'out', amount: 12000, note: 'Beli es batu', createdAt: '2026-12-17T02:10:00Z' } },
      { type: 'cash.recorded', payload: { id: uuid(), shiftId: s.shiftId, type: 'out', amount: 8000, note: 'Salah ketik', createdAt: '2026-12-17T02:11:00Z' } },
    ])
    expect(res.every((r) => r.status === 'ok')).toBe(true)
    const rm = await push([{ type: 'cash.removed', payload: { id: s.cashOut, removedAt: '2026-12-17T02:20:00Z' } }])
    expect(rm[0]!.status).toBe('ok')
    const rm2 = await push([{ type: 'cash.removed', payload: { id: s.cashOut, removedAt: '2026-12-17T02:20:00Z' } }])
    expect(rm2[0]!.status).toBe('duplicate')
  })

  test('order.paid dengan taxBreakdown disimpan; rincian yang tidak cocok ditolak', async () => {
    const good = taxedOrder({ number: 'KSR1-20261217-0001', price: 20000 })
    const mismatch = taxedOrder({ number: 'KSR1-20261217-0002', price: 20000 })
    mismatch.taxBreakdown[1]!.amount = 999
    const online = taxedOrder({ number: 'KSR1-20261217-0003', price: 20000 })
    Object.assign(online.order, { orderType: 'online', channel: 'gofood', table: null })
    const res = await push([
      { type: 'order.paid', payload: good },
      { type: 'order.paid', payload: mismatch },
      { type: 'order.paid', payload: online },
    ])
    expect(res[0]!.status).toBe('ok')
    expect(res[1]!.status).toBe('rejected')
    expect(res[1]!.reason).toContain('serviceCharge')
    expect(res[2]!.status).toBe('rejected')
    s.orderId = good.order.id

    const d = await h.call('GET', `/api/v1/orders/${s.orderId}`, { token: s.token })
    expect(d.json.data.taxBreakdown).toEqual([
      { taxId: s.pb1.id, name: 'PB1 (Pajak Restoran)', pct: 10, amount: 2000, included: false, isService: false },
      { taxId: s.service.id, name: 'Service', pct: 5, amount: 1000, included: false, isService: true },
    ])

    // id aturan lokal lama (bukan UUID) tetap diterima, taxId disimpan null
    const legacy = taxedOrder({ number: 'KSR1-20261217-0004', price: 10000 })
    legacy.taxBreakdown[0]!.taxId = 'tax-pb1'
    expect((await push([{ type: 'order.paid', payload: legacy }]))[0]!.status).toBe('ok')

    const rep = await h.call('GET', '/api/v1/reports/taxes?from=2026-12-17&to=2026-12-17', { token: s.token })
    expect(rep.status).toBe(200)
    expect(rep.json.data.totalTax).toBe(3000)
    expect(rep.json.data.totalService).toBe(1500)
  })

  test('rekap kas shift menghitung kas seharusnya di server', async () => {
    const list = await h.call('GET', '/api/v1/shifts?from=2026-12-17&to=2026-12-17', { token: s.token })
    expect(list.status).toBe(200)
    const [sh] = list.json.data
    // modal 200.000 + tunai 23.000 + 11.500 + kas masuk 50.000 - kas keluar 8.000
    expect(sh).toMatchObject({ openingCash: 200000, cashSales: 34500, cashIn: 50000, cashOut: 8000, orderCount: 2, serverExpectedCash: 276500 })

    const d = await h.call('GET', `/api/v1/shifts/${s.shiftId}`, { token: s.token })
    expect(d.json.data.openingCashChanges.map((c: any) => [c.previousAmount, c.newAmount])).toEqual([
      [0, 150000],
      [150000, 200000],
    ])
    expect(d.json.data.cashMovements).toHaveLength(3)
    expect(d.json.data.cashMovements.find((m: any) => m.id === s.cashOut).removedAt).not.toBeNull()
    expect(d.json.data.payments).toEqual([{ method: 'cash', amount: 34500, count: 2 }])

    const closed = await push([
      { type: 'shift.closed', payload: { id: s.shiftId, closedAt: '2026-12-17T10:00:00Z', closingCash: 276500, expectedCash: 276500, difference: 0 } },
    ])
    expect(closed[0]!.status).toBe('ok')
    const late = await push([{ type: 'shift.opening_cash_changed', payload: { id: uuid(), shiftId: s.shiftId, openingCash: 1, changedAt: '2026-12-17T11:00:00Z' } }])
    expect(late[0]!.status).toBe('rejected')
  })
})

describe('laporan semua perangkat', () => {
  const get = (path: string) => h.call('GET', `/api/v1${path}from=2026-12-17&to=2026-12-17`, { token: s.token })

  test('per produk, per karyawan, dan daftar order per karyawan', async () => {
    // Order lama tanpa rincian pajak, dari perangkat kedua, satu item menu dan satu item custom.
    const dev2 = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Tablet 2', code: 'KSR2' } })
    const o = taxedOrder({ number: 'KSR2-20261217-0001', price: 10000, service: 1500, tax: 3000 })
    const mixed = {
      ...o,
      order: { ...o.order, deviceId: dev2.json.data.device.id, shiftId: null, subtotal: 30000, total: 34500 },
      items: [...o.items, { ...o.items[0]!, id: uuid(), menuItemId: null, isCustom: true, name: 'Titipan', unitPrice: 20000, lineTotal: 20000 }],
      payments: [{ ...o.payments[0]!, method: 'qris', amount: 34500, received: null, change: null }],
      taxBreakdown: undefined,
    }
    const res = await h.call('POST', '/api/v1/sync/push', {
      device: dev2.json.data.deviceToken,
      body: { entries: [{ id: uuid(), type: 'order.paid', entityId: mixed.order.id, createdAt: '2026-12-17T03:00:00Z', payload: mixed }] },
    })
    expect(res.json.data.results[0].status).toBe('ok')

    const p = await get('/reports/products?')
    expect(p.status).toBe(200)
    expect(p.json.data.rows).toEqual([
      { menuItemId: s.menu.id, isManual: false, name: 'Kopi Susu', categoryId: s.menu.categoryId, categoryName: 'Kopi', sold: 3, gross: 40000, service: 2000, tax: 4000, sales: 46000 },
      { menuItemId: null, isManual: true, name: 'Transaksi Manual', categoryId: null, categoryName: null, sold: 1, gross: 20000, service: 1000, tax: 2000, sales: 23000 },
    ])

    const e = await get('/reports/employees?')
    expect(e.json.data.rows).toEqual([{ employeeId: s.kasirId, trxCount: 3, totalSales: 69000 }])

    const list = await get(`/orders?employeeId=${s.kasirId}&excludeVoided=true&`)
    expect(list.json.data.total).toBe(3)
    expect(list.json.data.items.map((x: any) => x.paymentMethod).sort()).toEqual(['cash', 'cash', 'qris'])

    const tax = await get('/reports/taxes?')
    expect(tax.json.data.totalTax).toBe(6000)
    expect(tax.json.data.rows.find((r: any) => r.name === 'Service (tanpa rincian)')).toMatchObject({ amount: 1500, orderCount: 1 })

    const d = await get('/dashboard/summary?')
    expect(d.json.data).toMatchObject({ itemsSold: 4, trxCount: 3, hourly: [{ hour: 10, count: 3 }] })

    // Order batal hilang dari semua laporan.
    await h.call('POST', `/api/v1/orders/${mixed.order.id}/void`, { token: s.token, body: { reason: 'salah input' } })
    expect((await get('/reports/employees?')).json.data.rows[0].trxCount).toBe(2)
    expect((await get('/reports/products?')).json.data.rows).toHaveLength(1)
    expect((await get('/orders?excludeVoided=true&')).json.data.total).toBe(2)
    expect((await get('/orders?')).json.data.total).toBe(3)
  })
})

describe('absensi', () => {
  test('absen masuk, pulang, dan laporan', async () => {
    const att = uuid()
    const res = await push([
      { type: 'attendance.clock_in', payload: { id: att, employeeId: s.kasirId, clockInAt: '2026-12-17T01:00:00Z' } },
      { type: 'attendance.clock_in', payload: { id: uuid(), employeeId: s.kasirId, clockInAt: '2026-12-17T01:30:00Z' } },
      { type: 'attendance.clock_in', payload: { id: uuid(), employeeId: uuid(), clockInAt: '2026-12-17T01:30:00Z' } },
      { type: 'attendance.clock_out', payload: { id: att, employeeId: s.kasirId, clockOutAt: '2026-12-17T09:48:00Z' } },
      { type: 'attendance.clock_out', payload: { id: att, employeeId: s.kasirId, clockOutAt: '2026-12-17T09:48:00Z' } },
    ])
    expect(res.map((r) => r.status)).toEqual(['ok', 'duplicate', 'rejected', 'ok', 'duplicate'])

    // 01.00 UTC = 08.00 WIB, hari bisnis 17 Desember
    const r = await h.call('GET', '/api/v1/attendances?from=2026-12-17&to=2026-12-17', { token: s.token })
    expect(r.json.data.items).toHaveLength(1)
    expect(r.json.data.items[0]).toMatchObject({ employeeName: 'Rina', businessDate: '2026-12-17', durationSec: 8 * 3600 + 48 * 60, deviceCode: 'KSR1' })
    expect(r.json.data.summary[0]).toMatchObject({ days: 1, sessions: 1, totalSec: 31680, open: 0 })
  })

  test('absen lintas perangkat dan lupa absen pulang', async () => {
    const forgot = uuid()
    const today = uuid()
    const elsewhere = uuid()
    const now = Date.now()
    const at = (ms: number) => new Date(now + ms).toISOString()
    const res = await push([
      // kemarin lupa pulang: tidak menghalangi absen hari ini
      { type: 'attendance.clock_in', payload: { id: forgot, employeeId: s.kasirId, clockInAt: at(-3 * 86_400_000) } },
      { type: 'attendance.clock_in', payload: { id: today, employeeId: s.kasirId, clockInAt: at(-2000) } },
      // perangkat lain belum tahu sudah absen: dianggap sama, pulangnya menutup sesi yang terbuka
      { type: 'attendance.clock_in', payload: { id: elsewhere, employeeId: s.kasirId, clockInAt: at(-1500) } },
    ])
    expect(res.map((r) => r.status)).toEqual(['ok', 'ok', 'duplicate'])
    const pull = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(pull.json.data.attendances.map((a: any) => a.id).sort()).toEqual([forgot, today].sort())

    const out = await push([{ type: 'attendance.clock_out', payload: { id: elsewhere, employeeId: s.kasirId, clockOutAt: at(0) } }])
    expect(out[0]!.status).toBe('ok')
    const after = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(after.json.data.attendances.find((a: any) => a.id === today).clockOutAt).not.toBeNull()
  })
})

describe('pesanan tersimpan', () => {
  test('simpan, tarik ke perangkat, lalu tutup saat dibuka lagi', async () => {
    const id = uuid()
    const saved = {
      id,
      customerName: 'Mbak baju merah',
      savedAt: '2026-12-17T04:00:00Z',
      orderType: 'dine_in',
      channel: null,
      table: '5',
      lines: [
        { id: uuid(), menuItemId: s.menu.id, isCustom: false, name: 'Kopi Susu', unitPrice: 20000, menuPrice: 20000, qty: 2, note: null, addons: [] },
      ],
      orderDiscount: null,
      member: null,
      employeeId: s.kasirId,
    }
    const res = await push([{ type: 'saved_order.saved', payload: saved }])
    expect(res[0]!.status).toBe('ok')

    const pull = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(pull.json.data.savedOrders).toHaveLength(1)
    expect(pull.json.data.savedOrders[0]).toMatchObject({ id, customerName: 'Mbak baju merah', itemCount: 2, status: 'open', table: '5', isMember: false })
    const cursor = pull.json.data.cursor

    const closed = await push([{ type: 'saved_order.closed', payload: { id, closedAt: '2026-12-17T04:30:00Z', reason: 'loaded' } }])
    expect(closed[0]!.status).toBe('ok')

    const pull2 = await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(cursor)}`, { device: s.deviceToken })
    expect(pull2.json.data.savedOrders.map((x: any) => x.status)).toEqual(['loaded'])
    const full = await h.call('GET', '/api/v1/sync/pull', { device: s.deviceToken })
    expect(full.json.data.savedOrders).toEqual([])

    const admin = await h.call('GET', '/api/v1/saved-orders?status=loaded', { token: s.token })
    expect(admin.json.data).toHaveLength(1)

    const wrongEntity = await h.call('POST', '/api/v1/sync/push', {
      device: s.deviceToken,
      body: { entries: [{ id: uuid(), type: 'saved_order.saved', entityId: uuid(), createdAt: '2026-12-17T04:00:00Z', payload: { ...saved, id: uuid() } }] },
    })
    expect(wrongEntity.json.data.results[0].status).toBe('rejected')
  })
})

describe('dokumentasi OpenAPI', () => {
  test('/docs/json memuat endpoint baru dengan ringkasan dan respons error', async () => {
    const r = await h.call('GET', '/docs/json')
    expect(r.status).toBe(200)
    const paths = r.json.paths
    for (const p of ['/api/v1/tax-rules/', '/api/v1/reports/taxes', '/api/v1/attendances/', '/api/v1/shifts/', '/api/v1/saved-orders/']) {
      const key = Object.keys(paths).find((k) => k.replace(/\/$/, '') === p.replace(/\/$/, ''))
      expect(key).toBeDefined()
      expect(paths[key!].get.summary).toBeString()
      expect(paths[key!].get.responses['401']).toBeDefined()
    }
  })
})
