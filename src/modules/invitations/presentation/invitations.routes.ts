import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import { AuthSessionSchema } from '../../auth/presentation/auth.routes'
import type { InvitationsService } from '../application/invitations.service'

const Email = t.String({ format: 'email', maxLength: 254 })

const Invitation = t.Object({
  id: t.String(),
  email: t.String(),
  cafeName: t.Nullable(t.String({ description: 'Usulan nama kafe; penerima boleh mengubahnya.' })),
  status: t.Union([t.Literal('pending'), t.Literal('accepted'), t.Literal('revoked'), t.Literal('expired')], {
    description: 'pending = menunggu dipakai; accepted = akun sudah dibuat; revoked = dibatalkan admin; expired = lewat masa berlaku.',
  }),
  expiresAt: t.String(),
  acceptedAt: t.Nullable(t.String()),
  revokedAt: t.Nullable(t.String()),
  createdAt: t.String(),
})

const Issued = t.Object({
  invitation: Invitation,
  inviteUrl: t.String({ description: 'Tautan `<APP_URL>/undangan/<token>`. Hanya tampil sekali: token disimpan sebagai hash.' }),
  emailSent: t.Boolean({ description: 'true = email undangan terkirim lewat Resend.' }),
  emailError: t.Nullable(t.String({ description: 'Alasan email tidak terkirim (mis. RESEND_API_KEY belum diisi). Tautan tetap berlaku.' })),
})

const ADMIN_NOTE = 'Hanya admin platform: akun pemilik yang emailnya ada di env `PLATFORM_ADMIN_EMAILS` (`owner.isPlatformAdmin`). Selain itu `403 FORBIDDEN`.'

/** Admin platform mengundang akun kafe baru. */
export const invitationAdminRoutes = (auth: ReturnType<typeof authPlugin>, svc: InvitationsService) =>
  new Elysia({ prefix: '/admin/invitations', tags: ['Undangan'] })
    .use(auth)
    .get('/', async ({ owner }) => ok(await svc.list(owner.ownerId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Invitation)), ...Errors(401, 403) },
      detail: { summary: 'Daftar undangan', description: `Terbaru dulu, maksimal 500. ${ADMIN_NOTE}` },
    })
    .post('/', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.ownerId, body))
    }, {
      owner: true,
      body: t.Object({
        email: Email,
        cafeName: t.Optional(t.Nullable(t.String({ maxLength: 100 }))),
        sendEmail: t.Optional(t.Boolean({ description: 'Bawaan true. Dikirim hanya bila RESEND_API_KEY diisi.', default: true })),
      }),
      response: { 201: Envelope(Issued), ...Errors(400, 401, 403, 409) },
      detail: {
        summary: 'Undang email untuk membuat akun kafe',
        description: `Membuat undangan (berlaku env \`INVITATION_TTL_DAYS\`, bawaan 7 hari) dan mengembalikan tautannya. Undangan lama yang belum dipakai untuk email yang sama dicabut. Email yang sudah punya akun ditolak \`409 EMAIL_TAKEN\`. ${ADMIN_NOTE}`,
      },
    })
    .post('/:id/renew', async ({ owner, params, body }) => ok(await svc.renew(owner.ownerId, params.id, body ?? {})), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      body: t.Optional(t.Object({ sendEmail: t.Optional(t.Boolean()) })),
      response: { 200: Envelope(Issued), ...Errors(400, 401, 403, 404, 409) },
      detail: {
        summary: 'Terbitkan ulang tautan undangan',
        description: `Tautan lama tidak berlaku lagi, masa berlaku dihitung ulang, undangan yang dibatalkan/kedaluwarsa aktif kembali. Undangan yang sudah dipakai ditolak \`409 INVITATION_USED\`. ${ADMIN_NOTE}`,
      },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.revoke(owner.ownerId, params.id)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(Invitation), ...Errors(400, 401, 403, 404, 409) },
      detail: { summary: 'Batalkan undangan', description: `Tautan tidak bisa dipakai lagi. Idempoten. ${ADMIN_NOTE}` },
    })

/** Penerima undangan (tanpa login). */
export const invitationPublicRoutes = (svc: InvitationsService) =>
  new Elysia({ prefix: '/invitations', tags: ['Undangan'] })
    .get('/:token', async ({ params }) => ok(await svc.preview(params.token)), {
      params: t.Object({ token: t.String({ minLength: 10, maxLength: 200 }) }),
      response: {
        200: Envelope(t.Object({ email: t.String(), cafeName: t.Nullable(t.String()), expiresAt: t.String() })),
        ...Errors(404, 409),
        410: t.Object({ error: t.Object({ code: t.String(), message: t.String() }) }, { description: '`INVITATION_REVOKED` atau `INVITATION_EXPIRED`.' }),
      },
      detail: {
        summary: 'Lihat undangan',
        description: 'Untuk halaman `/undangan/<token>`. Tidak dikenal `404 INVITATION_INVALID`, sudah dipakai `409 INVITATION_USED`, dibatalkan `410 INVITATION_REVOKED`, kedaluwarsa `410 INVITATION_EXPIRED`.',
      },
    })
    .post('/:token/accept', async ({ params, body, set }) => {
      set.status = 201
      return ok(await svc.accept(params.token, body))
    }, {
      params: t.Object({ token: t.String({ minLength: 10, maxLength: 200 }) }),
      body: t.Object({
        cafeName: t.String({ minLength: 1, maxLength: 100 }),
        ownerName: t.String({ minLength: 1, maxLength: 100 }),
        password: t.String({ minLength: 8, maxLength: 200 }),
      }),
      response: {
        201: Envelope(AuthSessionSchema),
        ...Errors(400, 404, 409),
        410: t.Object({ error: t.Object({ code: t.String(), message: t.String() }) }, { description: '`INVITATION_REVOKED` atau `INVITATION_EXPIRED`.' }),
      },
      detail: {
        summary: 'Terima undangan dan buat akun kafe',
        description: 'Sama seperti daftar kafe (tenant, outlet, akun pemilik, data bawaan) dengan email dari undangan, tidak terpengaruh `ALLOW_REGISTER`. Undangan hanya bisa dipakai sekali. Langsung mengembalikan sesi login; `tenant.onboardedAt` null sehingga frontend membuka onboarding.',
      },
    })
