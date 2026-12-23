import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { isPausedAt, nextPauses, normalizePhone, pointsFor } from '../src/modules/members/domain/member'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
const s: Record<string, any> = {}
let seq = 0

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kopi Member', ownerName: 'Mat', email: 'member@example.com', password: 'rahasia123' },
  })
  s.token = reg.json.data.accessToken
  const dev = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir depan', code: 'KSR1' } })
  s.device = dev.json.data.deviceToken
  s.deviceId = dev.json.data.device.id
})
afterAll(async () => {
  await h.close()
})

const push = (type: string, entityId: string, payload: unknown) =>
  h.call('POST', '/api/v1/sync/push', {
    device: s.device,
    body: { entries: [{ id: uuid(), type, entityId, createdAt: new Date().toISOString(), payload }] },
  })

/** Order custom sederhana: satu item, tunai, tanpa pajak. */
const order = (total: number, member?: { id: string; name: string; points: number }) => {
  const id = uuid()
  const at = new Date().toISOString()
  seq += 1
  return {
    id,
    payload: {
      order: {
        id, number: `KSR1-20261202-${String(seq).padStart(4, '0')}`, deviceId: s.deviceId, shiftId: null, employeeId: null,
        orderType: 'take_away', table: null, subtotal: total, serviceCharge: 0, tax: 0, rounding: 0, total,
        ...(member ? { memberId: member.id, memberName: member.name, pointsEarned: member.points } : {}),
        createdAt: at, paidAt: at,
      },
      items: [{ id: uuid(), menuItemId: null, isCustom: true, name: 'Kopi', unitPrice: total, menuPrice: null, priceChanged: false, qty: 1, note: null, addons: [], lineTotal: total }],
      payments: [{ id: uuid(), method: 'cash', amount: total, received: total, change: 0, reference: null }],
    },
  }
}

describe('aturan member', () => {
  test('normalisasi no HP dan rumus poin', () => {
    expect(normalizePhone('+62 812-3456-7890')).toBe('081234567890')
    expect(normalizePhone('812 3456 7890')).toBe('081234567890')
    expect(normalizePhone('0812')).toBeNull()
    expect(pointsFor(45500, 3, { pointsOn: true, earnMode: 'amount', pointsPerAmount: 10000, earnPoints: 1 })).toBe(4)
    expect(pointsFor(45500, 3, { pointsOn: false, earnMode: 'item', pointsPerAmount: 10000, earnPoints: 1 })).toBe(0)
    expect(pointsFor(45500, 3, { pointsOn: true, earnMode: 'item', pointsPerAmount: 10000, earnPoints: 1 })).toBe(3)
    expect(pointsFor(45500, 3, { pointsOn: true, earnMode: 'amount', pointsPerAmount: 10000, earnPoints: 5 })).toBe(20)
    expect(pointsFor(0, 3, { pointsOn: true, earnMode: 'item', pointsPerAmount: 10000, earnPoints: 1 })).toBe(0)
  })
})

