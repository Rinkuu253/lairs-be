import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { setupApp } from './helpers'

let h: Awaited<ReturnType<typeof setupApp>>
let admin: ReturnType<Awaited<ReturnType<typeof setupApp>>['withConfig']>
let adminToken = ''
let otherToken = ''

const tokenOf = (url: string) => url.split('/undangan/')[1]!

beforeAll(async () => {
  h = await setupApp()
  admin = h.withConfig({ platformAdminEmails: ['mat@laris.id'], appUrl: 'https://kasir.test', allowRegister: false })
  // Akun admin dibuat lewat app dengan pendaftaran terbuka (seperti akun pertama di produksi).
  const a = await h.call('POST', '/api/v1/auth/register', { body: { cafeName: 'Laris', ownerName: 'Mat', email: 'Mat@laris.id', password: 'rahasia123' } })
  const b = await h.call('POST', '/api/v1/auth/register', { body: { cafeName: 'Lain', ownerName: 'Lia', email: 'lia@example.com', password: 'rahasia123' } })
  adminToken = a.json.data.accessToken
  otherToken = b.json.data.accessToken
})
afterAll(async () => {
  await h.close()
})

describe('undangan akun kafe', () => {
  test('daftar publik tertutup, isPlatformAdmin hanya untuk email admin', async () => {
    const reg = await admin('POST', '/api/v1/auth/register', { body: { cafeName: 'X', ownerName: 'X', email: 'x@example.com', password: 'rahasia123' } })
    expect(reg.status).toBe(403)
    expect(reg.json.error.code).toBe('REGISTRATION_CLOSED')
    expect((await admin('GET', '/api/v1/auth/me', { token: adminToken })).json.data.owner.isPlatformAdmin).toBe(true)
    expect((await admin('GET', '/api/v1/auth/me', { token: otherToken })).json.data.owner.isPlatformAdmin).toBe(false)
    const login = await admin('POST', '/api/v1/auth/login', { body: { email: 'mat@laris.id', password: 'rahasia123' } })
    expect(login.json.data.owner.isPlatformAdmin).toBe(true)
  })

  test('bukan admin ditolak 403', async () => {
    const r = await admin('POST', '/api/v1/admin/invitations', { token: otherToken, body: { email: 'baru@example.com' } })
    expect(r.status).toBe(403)
    expect((await admin('GET', '/api/v1/admin/invitations', { token: otherToken })).status).toBe(403)
  })

  test('undang, lihat, terima sekali, lalu masuk', async () => {
    const dup = await admin('POST', '/api/v1/admin/invitations', { token: adminToken, body: { email: 'lia@example.com' } })
    expect(dup.status).toBe(409)
    expect(dup.json.error.code).toBe('EMAIL_TAKEN')

    const r = await admin('POST', '/api/v1/admin/invitations', { token: adminToken, body: { email: 'Budi@Example.com', cafeName: 'Kopi Budi' } })
    expect(r.status).toBe(201)
    expect(r.json.data.invitation.status).toBe('pending')
    expect(r.json.data.invitation.email).toBe('budi@example.com')
    expect(r.json.data.inviteUrl).toStartWith('https://kasir.test/undangan/')
    expect(r.json.data.emailSent).toBe(false)
    const token = tokenOf(r.json.data.inviteUrl)

    const p = await admin('GET', `/api/v1/invitations/${token}`)
    expect(p.json.data).toMatchObject({ email: 'budi@example.com', cafeName: 'Kopi Budi' })
    expect((await admin('GET', '/api/v1/invitations/tidak-dikenal-sama-sekali')).status).toBe(404)

    const acc = await admin('POST', `/api/v1/invitations/${token}/accept`, { body: { cafeName: 'Kopi Budi', ownerName: 'Budi', password: 'rahasia123' } })
    expect(acc.status).toBe(201)
    expect(acc.json.data.owner.email).toBe('budi@example.com')
    expect(acc.json.data.tenant.onboardedAt).toBeNull()

    const again = await admin('POST', `/api/v1/invitations/${token}/accept`, { body: { cafeName: 'Y', ownerName: 'Y', password: 'rahasia123' } })
    expect(again.status).toBe(409)
    expect(again.json.error.code).toBe('INVITATION_USED')

    const login = await admin('POST', '/api/v1/auth/login', { body: { email: 'budi@example.com', password: 'rahasia123' } })
    expect(login.status).toBe(200)

    const list = await admin('GET', '/api/v1/admin/invitations', { token: adminToken })
    expect(list.json.data.find((i: { email: string }) => i.email === 'budi@example.com').status).toBe('accepted')
  })

  test('undangan ulang mencabut yang lama; batal dan terbitkan ulang', async () => {
    const a = await admin('POST', '/api/v1/admin/invitations', { token: adminToken, body: { email: 'sari@example.com' } })
    const b = await admin('POST', '/api/v1/admin/invitations', { token: adminToken, body: { email: 'sari@example.com' } })
    const oldTok = tokenOf(a.json.data.inviteUrl)
    const old = await admin('GET', `/api/v1/invitations/${oldTok}`)
    expect(old.status).toBe(410)
    expect(old.json.error.code).toBe('INVITATION_REVOKED')

    const id = b.json.data.invitation.id
    const rv = await admin('DELETE', `/api/v1/admin/invitations/${id}`, { token: adminToken })
    expect(rv.json.data.status).toBe('revoked')
    expect((await admin('GET', `/api/v1/invitations/${tokenOf(b.json.data.inviteUrl)}`)).status).toBe(410)

    const rn = await admin('POST', `/api/v1/admin/invitations/${id}/renew`, { token: adminToken, body: {} })
    expect(rn.status).toBe(200)
    expect(rn.json.data.invitation.status).toBe('pending')
    expect((await admin('GET', `/api/v1/invitations/${tokenOf(rn.json.data.inviteUrl)}`)).status).toBe(200)
    // Tautan sebelum terbit ulang tetap mati.
    expect((await admin('GET', `/api/v1/invitations/${tokenOf(b.json.data.inviteUrl)}`)).status).toBe(404)
  })
})
