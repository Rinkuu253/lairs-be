import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let token = ''

beforeAll(async () => {
  h = await setupApp()
  const reg = await h.call('POST', '/api/v1/auth/register', {
    body: { cafeName: 'Kafe Baru', ownerName: 'Ani', email: 'ani@example.com', password: 'rahasia123' },
  })
  token = reg.json.data.accessToken
  expect(reg.json.data.tenant.onboardedAt).toBeNull()
})
afterAll(async () => {
  await h.close()
})

describe('onboarding pemilik', () => {
  test('akun baru: status kosong, selesai ditolak sebelum ada PIN pemilik', async () => {
    const st = await h.call('GET', '/api/v1/onboarding', { token })
    expect(st.status).toBe(200)
    expect(st.json.data.onboardedAt).toBeNull()
    expect(st.json.data.ownerEmployee).toBeNull()
    expect(st.json.data.progress).toEqual({ ownerPin: false, outletProfile: false, device: false, menu: false, employees: false })

    const early = await h.call('POST', '/api/v1/onboarding/complete', { token })
    expect(early.status).toBe(422)
    expect(early.json.error.code).toBe('OWNER_PIN_REQUIRED')
  })

  test('PIN pemilik idempoten, ikut sync pull, lalu selesai', async () => {
    const bad = await h.call('PUT', '/api/v1/onboarding/owner', { token, body: { name: 'Ani', pin: '1234' } })
    expect(bad.status).toBe(400)

    const a = await h.call('PUT', '/api/v1/onboarding/owner', { token, body: { name: 'Ani', pin: '246813' } })
    expect(a.status).toBe(200)
    expect(a.json.data.role).toBe('pemilik')
    const b = await h.call('PUT', '/api/v1/onboarding/owner', { token, body: { name: 'Ani S', pin: '135792' } })
    expect(b.json.data.id).toBe(a.json.data.id)
    expect(b.json.data.name).toBe('Ani S')

    const list = await h.call('GET', '/api/v1/employees', { token })
    expect(list.json.data.filter((e: { role: string }) => e.role === 'pemilik')).toHaveLength(1)

    const dev = await h.call('POST', '/api/v1/devices', { token, body: { name: 'Tablet', code: 'KSR1' } })
    const pull = await h.call('GET', '/api/v1/sync/pull', { device: dev.json.data.deviceToken })
    expect(pull.json.data.employees).toHaveLength(1)
    expect(pull.json.data.employees[0].pinHash).toBeString()

    const st = await h.call('GET', '/api/v1/onboarding', { token })
    expect(st.json.data.progress.ownerPin).toBe(true)
    expect(st.json.data.progress.device).toBe(true)
    expect(st.json.data.ownerEmployee.name).toBe('Ani S')

    const done = await h.call('POST', '/api/v1/onboarding/complete', { token })
    expect(done.status).toBe(200)
    const again = await h.call('POST', '/api/v1/onboarding/complete', { token })
    expect(again.json.data.onboardedAt).toBe(done.json.data.onboardedAt)

    const login = await h.call('POST', '/api/v1/auth/login', { body: { email: 'ani@example.com', password: 'rahasia123' } })
    expect(login.json.data.tenant.onboardedAt).toBe(done.json.data.onboardedAt)
    const me = await h.call('GET', '/api/v1/auth/me', { token })
    expect(me.json.data.tenant.onboardedAt).toBe(done.json.data.onboardedAt)
  })
})
