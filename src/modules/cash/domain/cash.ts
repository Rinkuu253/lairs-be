/** Kas masuk/keluar operasional selama shift. */
export type CashMovementType = 'in' | 'out'

export interface CashMovement {
  id: string
  tenantId: string
  shiftId: string
  deviceId: string
  employeeId: string | null
  type: CashMovementType
  amount: number
  note: string
  createdAt: Date
  removedAt: Date | null
}

export interface OpeningCashChange {
  id: string
  tenantId: string
  shiftId: string
  employeeId: string | null
  previousAmount: number
  newAmount: number
  reason: string | null
  changedAt: Date
}

export interface ShiftRef {
  id: string
  deviceId: string
  openingCash: number
  closedAt: Date | null
}

/** Kas yang seharusnya ada di laci: modal + penjualan tunai + kas masuk - kas keluar. Sama dengan Rekap Kas di frontend. */
export const expectedCash = (s: { openingCash: number; cashSales: number; cashIn: number; cashOut: number }) =>
  Math.max(0, s.openingCash + s.cashSales + s.cashIn - s.cashOut)
