import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { SyncEntryRecord } from '../../sync/application/ports'
import type { CashMovement, OpeningCashChange, ShiftRef } from '../domain/cash'

export interface ShiftSummaryRow {
  id: string
  deviceId: string
  deviceCode: string
  employeeId: string
  employeeName: string | null
  openedAt: Date
  closedAt: Date | null
  openingCash: number
  closingCash: number | null
  expectedCash: number | null
  difference: number | null
  orderCount: number
  omzet: number
  cashSales: number
  cashIn: number
  cashOut: number
}

export interface CashRepository {
  findShift(tenantId: string, id: string): Promise<ShiftRef | null>
  findMovement(tenantId: string, id: string): Promise<CashMovement | null>
  openingChangeExists(tenantId: string, id: string): Promise<boolean>
  /** Simpan jejak perubahan dan perbarui shifts.opening_cash, satu transaksi. */
  changeOpeningCash(entry: SyncEntryRecord, c: OpeningCashChange): Promise<void>
  insertMovement(entry: SyncEntryRecord, m: CashMovement): Promise<void>
  removeMovement(entry: SyncEntryRecord, tenantId: string, id: string, removedAt: Date): Promise<void>
  listShifts(tenantId: string, q: { from: string; to: string }, ctx: BusinessDayContext): Promise<ShiftSummaryRow[]>
  shiftSummary(tenantId: string, id: string): Promise<ShiftSummaryRow | null>
  movements(tenantId: string, shiftId: string): Promise<CashMovement[]>
  openingChanges(tenantId: string, shiftId: string): Promise<OpeningCashChange[]>
  paymentsByMethod(tenantId: string, shiftId: string): Promise<{ method: string; amount: number; count: number }[]>
}
