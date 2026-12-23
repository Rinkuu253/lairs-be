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

/** Batas pengaturan. Dipakai juga untuk cek kewajaran pointsEarned pada order.paid. */
export const MIN_POINTS_PER_AMOUNT = 100
export const MAX_EARN_POINTS = 1000

/** Cara mendapat poin: amount = per nominal belanja, item = 1 poin per item (dihitung per jumlah). */
export type EarnMode = 'amount' | 'item'

/**
 * Pengaturan member. Poin lihat pointsFor; subtotal = setelah diskon dan tukar poin, sebelum service dan pajak. Perangkat menghitung dan mengirim pointsEarned di order.paid.
 */
export interface MemberSettings {
  /** false = poin dibekukan: tidak bertambah dan tidak bisa ditukar, saldo tetap tersimpan. */
  pointsOn: boolean
  earnMode: EarnMode
  /** earnMode amount: tiap belanja `pointsPerAmount` rupiah mendapat `earnPoints` poin. */
  pointsPerAmount: number
  earnPoints: number
  /** Poin boleh ditukar jadi potongan di kasir (hanya berlaku saat pointsOn). */
  redeemOn: boolean
  /** Rupiah potongan untuk 1 poin yang ditukar. */
  pointValue: number
}

/** Bawaan (keputusan Mat 2026-12-23): belanja Rp100 = 1 poin, 1 poin = Rp1 saat ditukar (setara 1%). */
export const defaultMemberSettings = (): MemberSettings => ({ pointsOn: true, earnMode: 'amount', pointsPerAmount: 100, earnPoints: 1, redeemOn: false, pointValue: 1 })

/** Rentang waktu poin dimatikan. `to` null = masih mati. */
export interface PointsPause {
  from: string
  to: string | null
}

/** Catat pergantian nyala/mati. Simpan ulang tanpa pergantian tidak mengubah riwayat. */
export const nextPauses = (pauses: PointsPause[], pointsOn: boolean, at: Date): PointsPause[] => {
  const paused = pauses.some((p) => p.to === null)
  if (pointsOn) return paused ? pauses.map((p) => (p.to === null ? { ...p, to: at.toISOString() } : p)) : pauses
  return paused ? pauses : [...pauses, { from: at.toISOString(), to: null }]
}

/** Poin sedang dibekukan pada waktu `at`? */
export const isPausedAt = (pauses: PointsPause[], at: Date): boolean =>
  pauses.some((p) => Date.parse(p.from) <= at.getTime() && (p.to === null || at.getTime() < Date.parse(p.to)))

/** Poin yang didapat dari satu transaksi. Sama persis dengan laris-fe src/domain/entities/member.ts. */
export const pointsFor = (subtotal: number, itemCount: number, s: Pick<MemberSettings, 'pointsOn' | 'earnMode' | 'pointsPerAmount' | 'earnPoints'>): number => {
  if (!s.pointsOn || subtotal <= 0) return 0
  if (s.earnMode === 'item') return itemCount
  return s.pointsPerAmount > 0 ? Math.floor(subtotal / s.pointsPerAmount) * s.earnPoints : 0
}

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
