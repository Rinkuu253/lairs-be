import type { BusinessDayContext } from '../../../shared/domain/business-day'

export interface DashboardRange {
  tenantId: string
  from: string
  to: string
  ctx: BusinessDayContext
}

export interface DashboardQueries {
  /** Omzet bersih (tanpa order batal, dikurangi refund), jumlah transaksi, diskon. */
  totals(r: DashboardRange): Promise<{ omzet: number; trxCount: number; discountTotal: number; flaggedCount: number }>
  daily(r: DashboardRange): Promise<{ date: string; omzet: number }[]>
  topItems(r: DashboardRange, limit: number): Promise<{ name: string; qty: number; omzet: number; isCustom: boolean }[]>
  hourly(r: DashboardRange): Promise<{ dow: number; hour: number; count: number }[]>
  payments(r: DashboardRange): Promise<{ method: string; amount: number; count: number }[]>
  orderTypes(r: DashboardRange): Promise<{ orderType: string; amount: number; count: number }[]>
  custom(r: DashboardRange): Promise<{
    customCount: number
    customAmount: number
    priceChangedCount: number
    priceChangedDiff: number
  }>
  events(r: DashboardRange): Promise<{ voidCount: number; voidAmount: number; refundCount: number; refundAmount: number }>
  staleDevices(tenantId: string, olderThan: Date): Promise<{ code: string; name: string; lastSyncAt: Date | null }[]>
}