describe('member dari dashboard', () => {
  test('pengaturan bawaan dan simpan', async () => {
    const def = await h.call('GET', '/api/v1/settings/member', { token: s.token })
    expect(def.json.data).toEqual({ pointsOn: true, earnMode: 'amount', pointsPerAmount: 100, earnPoints: 1, redeemOn: false, pointValue: 1 })
    const bad = await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 50 } })
    expect(bad.status).toBe(400)
    const put = await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 5000 } })
    expect(put.json.data.pointsPerAmount).toBe(5000)
    const item = await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 5000, earnMode: 'item' } })
    expect(item.json.data.earnMode).toBe('item')
    expect((await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 5000, earnPoints: 1001 } })).status).toBe(400)
    // Aplikasi versi lama tidak mengirim earnMode: pilihan tersimpan dipertahankan.
    const old = await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 5000 } })
    expect(old.json.data.earnMode).toBe('item')
    await h.call('PUT', '/api/v1/settings/member', { token: s.token, body: { pointsOn: true, pointsPerAmount: 5000, earnMode: 'amount' } })
  })

  test('buat, no HP unik, cari, ubah', async () => {
    const a = await h.call('POST', '/api/v1/members', { token: s.token, body: { name: ' Budi ', phone: '+62 812 1111 2222', birthDate: '1990-05-01' } })
    expect(a.status).toBe(201)
    expect(a.json.data).toMatchObject({ name: 'Budi', phone: '081211112222', points: 0, visitCount: 0, birthDate: '1990-05-01' })
    s.budi = a.json.data

    const dup = await h.call('POST', '/api/v1/members', { token: s.token, body: { name: 'Budi 2', phone: '081211112222' } })
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('MEMBER_PHONE_TAKEN')

    const badPhone = await h.call('POST', '/api/v1/members', { token: s.token, body: { name: 'X', phone: '12-34-56' } })
    expect(badPhone.status).toBe(422)

    await h.call('POST', '/api/v1/members', { token: s.token, body: { name: 'Sari', phone: '085700001111' } })
    const byPhone = await h.call('GET', '/api/v1/members?q=5700', { token: s.token })
    expect(byPhone.json.data.map((m: any) => m.name)).toEqual(['Sari'])
    const byName = await h.call('GET', '/api/v1/members?q=bud', { token: s.token })
    expect(byName.json.data.map((m: any) => m.name)).toEqual(['Budi'])

    const upd = await h.call('PATCH', `/api/v1/members/${s.budi.id}`, { token: s.token, body: { note: 'Suka less sugar', email: '' } })
    expect(upd.json.data).toMatchObject({ note: 'Suka less sugar', email: null })
  })
})

