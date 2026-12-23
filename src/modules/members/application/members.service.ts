import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { conflict, notFound, unprocessable } from '../../../shared/domain/errors'
import {
  defaultMemberSettings,
  emptyStats,
  MIN_POINTS_PER_AMOUNT,
  isPausedAt,
  nextPauses,
  normalizePhone,
  toPublicMember,
  type Member,
  type MemberSettings,
} from '../domain/member'
import type { MemberRepository, MemberSettingsRepository } from './ports'

export interface MemberInput {
  name: string
  phone: string
  email?: string | null
  birthDate?: string | null
  note?: string | null
}

const clean = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null)

const phoneOrThrow = (raw: string) => {
  const p = normalizePhone(raw)
  if (!p) throw unprocessable('INVALID_PHONE', 'No HP tidak valid')
  return p
}

/** Member pelanggan. Hapus = soft delete; transaksi lama tetap menyimpan nama member. */
export class MembersService {
  constructor(
    private readonly repo: MemberRepository,
    private readonly settingsRepo: MemberSettingsRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(tenantId: string, q?: string) {
    const all = await this.repo.list(tenantId)
    const needle = q?.trim().toLowerCase()
    if (!needle) return all.map(toPublicMember)
    const digits = needle.replace(/\D/g, '')
    return all
      .filter((m) => m.name.toLowerCase().includes(needle) || (digits.length >= 3 && m.phone.includes(digits)))
      .map(toPublicMember)
  }

  async detail(tenantId: string, id: string) {
    const m = await this.repo.findById(tenantId, id)
    if (!m || m.deleted) throw notFound('Member')
    const orders = await this.repo.orders(tenantId, id, 50)
    return {
      member: toPublicMember(m),
      orders: orders.map((o) => ({ ...o, paidAt: o.paidAt.toISOString() })),
    }
  }

  private async assertPhoneFree(tenantId: string, phone: string, exceptId?: string) {
    const other = await this.repo.findByPhone(tenantId, phone, exceptId)
    if (other) throw conflict('MEMBER_PHONE_TAKEN', `No HP ${phone} sudah dipakai ${other.name}`)
  }

  async create(tenantId: string, input: MemberInput) {
    const phone = phoneOrThrow(input.phone)
    await this.assertPhoneFree(tenantId, phone)
    const now = this.clock.now()
    const m: Member = {
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      phone,
      email: clean(input.email) ?? null,
      birthDate: clean(input.birthDate) ?? null,
      note: clean(input.note) ?? null,
      joinedAt: now,
      deleted: false,
      updatedAt: now,
    }
    await this.repo.insert(m)
    return toPublicMember({ ...m, ...emptyStats() })
  }

  async update(tenantId: string, id: string, input: Partial<MemberInput>) {
    const cur = await this.repo.findById(tenantId, id)
    if (!cur || cur.deleted) throw notFound('Member')
    const phone = input.phone !== undefined ? phoneOrThrow(input.phone) : undefined
    if (phone && phone !== cur.phone) await this.assertPhoneFree(tenantId, phone, id)
    await this.repo.update(tenantId, id, {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(phone ? { phone } : {}),
      ...(input.email !== undefined ? { email: clean(input.email) } : {}),
      ...(input.birthDate !== undefined ? { birthDate: clean(input.birthDate) } : {}),
      ...(input.note !== undefined ? { note: clean(input.note) } : {}),
      updatedAt: this.clock.now(),
    })
    return toPublicMember((await this.repo.findById(tenantId, id))!)
  }

  async remove(tenantId: string, id: string) {
    const ok = await this.repo.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!ok) throw notFound('Member')
    return { ok: true as const }
  }

  /**
   * Member yang didaftarkan kasir (bisa saat offline). Id dari perangkat.
   * No HP bentrok dengan member lain tetap diterima tetapi ditandai agar pemilik merapikan.
   */
  async createFromDevice(tenantId: string, p: { id: string; name: string; phone: string; email?: string | null; birthDate?: string | null; note?: string | null; createdAt: string }) {
    if (await this.repo.exists(tenantId, p.id)) return { status: 'duplicate' as const }
    const phone = normalizePhone(p.phone)
    if (!phone) return { status: 'rejected' as const, reason: 'No HP tidak valid' }
    const taken = await this.repo.findByPhone(tenantId, phone)
    const joined = new Date(p.createdAt)
    await this.repo.insert({
      id: p.id,
      tenantId,
      name: p.name.trim(),
      phone,
      email: clean(p.email) ?? null,
      birthDate: clean(p.birthDate) ?? null,
      note: clean(p.note) ?? null,
      joinedAt: Number.isNaN(joined.getTime()) ? this.clock.now() : joined,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return taken ? { status: 'conflict' as const, flags: ['member_phone_taken'] } : { status: 'ok' as const }
  }

  async settings(tenantId: string): Promise<MemberSettings> {
    // Data lama belum punya earnMode/earnPoints/redeemOn/pointValue: lengkapi dengan bawaan.
    return { ...defaultMemberSettings(), ...(await this.settingsRepo.get(tenantId)) }
  }

  /** earnMode/earnPoints/redeemOn/pointValue opsional (aplikasi versi lama tidak mengirimnya): nilai tersimpan dipertahankan. */
  async saveSettings(tenantId: string, input: Pick<MemberSettings, 'pointsOn' | 'pointsPerAmount'> & Partial<MemberSettings>) {
    const s: MemberSettings = { ...(await this.settings(tenantId)), ...input }
    if (s.pointsPerAmount < MIN_POINTS_PER_AMOUNT) throw unprocessable('INVALID_MEMBER_SETTINGS', 'Nominal belanja minimal Rp100')
    if (s.pointValue < 1) throw unprocessable('INVALID_MEMBER_SETTINGS', 'Nilai 1 poin minimal Rp1')
    const now = this.clock.now()
    await this.settingsRepo.save(tenantId, s, nextPauses(await this.settingsRepo.pauses(tenantId), s.pointsOn, now), now)
    return s
  }

  /**
   * Poin dibekukan saat transaksi itu dibayar? Perangkat offline bisa belum tahu poin sudah dimatikan,
   * atau baru mengirim transaksinya setelah poin dinyalakan lagi.
   */
  async pointsPausedAt(tenantId: string, at: Date) {
    return isPausedAt(await this.settingsRepo.pauses(tenantId), at)
  }
}
