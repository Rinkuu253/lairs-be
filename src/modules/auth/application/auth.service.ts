import { AppError, conflict, unauthorized } from '../../../shared/domain/errors'
import type {
  AccessTokenService,
  Clock,
  IdGenerator,
  OpaqueTokenService,
  PasswordHasher,
} from '../../../shared/application/ports'
import { defaultOutletProfile } from '../../settings/domain/outlet-profile'
import { defaultReceiptSettings } from '../../settings/domain/receipt-settings'
import { defaultTaxRules } from '../../taxes/domain/tax-rule'
import { normalizeEmail, type Owner, type Tenant } from '../domain/entities'
import type { AuthRepository } from './ports'

/** onboardedAt null = akun baru, frontend menampilkan alur onboarding pemilik. */
export interface TenantView {
  id: string
  name: string
  onboardedAt: string | null
}

export const toTenantView = (t: Tenant): TenantView => ({
  id: t.id,
  name: t.name,
  onboardedAt: t.onboardedAt ? t.onboardedAt.toISOString() : null,
})

/** isPlatformAdmin: email ada di env PLATFORM_ADMIN_EMAILS (boleh mengundang akun kafe baru). */
export interface OwnerView {
  id: string
  name: string
  email: string
  isPlatformAdmin: boolean
}

export interface AuthSession {
  accessToken: string
  refreshToken: string
  tenant: TenantView
  owner: OwnerView
}

export interface NewAccountInput {
  cafeName: string
  ownerName: string
  email: string
  password: string
}

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly passwords: PasswordHasher,
    private readonly accessTokens: AccessTokenService,
    private readonly opaque: OpaqueTokenService,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly refreshTtlDays: number,
    private readonly options: { allowRegister: boolean; platformAdminEmails?: string[] } = { allowRegister: true },
  ) {}

  isPlatformAdmin(email: string) {
    return (this.options.platformAdminEmails ?? []).includes(normalizeEmail(email))
  }

  private ownerView(owner: Owner): OwnerView {
    return { id: owner.id, name: owner.name, email: owner.email, isPlatformAdmin: this.isPlatformAdmin(owner.email) }
  }

  /** Konfigurasi publik untuk halaman masuk (tanpa login). */
  publicConfig() {
    return { allowRegister: this.options.allowRegister }
  }

  async register(input: NewAccountInput) {
    if (!this.options.allowRegister) {
      throw new AppError('REGISTRATION_CLOSED', 'Pendaftaran akun kafe baru sedang ditutup', 403)
    }
    return this.createAccount(input)
  }

  /**
   * Buat tenant + akun pemilik + data bawaan, lalu terbitkan sesi. Dipakai `register` (bila dibuka)
   * dan penerimaan undangan (tidak terpengaruh ALLOW_REGISTER).
   */
  async createAccount(input: NewAccountInput) {
    const email = normalizeEmail(input.email)
    if (await this.repo.findOwnerByEmail(email)) {
      throw conflict('EMAIL_TAKEN', 'Email sudah terdaftar')
    }
    const tenant: Tenant = {
      id: this.ids.next(),
      name: input.cafeName.trim(),
      timezone: 'Asia/Jakarta',
      businessDayCutoffMinutes: 240,
      onboardedAt: null,
    }
    const owner: Owner = {
      id: this.ids.next(),
      tenantId: tenant.id,
      name: input.ownerName.trim(),
      email,
      passwordHash: await this.passwords.hash(input.password),
    }
    await this.repo.createTenantWithOwner({
      tenant,
      outlet: { id: this.ids.next(), name: tenant.name },
      owner,
      receiptSettings: defaultReceiptSettings(),
      outletProfile: defaultOutletProfile(tenant.name),
      taxRules: defaultTaxRules(tenant.id, () => this.ids.next(), this.clock.now()),
    })
    return this.issueSession(owner, tenant)
  }

  async login(input: { email: string; password: string }) {
    const owner = await this.repo.findOwnerByEmail(normalizeEmail(input.email))
    if (!owner || !(await this.passwords.verify(input.password, owner.passwordHash))) {
      throw new AppError('INVALID_CREDENTIALS', 'Email atau password salah', 401)
    }
    const tenant = await this.repo.findTenantById(owner.tenantId)
    if (!tenant) throw unauthorized()
    return this.issueSession(owner, tenant)
  }

  /** Rotasi: refresh token lama dicabut, pasangan token baru diterbitkan. */
  async refresh(refreshToken: string) {
    const rec = await this.repo.findRefreshToken(this.opaque.hash(refreshToken))
    const now = this.clock.now()
    if (!rec || rec.revokedAt || rec.expiresAt <= now) throw unauthorized('Refresh token tidak valid')
    await this.repo.revokeRefreshToken(rec.id, now)
    const owner = await this.repo.findOwnerById(rec.ownerId)
    const tenant = owner && (await this.repo.findTenantById(owner.tenantId))
    if (!owner || !tenant) throw unauthorized()
    const session = await this.issueSession(owner, tenant)
    return { accessToken: session.accessToken, refreshToken: session.refreshToken }
  }

  async logout(refreshToken: string) {
    const rec = await this.repo.findRefreshToken(this.opaque.hash(refreshToken))
    if (rec && !rec.revokedAt) await this.repo.revokeRefreshToken(rec.id, this.clock.now())
    return { ok: true as const }
  }

  async me(ownerId: string) {
    const owner = await this.repo.findOwnerById(ownerId)
    if (!owner) throw unauthorized()
    const tenant = await this.repo.findTenantById(owner.tenantId)
    if (!tenant) throw unauthorized()
    return { tenant: toTenantView(tenant), owner: this.ownerView(owner) }
  }

  private async issueSession(owner: Owner, tenant: Tenant): Promise<AuthSession> {
    const accessToken = await this.accessTokens.sign({ ownerId: owner.id, tenantId: owner.tenantId })
    const { token, hash } = this.opaque.generate()
    const expiresAt = new Date(this.clock.now().getTime() + this.refreshTtlDays * 86_400_000)
    await this.repo.saveRefreshToken({
      id: this.ids.next(),
      ownerId: owner.id,
      tokenHash: hash,
      expiresAt,
      revokedAt: null,
    })
    return {
      accessToken,
      refreshToken: token,
      tenant: toTenantView(tenant),
      owner: this.ownerView(owner),
    }
  }
}
