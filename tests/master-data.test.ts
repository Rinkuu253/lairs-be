import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
const s: Record<string, any> = {}

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kopi Meja', ownerName: 'Mat', email: 'meja@example.com', password: 'rahasia123' },
  })
  s.token = reg.json.data.accessToken
  const dev = await h.call('POST', '/api/v1/devices', { token: s.token, body: { name: 'Kasir depan', code: 'KSR1' } })
  s.device = dev.json.data.deviceToken
})
afterAll(async () => {
  await h.close()
})

describe('meja', () => {
  test('tambah, urut otomatis, ubah, nonaktif, hapus', async () => {
    const t1 = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: ' 1 ', area: 'Indoor' } })
    expect(t1.status).toBe(201)
    expect(t1.json.data).toMatchObject({ name: '1', area: 'Indoor', sort: 1, active: true, deleted: false })
    const t2 = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: 'Teras 1', area: '  ' } })
    expect(t2.json.data).toMatchObject({ sort: 2, area: null })
    s.t1 = t1.json.data
    s.t2 = t2.json.data

    const off = await h.call('PATCH', `/api/v1/tables/${s.t2.id}`, { token: s.token, body: { active: false, name: 'Teras A' } })
    expect(off.json.data).toMatchObject({ active: false, name: 'Teras A' })

    const list = await h.call('GET', '/api/v1/tables', { token: s.token })
    expect(list.json.data.map((t: any) => t.name)).toEqual(['1', 'Teras A'])

    const del = await h.call('DELETE', `/api/v1/tables/${s.t1.id}`, { token: s.token })
    expect(del.json.data.ok).toBe(true)
    expect((await h.call('GET', '/api/v1/tables', { token: s.token })).json.data).toHaveLength(1)
    expect((await h.call('PATCH', `/api/v1/tables/${s.t1.id}`, { token: s.token, body: { name: 'X' } })).status).toBe(404)
  })

  test('nama meja unik (tanpa beda huruf besar), boleh dipakai lagi setelah dihapus', async () => {
    const dup = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: 'teras a' } })
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('TABLE_NAME_TAKEN')
    const rename = await h.call('PATCH', `/api/v1/tables/${s.t2.id}`, { token: s.token, body: { name: 'TERAS A' } })
    expect(rename.status).toBe(200)
    const reuse = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: '1' } })
    expect(reuse.status).toBe(201)
  })

  test('validasi input', async () => {
    const empty = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: '' } })
    expect(empty.status).toBe(400)
    const long = await h.call('POST', '/api/v1/tables', { token: s.token, body: { name: 'x'.repeat(21) } })
    expect(long.status).toBe(400)
    expect((await h.call('GET', '/api/v1/tables')).status).toBe(401)
  })
})

describe('pengaturan pembayaran', () => {
  test('nilai bawaan semua aktif', async () => {
    const r = await h.call('GET', '/api/v1/settings/payment', { token: s.token })
    expect(r.status).toBe(200)
    expect(r.json.data).toEqual({
      qrisOn: true,
      qrisLabel: '',
      edcOn: true,
      edcBanks: [],
      ojolOn: true,
      channels: { gofood: true, grabfood: true, shopeefood: true },
      openBillOn: false,
    })
  })

  test('simpan: bank EDC dirapikan dan duplikat dibuang', async () => {
    const body = {
      qrisOn: true,
      qrisLabel: ' Kopi Meja ',
      edcOn: true,
      edcBanks: ['BCA', ' bca ', '', 'Mandiri'],
      ojolOn: true,
      channels: { gofood: true, grabfood: false, shopeefood: true },
    }
    const r = await h.call('PUT', '/api/v1/settings/payment', { token: s.token, body })
    expect(r.status).toBe(200)
    expect(r.json.data.edcBanks).toEqual(['BCA', 'Mandiri'])
    expect(r.json.data.qrisLabel).toBe('Kopi Meja')
    const again = await h.call('GET', '/api/v1/settings/payment', { token: s.token })
    expect(again.json.data.channels.grabfood).toBe(false)
  })

  test('validasi: field wajib dan batas jumlah bank', async () => {
    const miss = await h.call('PUT', '/api/v1/settings/payment', { token: s.token, body: { qrisOn: true } })
    expect(miss.status).toBe(400)
    const many = await h.call('PUT', '/api/v1/settings/payment', {
      token: s.token,
      body: {
        qrisOn: true,
        qrisLabel: '',
        edcOn: true,
        edcBanks: Array.from({ length: 11 }, (_, i) => `Bank ${i}`),
        ojolOn: true,
        channels: { gofood: true, grabfood: true, shopeefood: true },
      },
    })
    expect(many.status).toBe(400)
  })
})

describe('kategori', () => {
  test('kategori yang masih punya menu tidak bisa dihapus', async () => {
    const cat = await h.call('POST', '/api/v1/categories', { token: s.token, body: { name: 'Kopi' } })
    const item = await h.call('POST', '/api/v1/menu-items', {
      token: s.token,
      body: { categoryId: cat.json.data.id, name: 'Americano', price: 20000 },
    })
    const blocked = await h.call('DELETE', `/api/v1/categories/${cat.json.data.id}`, { token: s.token })
    expect(blocked.status).toBe(409)
    expect(blocked.json.error.code).toBe('CATEGORY_IN_USE')
    await h.call('DELETE', `/api/v1/menu-items/${item.json.data.id}`, { token: s.token })
    const ok = await h.call('DELETE', `/api/v1/categories/${cat.json.data.id}`, { token: s.token })
    expect(ok.status).toBe(200)
  })
})

describe('sinkron ke kasir', () => {
  test('pull membawa meja (termasuk yang dihapus) dan pengaturan pembayaran', async () => {
    const pull = await h.call('GET', '/api/v1/sync/pull', { device: s.device })
    expect(pull.status).toBe(200)
    const d = pull.json.data
    expect(d.paymentSettings.channels.grabfood).toBe(false)
    expect(d.paymentSettings.edcBanks).toEqual(['BCA', 'Mandiri'])
    const deleted = d.tables.find((t: any) => t.id === s.t1.id)
    expect(deleted.deleted).toBe(true)
    expect(d.tables.filter((t: any) => !t.deleted).map((t: any) => t.name).sort()).toEqual(['1', 'TERAS A'])

    const later = await h.call('GET', `/api/v1/sync/pull?since=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`, {
      device: s.device,
    })
    expect(later.json.data.tables).toHaveLength(0)
    expect(later.json.data.paymentSettings.qrisOn).toBe(true)
  })

  test('tenant lain tidak melihat meja', async () => {
    const reg = await h.call('POST', '/api/v1/auth/register', {
      body: { cafeName: 'Lain', ownerName: 'B', email: 'lain@example.com', password: 'rahasia123' },
    })
    const other = reg.json.data.accessToken
    expect((await h.call('GET', '/api/v1/tables', { token: other })).json.data).toHaveLength(0)
    expect((await h.call('PATCH', `/api/v1/tables/${s.t2.id}`, { token: other, body: { name: 'Z' } })).status).toBe(404)
    expect((await h.call('POST', '/api/v1/tables', { token: other, body: { name: '1' } })).status).toBe(201)
  })
})
