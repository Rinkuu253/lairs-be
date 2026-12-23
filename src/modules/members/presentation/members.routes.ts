import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import { MAX_EARN_POINTS, MIN_POINTS_PER_AMOUNT } from '../domain/member'
import type { MembersService } from '../application/members.service'

export const Member = t.Object({
  id: t.String(),
  name: t.String(),
  phone: t.String(),
  email: t.Nullable(t.String()),
  birthDate: t.Nullable(t.String()),
  note: t.Nullable(t.String()),
  points: t.Integer(),
  visitCount: t.Integer(),
  totalSpent: t.Integer(),
  lastVisitAt: t.Nullable(t.String()),
  joinedAt: t.String(),
  deleted: t.Boolean(),
  updatedAt: t.String(),
})

export const MemberSettings = t.Object({
  pointsOn: t.Boolean(),
  earnMode: t.Union([t.Literal('amount'), t.Literal('item')], { description: 'amount = earnPoints poin tiap pointsPerAmount rupiah; item = 1 poin per item (jumlah qty)' }),
  pointsPerAmount: t.Integer({ minimum: MIN_POINTS_PER_AMOUNT, description: 'Kelipatan rupiah belanja (subtotal setelah diskon) yang mendapat earnPoints poin, dipakai saat earnMode amount' }),
  earnPoints: t.Integer({ minimum: 1, maximum: MAX_EARN_POINTS, description: 'Jumlah poin tiap kelipatan pointsPerAmount' }),
  redeemOn: t.Boolean({ description: 'Poin boleh ditukar jadi potongan di kasir (hanya berlaku saat pointsOn)' }),
  pointValue: t.Integer({ minimum: 1, maximum: 1_000_000, description: 'Rupiah potongan untuk 1 poin yang ditukar' }),
})

const MemberSettingsBody = t.Composite([
  t.Pick(MemberSettings, ['pointsOn', 'pointsPerAmount']),
  t.Partial(t.Pick(MemberSettings, ['earnMode', 'earnPoints', 'redeemOn', 'pointValue'])),
])

const MemberOrder = t.Object({
  id: t.String(),
  number: t.String(),
  paidAt: t.String(),
  total: t.Integer(),
  pointsEarned: t.Integer(),
  pointsRedeemed: t.Integer(),
  itemCount: t.Integer(),
  voided: t.Boolean(),
  refunded: t.Integer(),
})

const Body = {
  name: t.String({ minLength: 1, maxLength: 60 }),
  phone: t.String({ minLength: 6, maxLength: 20, description: 'Dinormalisasi ke 08xxxx; unik per tenant' }),
  email: t.Optional(t.Nullable(t.String({ maxLength: 120 }))),
  birthDate: t.Optional(t.Nullable(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD' }))),
  note: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
}
const Id = t.Object({ id: t.String({ format: 'uuid' }) })

export const membersRoutes = (auth: ReturnType<typeof authPlugin>, svc: MembersService) =>
  new Elysia({ tags: ['Member'] })
    .use(auth)
    .get('/settings/member', async ({ owner }) => ok(await svc.settings(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(MemberSettings), ...Errors(401) },
      detail: { summary: 'Pengaturan poin member', description: 'Poin = floor(subtotal / pointsPerAmount) * earnPoints bila `earnMode` amount, atau jumlah item (qty) bila `item`; subtotal setelah diskon dan tukar poin, sebelum service dan pajak. `pointsOn: false` = poin dibekukan: tidak bertambah dan tidak bisa ditukar, saldo tetap tersimpan.' },
    })
    .put('/settings/member', async ({ owner, body }) => ok(await svc.saveSettings(owner.tenantId, body)), {
      owner: true,
      body: MemberSettingsBody,
      response: { 200: Envelope(MemberSettings), ...Errors(400, 401) },
      detail: { summary: 'Simpan pengaturan poin member', description: '`earnMode`, `earnPoints`, `redeemOn`, dan `pointValue` opsional; bila tidak dikirim, nilai tersimpan dipertahankan. Waktu poin dimatikan/dinyalakan dicatat server, supaya transaksi yang dibayar selama poin mati tidak pernah menambah poin walau baru dikirim belakangan.' },
    })
    .get('/members', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query.q)), {
      owner: true,
      query: t.Object({ q: t.Optional(t.String({ description: 'Cari nama atau no HP' })) }),
      response: { 200: Envelope(t.Array(Member)), ...Errors(400, 401) },
      detail: { summary: 'Daftar member', description: 'Dengan statistik poin, kunjungan, dan total belanja yang dihitung dari order yang tidak dibatalkan.' },
    })
    .get('/members/:id', async ({ owner, params }) => ok(await svc.detail(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(t.Object({ member: Member, orders: t.Array(MemberOrder) })), ...Errors(401, 404) },
      detail: { summary: 'Detail member dan riwayat transaksi', description: '50 transaksi terakhir.' },
    })
    .post('/members', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object(Body),
      response: { 201: Envelope(Member), ...Errors(400, 401, 409) },
      detail: { summary: 'Tambah member', description: 'No HP dinormalisasi (angka saja, awalan 0) dan wajib unik per tenant.' },
    })
    .patch('/members/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
      owner: true,
      params: Id,
      body: t.Partial(t.Object(Body)),
      response: { 200: Envelope(Member), ...Errors(400, 401, 404, 409) },
      detail: { summary: 'Ubah member' },
    })
    .delete('/members/:id', async ({ owner, params }) => ok(await svc.remove(owner.tenantId, params.id)), {
      owner: true,
      params: Id,
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Hapus member', description: 'Soft delete. Order lama tetap menyimpan nama member.' },
    })
