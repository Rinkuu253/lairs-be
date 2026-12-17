import type { OrderChannel, OrderType } from '../../../shared/domain/types'

/**
 * Pesanan tersimpan: keranjang yang ditahan sementara di kasir.
 * BUKAN open bill (keputusan Mat 2026-12-17): saat dibuka lagi tetap dibayar di depan.
 */
export type SavedOrderStatus = 'open' | 'loaded' | 'deleted'

export interface SavedOrderMember {
  id: string
  name: string
  phone: string
}

export interface SavedOrder {
  id: string
  tenantId: string
  outletId: string
  deviceId: string
  employeeId: string | null
  customerName: string
  memberId: string | null
  orderType: OrderType
  channel: OrderChannel | null
  tableName: string | null
  lines: unknown[]
  orderDiscount: unknown
  member: SavedOrderMember | null
  itemCount: number
  savedAt: Date
  status: SavedOrderStatus
  closedAt: Date | null
  updatedAt: Date
}

/** Bentuk publik, sama dengan SavedOrder di frontend (saved-orders-store) ditambah status. */
export const toPublicSavedOrder = (s: SavedOrder) => ({
  id: s.id,
  customerName: s.customerName,
  isMember: s.member !== null,
  savedAt: s.savedAt.toISOString(),
  lines: s.lines,
  orderType: s.orderType,
  channel: s.channel,
  table: s.tableName,
  orderDiscount: s.orderDiscount ?? null,
  member: s.member,
  employeeId: s.employeeId,
  deviceId: s.deviceId,
  itemCount: s.itemCount,
  status: s.status,
  closedAt: s.closedAt?.toISOString() ?? null,
  updatedAt: s.updatedAt.toISOString(),
})