describe('member dari kasir', () => {
  test('member.created offline lalu order dengan member menambah poin', async () => {
    const id = uuid()
    const created = await push('member.created', id, { id, name: 'Rina', phone: '0813 5555 6666', createdAt: new Date().toISOString() })
    expect(created.json.data.results[0].status).toBe('ok')
    s.rinaId = id

    const o1 = order(45500, { id, name: 'Rina', points: 9 })
    expect((await push('order.paid', o1.id, o1.payload)).json.data.results[0].status).toBe('ok')
    const o2 = order(12000, { id, name: 'Rina', points: 2 })
    expect((await push('order.paid', o2.id, o2.payload)).json.data.results[0].status).toBe('ok')
    // transaksi tanpa member tetap jalan
    const o3 = order(10000)
    expect((await push('order.paid', o3.id, o3.payload)).json.data.results[0].status).toBe('ok')
    s.o2 = o2

    const d = (await h.call('GET', `/api/v1/members/${id}`, { token: s.token })).json.data
    expect(d.member).toMatchObject({ name: 'Rina', phone: '081355556666', points: 11, visitCount: 2, totalSpent: 57500 })
    expect(d.orders).toHaveLength(2)
    expect(d.orders[0]).toMatchObject({ total: 12000, pointsEarned: 2, itemCount: 1, voided: false })
  })

  test('batal order mengurangi statistik dan member ikut pull', async () => {
    const before = (await h.call('GET', '/api/v1/sync/pull', { device: s.device })).json.data
    expect(before.memberSettings.pointsPerAmount).toBe(5000)
    const void1 = await h.call('POST', `/api/v1/orders/${s.o2.id}/void`, { token: s.token, body: { reason: 'Salah input' } })
    expect(void1.status).toBe(200)
    const d = (await h.call('GET', `/api/v1/members/${s.rinaId}`, { token: s.token })).json.data
    expect(d.member).toMatchObject({ points: 9, visitCount: 1, totalSpent: 45500 })
    expect(d.orders[0].voided).toBe(true)

    const after = (await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(before.cursor)}`, { device: s.device })).json.data
    expect(after.members.find((m: any) => m.id === s.rinaId).points).toBe(9)
  })

  test('aturan order member dan konflik', async () => {
    const noName = order(10000, { id: s.rinaId, name: '', points: 0 })
    expect((await push('order.paid', noName.id, noName.payload)).json.data.results[0].status).toBe('rejected')
    // Aturan paling murah hati (Rp100 = 1000 poin) tetap diterima, di atasnya ditolak.
    const generous = order(1000, { id: s.rinaId, name: 'Rina', points: 10000 })
    expect((await push('order.paid', generous.id, generous.payload)).json.data.results[0].status).toBe('ok')
    const absurd = order(1000, { id: s.rinaId, name: 'Rina', points: 10001 })
    expect((await push('order.paid', absurd.id, absurd.payload)).json.data.results[0].status).toBe('rejected')
    const pointsNoMember = order(10000)
    ;(pointsNoMember.payload.order as any).pointsEarned = 2
    expect((await push('order.paid', pointsNoMember.id, pointsNoMember.payload)).json.data.results[0].status).toBe('rejected')

    const ghost = order(10000, { id: uuid(), name: 'Hantu', points: 2 })
    const r = (await push('order.paid', ghost.id, ghost.payload)).json.data.results[0]
    expect(r.status).toBe('conflict')
    expect(r.flags).toContain('unknown_member')

    const id = uuid()
    const dupPhone = await push('member.created', id, { id, name: 'Budi kembar', phone: '081211112222', createdAt: new Date().toISOString() })
    expect(dupPhone.json.data.results[0]).toMatchObject({ status: 'conflict', flags: ['member_phone_taken'] })
    const again = await push('member.created', id, { id, name: 'Budi kembar', phone: '081211112222', createdAt: new Date().toISOString() })
    expect(again.json.data.results[0].status).toBe('duplicate')
  })

  test('hapus member = soft delete, transaksi lama tetap bernama', async () => {
    const del = await h.call('DELETE', `/api/v1/members/${s.rinaId}`, { token: s.token })
    expect(del.status).toBe(200)
    const list = await h.call('GET', '/api/v1/members', { token: s.token })
    expect(list.json.data.some((m: any) => m.id === s.rinaId)).toBe(false)
    const orders = await h.call('GET', '/api/v1/orders?from=2020-01-01&to=2030-12-31&limit=100', { token: s.token })
    expect(orders.json.data.items.some((o: any) => o.memberName === 'Rina')).toBe(true)
  })

  test('diskon khusus member', async () => {
    const d = await h.call('POST', '/api/v1/discounts', { token: s.token, body: { name: 'Member 10%', kind: 'percent', value: 10, scope: 'order', membersOnly: true } })
    expect(d.json.data.membersOnly).toBe(true)
    const plain = await h.call('POST', '/api/v1/discounts', { token: s.token, body: { name: 'Promo', kind: 'amount', value: 1000, scope: 'order' } })
    expect(plain.json.data.membersOnly).toBe(false)
  })
})

describe('tukar poin dan poin dibekukan', () => {
  /** Order dengan harga `gross`, tukar `points` poin @Rp100, dibayar pada `paidAt`. */
  const redeem = (gross: number, m: { id: string; name: string; earned: number; points: number }, paidAt = new Date().toISOString()) => {
    const o = order(gross - m.points * 100, { id: m.id, name: m.name, points: m.earned })
    Object.assign(o.payload.order, { pointsRedeemed: m.points, pointsDiscount: m.points * 100, createdAt: paidAt, paidAt })
    Object.assign(o.payload.items[0]!, { unitPrice: gross, lineTotal: gross })
    return o
  }
  const send = async (o: { id: string; payload: unknown }) => (await push('order.paid', o.id, o.payload)).json.data.results[0]
  const points = async () => (await h.call('GET', `/api/v1/members/${s.budi.id}`, { token: s.token })).json.data.member.points
  const save = (body: object) => h.call('PUT', '/api/v1/settings/member', { token: s.token, body })

  test('riwayat jeda: hanya pergantian yang dicatat', () => {
    const at = (n: number) => new Date(Date.UTC(2026, 0, n))
    let p = nextPauses([], true, at(1))
    expect(p).toEqual([])
    p = nextPauses(p, false, at(2))
    p = nextPauses(p, false, at(3))
    p = nextPauses(p, true, at(4))
    p = nextPauses(p, true, at(5))
    expect(p).toEqual([{ from: at(2).toISOString(), to: at(4).toISOString() }])
    expect([1, 2, 3, 4].map((n) => isPausedAt(p, at(n)))).toEqual([false, true, true, false])
  })

  test('aplikasi versi lama tidak menghapus nilai tukar', async () => {
    expect((await save({ pointsOn: true, pointsPerAmount: 10000, redeemOn: true, pointValue: 100 })).json.data).toMatchObject({ redeemOn: true, pointValue: 100 })
    expect((await save({ pointsOn: true, pointsPerAmount: 10000 })).json.data).toMatchObject({ redeemOn: true, pointValue: 100 })
    expect((await save({ pointsOn: true, pointsPerAmount: 10000, pointValue: 0 })).status).toBe(400)
  })

  test('tukar mengurangi saldo dan subtotal; batal mengembalikan; dihitung sebagai diskon', async () => {
    const m = { id: s.budi.id, name: 'Budi' }
    expect((await send(order(500000, { ...m, points: 50 }))).status).toBe('ok')
    const o = redeem(20000, { ...m, earned: 1, points: 30 })
    expect(await send(o)).toMatchObject({ status: 'ok' })
    expect(await points()).toBe(21)
    const detail = (await h.call('GET', `/api/v1/orders/${o.id}`, { token: s.token })).json.data.order
    expect(detail).toMatchObject({ subtotal: 17000, discount: 0, pointsRedeemed: 30, pointsDiscount: 3000 })
    const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
    const from = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
    const dash = (await h.call('GET', `/api/v1/dashboard/summary?from=${from}&to=${day}`, { token: s.token })).json.data
    expect(dash.review.discountTotal).toBe(3000)
    await h.call('POST', `/api/v1/orders/${o.id}/void`, { token: s.token, body: { reason: 'Salah input' } })
    expect(await points()).toBe(50)
  })

  test('payload tukar poin yang tidak konsisten ditolak, saldo kurang ditandai', async () => {
    const m = { id: s.budi.id, name: 'Budi' }
    const noMember = redeem(20000, { ...m, earned: 0, points: 10 })
    Object.assign(noMember.payload.order, { memberId: null, memberName: null })
    expect((await send(noMember)).status).toBe('rejected')
    const half = redeem(20000, { ...m, earned: 0, points: 10 })
    Object.assign(half.payload.order, { pointsRedeemed: 0 })
    expect((await send(half)).status).toBe('rejected')
    const wrong = redeem(20000, { ...m, earned: 0, points: 10 })
    Object.assign(wrong.payload.order, { pointsDiscount: 500 })
    expect((await send(wrong)).status).toBe('rejected')
    const over = redeem(20000, { ...m, earned: 0, points: 60 })
    expect(await send(over)).toMatchObject({ status: 'conflict', flags: ['points_insufficient'] })
    expect(await points()).toBe(-10)
    await h.call('POST', `/api/v1/orders/${over.id}/void`, { token: s.token, body: { reason: 'Saldo kurang' } })
  })

  test('selama dimatikan poin tidak bertambah, juga bila baru dikirim setelah dinyalakan lagi', async () => {
    const m = { id: s.budi.id, name: 'Budi' }
    const before = new Date().toISOString()
    await Bun.sleep(5)
    await save({ pointsOn: false, pointsPerAmount: 10000 })
    await Bun.sleep(5)
    const during = new Date().toISOString()
    expect(await points()).toBe(50)
    expect(await send(redeem(20000, { ...m, earned: 0, points: 10 }, during))).toMatchObject({ status: 'conflict', flags: ['points_frozen'] })
    expect(await points()).toBe(40)
    await Bun.sleep(5)
    await save({ pointsOn: true, pointsPerAmount: 10000 })

    const late = order(30000, { ...m, points: 3 })
    Object.assign(late.payload.order, { createdAt: during, paidAt: during })
    expect((await send(late)).status).toBe('ok')
    expect(await points()).toBe(40)
    // Dibayar sebelum dimatikan, baru terkirim sekarang: tetap dapat poin.
    const early = order(30000, { ...m, points: 3 })
    Object.assign(early.payload.order, { createdAt: before, paidAt: before })
    await send(early)
    expect(await points()).toBe(43)
  })
})
