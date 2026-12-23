import type { OrderType } from '../../../shared/domain/types'

/**
 * Open bill: pesanan yang dibuka dulu, bisa ditambah berkali-kali dari perangkat mana pun, dibayar di akhir.
 * Setiap baris punya status sendiri, jadi dua perangkat yang menambah item saat offline tidak saling
 * menimpa, dan item yang datang setelah bill dibayar tetap tampil sebagai sisa yang belum dibayar.
 */
export type BillStatus = 'open' | 'paid' | 'cancelled'
export type BillLineState = 'open' | 'paid' | 'removed' | 'cancelled'

export interface BillLine {
  id: string
  state: BillLineState
  /** OrderLine dari frontend, disimpan apa adanya. */
  line: { id: string; qty: number } & Record<string, unknown>
}

export interface BillMember {
  id: string
  name: string
  phone: string
}

export interface Bill {
  id: string
  tenantId: string
  outletId: string
  /** Perangkat dan karyawan yang membuka bill. */
  deviceId: string
  employeeId: string | null
  customerName: string
  orderType: OrderType
  tableName: string | null
  lines: BillLine[]
  orderDiscount: unknown
  member: BillMember | null
  status: BillStatus
  openedAt: Date
  closedAt: Date | null
  cancelReason: string | null
  cancelledBy: string | null
  updatedAt: Date
}

export interface BillChange {
  customerName: string
  orderType: OrderType
  tableName: string | null
  orderDiscount: unknown
  member: BillMember | null
  /** Hanya baris yang baru atau berubah. */
  lines: BillLine['line'][]
  removedLineIds: string[]
}

const openLines = (lines: BillLine[]) => lines.filter((l) => l.state === 'open')
const hasPaid = (lines: BillLine[]) => lines.some((l) => l.state === 'paid')

/** Bill terbuka selama masih ada baris yang belum dibayar, dihapus, atau dibatalkan. */
const settle = (b: Bill, lines: BillLine[], at: Date): Bill => {
  const open = openLines(lines).length > 0
  return {
    ...b,
    lines,
    // Diskon transaksi sudah dipakai di pembayaran pertama, jangan dipotong lagi dari sisanya.
    orderDiscount: hasPaid(lines) ? null : b.orderDiscount,
    status: open ? 'open' : hasPaid(lines) ? 'paid' : 'cancelled',
    closedAt: open ? null : (b.closedAt ?? at),
  }
}

/** Baris yang sudah dibayar, dihapus, atau dibatalkan tidak hidup lagi oleh perubahan yang terlambat datang. */
export const applyChange = (b: Bill, c: BillChange, at: Date): Bill => {
  const incoming = new Map(c.lines.map((l) => [l.id, l]))
  const removed = new Set(c.removedLineIds)
  const lines = b.lines.map((l): BillLine => {
    if (l.state !== 'open') return l
    if (removed.has(l.id)) return { ...l, state: 'removed' }
    const next = incoming.get(l.id)
    return next ? { ...l, line: next } : l
  })
  const known = new Set(b.lines.map((l) => l.id))
  for (const line of incoming.values()) if (!known.has(line.id)) lines.push({ id: line.id, state: 'open', line })
  return settle(
    { ...b, customerName: c.customerName, orderType: c.orderType, tableName: c.tableName, orderDiscount: c.orderDiscount, member: c.member },
    lines,
    at,
  )
}

export const applyCancel = (b: Bill, lineIds: string[], info: { reason: string; employeeId: string | null; at: Date }): Bill => {
  const ids = new Set(lineIds)
  const lines = b.lines.map((l): BillLine => (l.state === 'open' && ids.has(l.id) ? { ...l, state: 'cancelled' } : l))
  return { ...settle(b, lines, info.at), cancelReason: info.reason, cancelledBy: info.employeeId }
}

/** Uang sudah diterima: baris yang dibayar selalu tercatat dibayar, walau sempat dibatalkan di perangkat lain. */
export const applyPayment = (b: Bill, lineIds: string[], at: Date): Bill => {
  const ids = new Set(lineIds)
  return settle(b, b.lines.map((l): BillLine => (ids.has(l.id) ? { ...l, state: 'paid' } : l)), at)
}

export const alreadyPaid = (b: Bill, lineIds: string[]) => {
  const ids = new Set(lineIds)
  return b.lines.some((l) => l.state === 'paid' && ids.has(l.id))
}

/** Bentuk publik: `lines` hanya yang belum dibayar. */
export const toPublicBill = (b: Bill) => {
  const lines = openLines(b.lines).map((l) => l.line)
  return {
    id: b.id,
    customerName: b.customerName,
    orderType: b.orderType,
    table: b.tableName,
    lines,
    orderDiscount: b.orderDiscount ?? null,
    member: b.member,
    employeeId: b.employeeId,
    deviceId: b.deviceId,
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
    status: b.status,
    openedAt: b.openedAt.toISOString(),
    closedAt: b.closedAt?.toISOString() ?? null,
    cancelReason: b.cancelReason,
    cancelledBy: b.cancelledBy,
    updatedAt: b.updatedAt.toISOString(),
  }
}
