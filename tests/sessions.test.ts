import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let token = ''
const dev: { id: string; token: string }[] = []
const emp: string[] = []

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kafe Sesi', ownerName: 'Ani', email: 'sesi@example.com', password: 'rahasia123' },
  })
  token = reg.json.data.accessToken
})
afterAll(async () => {
  await h.close()
})

describe('konfigurasi publik', () => {
  test('GET /config tanpa login', async () => {
    const r = await h.call('GET', '/api/v1/config')
    expect(r.status).toBe(200)
    expect(r.json.data).toEqual({ allowRegister: true, limits: { devices: 5, employees: 5, employeeSessionStaleMinutes: 720 } })
  })

  test('ALLOW_REGISTER=false: daftar ditolak 403, login tetap jalan', async () => {
    const closed = h.withConfig({ allowRegister: false })
    const cfg = await closed('GET', '/api/v1/config')
    expect(cfg.json.data.allowRegister).toBe(false)
    const r = await closed('POST', '/api/v1/auth/register', {
      body: { cafeName: 'X', ownerName: 'Y', email: 'tutup@example.com', password: 'rahasia123' },
    })
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('REGISTRATION_CLOSED')
    const login = await closed('POST', '/api/v1/auth/login', { body: { email: 'sesi@example.com', password: 'rahasia123' } })
    expect(login.status).toBe(200)
  })
})

describe('sesi akun: maksimal 5 perangkat', () => {
  test('perangkat 1-5 diterima, keenam ditolak dengan daftar perangkat', async () => {
    for (let i = 1; i <= 5; i++) {
      const r = await h.call('POST', '/api/v1/devices', { token, body: { name: `Tablet ${i}`, code: `KSR${i}` } })
      expect(r.status).toBe(201)
      dev.push({ id: r.json.data.device.id, token: r.json.data.deviceToken })
    }
    const sixth = await h.call('POST', '/api/v1/devices', { token, body: { name: 'Tablet 6', code: 'KSR6' } })
    expect(sixth.status).toBe(409)
    expect(sixth.json.error.code).toBe('DEVICE_LIMIT_REACHED')
    expect(sixth.json.error.details.limit).toBe(5)
    expect(sixth.json.error.details.devices).toHaveLength(5)
  })
})

describe('cabut beberapa perangkat yang didaftarkan berdekatan', () => {
  test('dua perangkat dicabut berturut-turut tidak bentrok kode (UUIDv7 berawalan sama)', async () => {
    const a = await h.call('POST', '/api/v1/devices', { token, body: { name: 'X', code: 'TMPA' } })
    expect(a.status).toBe(409) // akun sudah penuh 5 perangkat
    const r1 = await h.call('DELETE', `/api/v1/devices/${dev[3]!.id}`, { token })
    const r2 = await h.call('DELETE', `/api/v1/devices/${dev[4]!.id}`, { token })
    expect([r1.status, r2.status]).toEqual([200, 200])
    // daftarkan lagi dua perangkat pengganti supaya tes berikutnya tetap punya 5 perangkat aktif
    for (const [i, code] of [[3, 'KSR4B'], [4, 'KSR5B']] as const) {
      const r = await h.call('POST', '/api/v1/devices', { token, body: { name: code, code } })
      expect(r.status).toBe(201)
      dev[i] = { id: r.json.data.device.id, token: r.json.data.deviceToken }
    }
  })
})

describe('user: maksimal 5 karyawan aktif', () => {
  test('keenam ditolak; nonaktif membebaskan slot; aktifkan lagi ditolak bila penuh', async () => {
    const pins = ['246813', '135792', '864209', '975318', '582913']
    for (let i = 0; i < 5; i++) {
      const r = await h.call('POST', '/api/v1/employees', { token, body: { name: `Staf ${i}`, role: i === 0 ? 'pemilik' : 'kasir', pin: pins[i] } })
      expect(r.status).toBe(201)
      emp.push(r.json.data.id)
    }
    const sixth = await h.call('POST', '/api/v1/employees', { token, body: { name: 'Staf 6', role: 'kasir', pin: '719364' } })
    expect(sixth.status).toBe(409)
    expect(sixth.json.error.code).toBe('EMPLOYEE_LIMIT_REACHED')

    const off = await h.call('PATCH', `/api/v1/employees/${emp[4]}`, { token, body: { active: false } })
    expect(off.status).toBe(200)
    const extra = await h.call('POST', '/api/v1/employees', { token, body: { name: 'Staf 6', role: 'kasir', pin: '719364' } })
    expect(extra.status).toBe(201)
    const back = await h.call('PATCH', `/api/v1/employees/${emp[4]}`, { token, body: { active: true } })
    expect(back.status).toBe(409)
    expect(back.json.error.code).toBe('EMPLOYEE_LIMIT_REACHED')
    // ganti nama karyawan aktif saat penuh tetap boleh
    const rename = await h.call('PATCH', `/api/v1/employees/${emp[1]}`, { token, body: { name: 'Staf Satu', active: true } })
    expect(rename.status).toBe(200)
  })
})

