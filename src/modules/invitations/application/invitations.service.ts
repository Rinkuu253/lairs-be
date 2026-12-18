import { AppError, conflict, forbidden, notFound } from '../../../shared/domain/errors'
import type { Clock, IdGenerator, Mailer, OpaqueTokenService } from '../../../shared/application/ports'
import type { AuthService } from '../../auth/application/auth.service'
import type { AuthRepository } from '../../auth/application/ports'
import { normalizeEmail } from '../../auth/domain/entities'
import { invitationStatus, type Invitation, type InvitationStatus } from '../domain/invitation'
import type { InvitationRepository } from './ports'

export interface InvitationView {
  id: string
  email: string
  cafeName: string | null
  status: InvitationStatus
  expiresAt: string
  acceptedAt: string | null
  revokedAt: string | null
  createdAt: string
}

/** Hasil membuat/memperbarui undangan: tautan hanya muncul sekali (token tidak disimpan polos). */
export interface IssuedInvitation {
  invitation: InvitationView
  inviteUrl: string
  emailSent: boolean
  emailError: string | null
}

export interface InvitationsOptions {
  appUrl: string
  ttlDays: number
}

/**
 * Pendaftaran lewat undangan. Hanya admin platform (env PLATFORM_ADMIN_EMAILS) yang mengundang.
 * Penerima membuat akun kafe dengan email yang diundang, walau ALLOW_REGISTER tertutup.
 */
export class InvitationsService {
  constructor(
    private readonly repo: InvitationRepository,
    private readonly authRepo: AuthRepository,
    private readonly auth: AuthService,
    private readonly opaque: OpaqueTokenService,
    private readonly mailer: Mailer,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly options: InvitationsOptions,
  ) {}

  private view(inv: Invitation): InvitationView {
    return {
      id: inv.id,
      email: inv.email,
      cafeName: inv.cafeName,
      status: invitationStatus(inv, this.clock.now()),
      expiresAt: inv.expiresAt.toISOString(),
      acceptedAt: inv.acceptedAt?.toISOString() ?? null,
      revokedAt: inv.revokedAt?.toISOString() ?? null,
      createdAt: inv.createdAt.toISOString(),
    }
  }

  private async assertAdmin(ownerId: string) {
    const owner = await this.authRepo.findOwnerById(ownerId)
    if (!owner || !this.auth.isPlatformAdmin(owner.email)) {
      throw forbidden('Hanya admin platform yang bisa mengelola undangan')
    }
    return owner
  }

  private expiry() {
    return new Date(this.clock.now().getTime() + this.options.ttlDays * 86_400_000)
  }

  private url(token: string) {
    return `${this.options.appUrl}/undangan/${token}`
  }

  async list(adminOwnerId: string) {
    await this.assertAdmin(adminOwnerId)
    return (await this.repo.list()).map((i) => this.view(i))
  }

  async create(adminOwnerId: string, input: { email: string; cafeName?: string | null; sendEmail?: boolean }): Promise<IssuedInvitation> {
    const admin = await this.assertAdmin(adminOwnerId)
    const email = normalizeEmail(input.email)
    if (await this.authRepo.findOwnerByEmail(email)) throw conflict('EMAIL_TAKEN', 'Email ini sudah punya akun')
    const now = this.clock.now()
    // Satu undangan aktif per email: yang lama dicabut supaya tautan lama tidak berlaku.
    await this.repo.revokePendingForEmail(email, now)
    const { token, hash } = this.opaque.generate()
    const inv: Invitation = {
      id: this.ids.next(),
      email,
      cafeName: input.cafeName?.trim() || null,
      tokenHash: hash,
      invitedByOwnerId: admin.id,
      expiresAt: this.expiry(),
      acceptedAt: null,
      acceptedTenantId: null,
      revokedAt: null,
      createdAt: now,
    }
    await this.repo.insert(inv)
    return this.issue(inv, token, input.sendEmail ?? true, admin.name)
  }

  /** Terbitkan tautan baru (tautan lama tidak berlaku) dan perpanjang masa berlaku. */
  async renew(adminOwnerId: string, id: string, input: { sendEmail?: boolean } = {}): Promise<IssuedInvitation> {
    const admin = await this.assertAdmin(adminOwnerId)
    const inv = await this.repo.findById(id)
    if (!inv) throw notFound('Undangan')
    if (inv.acceptedAt) throw conflict('INVITATION_USED', 'Undangan ini sudah dipakai')
    if (await this.authRepo.findOwnerByEmail(inv.email)) throw conflict('EMAIL_TAKEN', 'Email ini sudah punya akun')
    const { token, hash } = this.opaque.generate()
    const patch = { tokenHash: hash, expiresAt: this.expiry(), revokedAt: null }
    await this.repo.update(id, patch)
    return this.issue({ ...inv, ...patch }, token, input.sendEmail ?? true, admin.name)
  }

