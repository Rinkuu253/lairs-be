/**
 * Member pelanggan. Opsional: transaksi tetap bisa tanpa member.
 * Statistik dihitung dari orders yang tidak dibatalkan (lihat DrizzleMemberRepository).
 */
export interface Member {
  id: string
  tenantId: string
  name: string
  phone: string
  email: string | null
  birthDate: string | null
  note: string | null
  joinedAt: Date
  deleted: boolean
  updatedAt: Date
}

export interface MemberStats {
  points: number
  visitCount: number
  totalSpent: number
  lastVisitAt: Date | null
}

export type MemberWithStats = Member & MemberStats

export const emptyStats = (): MemberStats => ({ points: 0, visitCount: 0, totalSpent: 0, lastVisitAt: null })

/**
 * Pengaturan member. Poin = floor(subtotal / pointsPerAmount), subtotal = setelah diskon,
 * sebelum service dan pajak. Perangkat menghitung dan mengirim pointsEarned di order.paid.
 */
export interface MemberSettings {
  pointsOn: boolean
  /** Rupiah belanja untuk 1 poin. */
  pointsPerAmount: number
}

export const defaultMemberSettings = (): MemberSettings => ({ pointsOn: true, pointsPerAmount: 10_000 })

/** Poin yang didapat dari satu transaksi. Sama persis dengan laris-fe src/domain/entities/member.ts. */
export const pointsFor = (subtotal: number, s: MemberSettings): number =>
  s.pointsOn && s.pointsPerAmount > 0 && subtotal > 0 ? Math.floor(subtotal / s.pointsPerAmount) : 0

/**
 * No HP dinormalisasi: angka saja, +62/62 jadi 0, awalan 8 jadi 08.
 * Mengembalikan null bila panjangnya bukan 9-15 digit. Sama dengan frontend.
 */
export const normalizePhone = (raw: string): string | null => {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('62')) d = `0${d.slice(2)}`
  else if (d.startsWith('8')) d = `0${d}`
  return d.length >= 9 && d.length <= 15 ? d : null
}

export const toPublicMember = (m: MemberWithStats) => ({
  id: m.id,
  name: m.name,
  phone: m.phone,
  email: m.email,
  birthDate: m.birthDate,
  note: m.note,
  points: m.points,
  visitCount: m.visitCount,
  totalSpent: m.totalSpent,
  lastVisitAt: m.lastVisitAt?.toISOString() ?? null,
  joinedAt: m.joinedAt.toISOString(),
  deleted: m.deleted,
  updatedAt: m.updatedAt.toISOString(),
})