describe('sesi karyawan: tidak boleh bentrok', () => {
  let s1 = ''
  test('masuk di perangkat A, lalu di B ditolak 409 dengan detail perangkat A', async () => {
    const a = await h.call('POST', '/api/v1/employee-sessions', { device: dev[0]!.token, body: { employeeId: emp[1] } })
    expect(a.status).toBe(201)
    expect(a.json.data.active).toBe(true)
    expect(a.json.data.device.code).toBe('KSR1')
    s1 = a.json.data.id

    const b = await h.call('POST', '/api/v1/employee-sessions', { device: dev[1]!.token, body: { employeeId: emp[1] } })
    expect(b.status).toBe(409)
    expect(b.json.error.code).toBe('EMPLOYEE_SESSION_ACTIVE')
    expect(b.json.error.details.session.device.code).toBe('KSR1')
    expect(b.json.error.details.session.id).toBe(s1)
  })

  test('heartbeat hanya oleh perangkat pemilik sesi', async () => {
    const own = await h.call('POST', `/api/v1/employee-sessions/${s1}/heartbeat`, { device: dev[0]!.token })
    expect(own.status).toBe(200)
    expect(own.json.data.active).toBe(true)
    const other = await h.call('POST', `/api/v1/employee-sessions/${s1}/heartbeat`, { device: dev[1]!.token })
    expect(other.status).toBe(404)
  })

  test('force di B mengambil alih; heartbeat A melihat taken_over oleh B', async () => {
    const b = await h.call('POST', '/api/v1/employee-sessions', { device: dev[1]!.token, body: { employeeId: emp[1], force: true } })
    expect(b.status).toBe(201)
    const hb = await h.call('POST', `/api/v1/employee-sessions/${s1}/heartbeat`, { device: dev[0]!.token })
    expect(hb.json.data.active).toBe(false)
    expect(hb.json.data.endReason).toBe('taken_over')
    expect(hb.json.data.endedBy.code).toBe('KSR2')

    const list = await h.call('GET', '/api/v1/employee-sessions', { token })
    expect(list.json.data).toHaveLength(1)
    expect(list.json.data[0].device.code).toBe('KSR2')
  })

  test('karyawan lain masuk di perangkat yang sama mengakhiri sesi sebelumnya', async () => {
    const other = await h.call('POST', '/api/v1/employee-sessions', { device: dev[1]!.token, body: { employeeId: emp[2] } })
    expect(other.status).toBe(201)
    const list = await h.call('GET', '/api/v1/employee-sessions', { token })
    expect(list.json.data.map((x: { employeeId: string }) => x.employeeId)).toEqual([emp[2]])
  })

  test('end idempoten; pemilik bisa mengeluarkan; cabut perangkat mengakhiri sesinya', async () => {
    const a = await h.call('POST', '/api/v1/employee-sessions', { device: dev[2]!.token, body: { employeeId: emp[3] } })
    expect((await h.call('POST', `/api/v1/employee-sessions/${a.json.data.id}/end`, { device: dev[2]!.token })).status).toBe(200)
    expect((await h.call('POST', `/api/v1/employee-sessions/${a.json.data.id}/end`, { device: dev[2]!.token })).status).toBe(200)

    const b = await h.call('POST', '/api/v1/employee-sessions', { device: dev[2]!.token, body: { employeeId: emp[3] } })
    const del = await h.call('DELETE', `/api/v1/employee-sessions/${b.json.data.id}`, { token })
    expect(del.status).toBe(200)
    const hb = await h.call('POST', `/api/v1/employee-sessions/${b.json.data.id}/heartbeat`, { device: dev[2]!.token })
    expect(hb.json.data.endReason).toBe('ended_by_owner')

    const c = await h.call('POST', '/api/v1/employee-sessions', { device: dev[3]!.token, body: { employeeId: emp[3] } })
    expect(c.status).toBe(201)
    expect((await h.call('DELETE', `/api/v1/devices/${dev[3]!.id}`, { token })).status).toBe(200)
    // perangkat lain langsung bisa memakai karyawan itu tanpa 409
    const d = await h.call('POST', '/api/v1/employee-sessions', { device: dev[4]!.token, body: { employeeId: emp[3] } })
    expect(d.status).toBe(201)
    // slot perangkat kembali tersedia
    const again = await h.call('POST', '/api/v1/devices', { token, body: { name: 'Tablet baru', code: 'KSR9' } })
    expect(again.status).toBe(201)
  })

  test('karyawan dinonaktifkan: masuk ditolak 403, sesi berjalan berakhir di heartbeat', async () => {
    const list = await h.call('GET', '/api/v1/employee-sessions', { token })
    const running = list.json.data.find((x: { employeeId: string }) => x.employeeId === emp[2])
    await h.call('PATCH', `/api/v1/employees/${emp[2]}`, { token, body: { active: false } })
    const hb = await h.call('POST', `/api/v1/employee-sessions/${running.id}/heartbeat`, { device: dev[1]!.token })
    expect(hb.json.data.endReason).toBe('employee_disabled')
    const r = await h.call('POST', '/api/v1/employee-sessions', { device: dev[0]!.token, body: { employeeId: emp[2] } })
    expect(r.status).toBe(403)
    expect(r.json.error.code).toBe('EMPLOYEE_INACTIVE')
  })

  test('startedAt di masa depan dipotong ke waktu server', async () => {
    const future = new Date(Date.now() + 3_600_000).toISOString()
    const r = await h.call('POST', '/api/v1/employee-sessions', { device: dev[0]!.token, body: { employeeId: emp[0], startedAt: future } })
    expect(r.status).toBe(201)
    expect(new Date(r.json.data.startedAt).getTime()).toBeLessThanOrEqual(Date.now())
  })
})