  async revoke(adminOwnerId: string, id: string) {
    await this.assertAdmin(adminOwnerId)
    const inv = await this.repo.findById(id)
    if (!inv) throw notFound('Undangan')
    if (inv.acceptedAt) throw conflict('INVITATION_USED', 'Undangan ini sudah dipakai')
    const revokedAt = inv.revokedAt ?? this.clock.now()
    if (!inv.revokedAt) await this.repo.update(id, { revokedAt })
    return this.view({ ...inv, revokedAt })
  }

  /** Tanpa login: data undangan untuk halaman /undangan/<token>. */
  async preview(token: string) {
    const inv = await this.usable(token)
    return { email: inv.email, cafeName: inv.cafeName, expiresAt: inv.expiresAt.toISOString() }
  }

  /** Tanpa login: buat akun kafe dengan email undangan, lalu kembalikan sesi login. */
  async accept(token: string, input: { cafeName: string; ownerName: string; password: string }) {
    const inv = await this.usable(token)
    if (!(await this.repo.claim(inv.id, this.clock.now()))) throw conflict('INVITATION_USED', 'Undangan ini sudah dipakai')
    try {
      const session = await this.auth.createAccount({ ...input, email: inv.email })
      await this.repo.setAcceptedTenant(inv.id, session.tenant.id)
      return session
    } catch (e) {
      await this.repo.releaseClaim(inv.id)
      throw e
    }
  }

  private async usable(token: string) {
    const inv = await this.repo.findByTokenHash(this.opaque.hash(token))
    if (!inv) throw new AppError('INVITATION_INVALID', 'Tautan undangan tidak dikenal', 404)
    switch (invitationStatus(inv, this.clock.now())) {
      case 'accepted':
        throw conflict('INVITATION_USED', 'Undangan ini sudah dipakai. Silakan masuk dengan email tersebut.')
      case 'revoked':
        throw new AppError('INVITATION_REVOKED', 'Undangan ini sudah dibatalkan', 410)
      case 'expired':
        throw new AppError('INVITATION_EXPIRED', 'Undangan ini sudah kedaluwarsa. Minta tautan baru.', 410)
    }
    return inv
  }

  private async issue(inv: Invitation, token: string, sendEmail: boolean, inviterName: string): Promise<IssuedInvitation> {
    const inviteUrl = this.url(token)
    let emailSent = false
    let emailError: string | null = null
    if (sendEmail && this.mailer.enabled) {
      try {
        await this.mailer.send(inviteEmail(inv.email, inviteUrl, inviterName, inv.expiresAt))
        emailSent = true
      } catch (e) {
        emailError = e instanceof Error ? e.message : String(e)
      }
    } else if (sendEmail) {
      emailError = 'Pengiriman email belum diatur. Bagikan tautan secara manual.'
    }
    return { invitation: this.view(inv), inviteUrl, emailSent, emailError }
  }
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const inviteEmail = (to: string, url: string, inviter: string, expiresAt: Date) => {
  const until = expiresAt.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
  return {
    to,
    subject: 'Undangan memakai Laris',
    text: `${inviter} mengundang Anda memakai Laris, aplikasi kasir untuk kafe dan restoran.\n\nBuat akun Anda lewat tautan ini (berlaku sampai ${until}):\n${url}\n\nAbaikan email ini bila Anda tidak merasa diundang.`,
    html: `<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:480px;margin:0 auto;color:#111827">
<h2 style="margin:0 0 12px">Undangan memakai Laris</h2>
<p>${escape(inviter)} mengundang Anda memakai Laris, aplikasi kasir untuk kafe dan restoran.</p>
<p><a href="${escape(url)}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600">Buat akun</a></p>
<p style="font-size:13px;color:#6b7280">Tautan berlaku sampai ${until}. Bila tombol tidak berfungsi, buka:<br>${escape(url)}</p>
<p style="font-size:13px;color:#6b7280">Abaikan email ini bila Anda tidak merasa diundang.</p>
</div>`,
  }
}
