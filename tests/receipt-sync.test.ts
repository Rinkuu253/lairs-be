import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp, uuid } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let token = ''
let dev: { id: string; code: string; token: string }

const today = new Date().toISOString().slice(0, 10)
const num = (seq: number) => `KSR1-${today.replaceAll('-', '')}-${String(seq).padStart(4, '0')}`

const register = async () => {
  const r = await h.call('POST', '/api/v1/devices', { token, body: { name: 'Tablet', code: 'KSR1' } })
  dev = { id: r.json.data.device.id, code: 'KSR1', token: r.json.data.deviceToken }
}
const paid = (seq: number) => {
  const now = new Date().toISOString()
  const id = uuid()
  return {
    id: uuid(),
    type: 'order.paid',
    entityId: id,
    createdAt: now,
    payload: {
      order: {
        id, number: num(seq), deviceId: dev.id, shiftId: null, employeeId: null, orderType: 'take_away', table: null,
        subtotal: 23000, serviceCharge: 0, tax: 0, rounding: 0, total: 23000, createdAt: now, paidAt: now,
      },
      items: [{ id: uuid(), menuItemId: null, isCustom: true, name: 'Teh tarik', unitPrice: 23000, menuPrice: null, priceChanged: false, qty: 1, note: null, addons: [], lineTotal: 23000 }],
      payments: [{ id: uuid(), method: 'cash', amount: 23000, received: 50000, change: 27000, reference: null }],
    },
  }
}
const push = async (...entries: unknown[]) =>
  (await h.call('POST', '/api/v1/sync/push', { device: dev.token, body: { entries } })).json.data.results
const pull = async () => (await h.call('GET', '/api/v1/sync/pull', { device: dev.token })).json.data
const orderNumbers = async () =>
  (await h.db.execute<{ number: string }>('select number from orders order by number')).map((r) => r.number)

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kafe Struk', ownerName: 'Ani', email: 'struk@example.com', password: 'rahasia123' },
  })
  token = reg.json.data.accessToken
  await register()
})
afterAll(() => h.close())

describe('transaksi yang ditolak', () => {
  test('kirim ulang tetap dijawab rejected, bukan duplicate, sampai datanya benar', async () => {
    const e = paid(1)
    e.payload.order.total = 1
    expect((await push(e))[0].status).toBe('rejected')
    expect((await push(e))[0]).toMatchObject({ status: 'rejected', reason: expect.stringContaining('order.total') })
    expect((await pull()).rejectedEntries).toEqual([{ id: e.id, reason: expect.stringContaining('order.total') }])

    e.payload.order.total = 23000
    expect((await push(e))[0].status).toBe('ok')
    expect((await push(e))[0].status).toBe('duplicate')
    expect((await pull()).rejectedEntries).toEqual([])
  })

  test('ID baris yang sudah dipakai order lain: ditolak, bukan dianggap terkirim', async () => {
    const a = paid(2)
    const b = paid(3)
    b.payload.items[0]!.id = a.payload.items[0]!.id
    expect((await push(a, b)).map((r: { status: string }) => r.status)).toEqual(['ok', 'rejected'])
    b.payload.items[0]!.id = uuid()
    expect((await push(b))[0].status).toBe('ok')
  })

  test('entri yang sama dikirim bersamaan tersimpan sekali', async () => {
    const e = paid(4)
    const rs = (await Promise.all([push(e), push(e), push(e)])).map((r) => r[0].status).sort()
    expect(rs).toEqual(['duplicate', 'duplicate', 'ok'])
  })
})

describe('nomor struk', () => {
  test('perangkat didaftarkan ulang dengan kode sama menerima urutan terakhir', async () => {
    await h.call('DELETE', `/api/v1/devices/${dev.id}`, { token })
    await register()
    expect((await pull()).receiptSequences).toEqual([{ date: today, seq: 4 }])
  })

  test('nomor bentrok tetap diterima dengan nomor pengganti dan ditandai', async () => {
    const a = paid(1)
    const b = paid(1)
    const flags = ['receipt_number_conflict']
    expect(await push(a, b)).toEqual([
      { id: a.id, status: 'conflict', flags, number: `${num(1)}-2` },
      { id: b.id, status: 'conflict', flags, number: `${num(1)}-3` },
    ])
    expect((await pull()).receiptSequences).toEqual([{ date: today, seq: 4 }])
  })

  test('dua order berebut nomor yang sama secara bersamaan: dua-duanya tersimpan', async () => {
    const a = paid(9)
    const b = paid(9)
    const rs = (await Promise.all([push(a), push(b)])).map((r) => r[0].status).sort()
    expect(rs).toEqual(['conflict', 'ok'])
    expect((await orderNumbers()).filter((n) => n.startsWith(num(9)))).toEqual([num(9), `${num(9)}-2`])
  })
})
