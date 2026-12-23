import type { SyncEntryType, SyncResultStatus } from '../../../shared/domain/types'
import type { PaidOrder } from '../domain/order'

export interface SyncEntryRecord {
  id: string
  tenantId: string
  deviceId: string
  type: SyncEntryType
  entityId: string
  status: SyncResultStatus
  reason: string | null
}

export interface StoredOrderSummary {
  id: string
  total: number
  voided: boolean
  refunded: number
}

export interface OrderEventRecord {
  id: string
  tenantId: string
  orderId: string
  type: 'void' | 'refund'
  amount: number
  reason: string
  approvedBy: string | null
  source: 'device' | 'dashboard'
  flags: string[]
  createdAt: Date
}

export interface ShiftOpenRecord {
  id: string
  tenantId: string
  deviceId: string
  employeeId: string
  openedAt: Date
  openingCash: number
}

export interface ShiftCloseRecord {
  closedAt: Date
  closingCash: number
  expectedCash: number
  difference: number
}

/**
 * Semua penulisan di sini atomik: data + catatan sync_entries masuk dalam
 * satu transaksi, jadi entri yang sama tidak pernah diproses dua kali.
 */
export interface SyncRepository {
  findEntries(tenantId: string, ids: string[]): Promise<Map<string, SyncEntryRecord>>
  recordEntry(entry: SyncEntryRecord): Promise<void>
  orderExists(tenantId: string, orderId: string): Promise<boolean>
  orderNumberTaken(tenantId: string, number: string): Promise<boolean>
  otherOrderForSavedOrder(tenantId: string, savedOrderId: string, exceptOrderId: string): Promise<string | null>
  voidedSince(tenantId: string, since: Date | null): Promise<{ orderId: string; voidedAt: string; reason: string }[]>
  /** Urutan struk tertinggi per tanggal (YYYY-MM-DD di nomor struk) untuk satu kode perangkat. */
  lastReceiptSequences(tenantId: string, deviceCode: string, since: Date): Promise<{ date: string; seq: number }[]>
  /** Entri order.* dari perangkat ini yang ditolak dan datanya belum ada di server. */
  rejectedOrderEntries(tenantId: string, deviceId: string): Promise<{ id: string; reason: string | null }[]>
  insertPaidOrder(
    entry: SyncEntryRecord,
    data: PaidOrder,
    meta: { tenantId: string; outletId: string; flags: string[] },
  ): Promise<void>
  findOrderSummary(tenantId: string, orderId: string): Promise<StoredOrderSummary | null>
  insertOrderEvent(entry: SyncEntryRecord | null, ev: OrderEventRecord): Promise<void>
  shiftExists(tenantId: string, shiftId: string): Promise<boolean>
  insertShift(entry: SyncEntryRecord, s: ShiftOpenRecord): Promise<void>
  closeShift(entry: SyncEntryRecord, tenantId: string, shiftId: string, c: ShiftCloseRecord): Promise<boolean>
}

/** Hasil penerapan satu entri outbox oleh modul lain (absensi, kas, pesanan tersimpan). */
export interface EntryOutcome {
  status: 'ok' | 'duplicate' | 'rejected'
  reason?: string
}

/** Menulis data + catatan sync_entries dalam satu transaksi. */
export type EntryRecorder = (status: 'ok' | 'duplicate' | 'rejected', reason?: string) => SyncEntryRecord
