import type { BusinessDayContext } from '../../../shared/domain/business-day'

export interface DashboardRange {
  tenantId: string
  from: string
  to: string
  ctx: BusinessDayContext
}

export interface DashboardQueries {
  /**
   * Omzet bersih: tanpa pajak, tanpa order batal, dikurangi refund (bagian tanpa pajak).
   * `subtotal` = jumlah subtotal item, dasar porsi penjualan custom.
   */
  totals(r: DashboardRange): Promise<{ omzet: number; subtotal: number; trxCount: number; discountTotal: number; flaggedCount: number }>
  daily(r: DashboardRange): Promise<{ date: string; omzet: number }[]>
  topItems(r: DashboardRange, limit: number): Promise<{ name: string; qty: number; omzet: number; isCustom: boolean }[]>
  /** Jumlah porsi terjual. */
  itemsSold(r: DashboardRange): Promise<number>
  hourly(r: DashboardRange): Promise<{ dow: number; hour: number; count: number; omzet: number }[]>
  payments(r: DashboardRange): Promise<{ method: string; amount: number; count: number }[]>
  /** Omzet per kanal ojol (hanya pesanan dengan channel). */
  channels(r: DashboardRange): Promise<{ channel: string; amount: number; count: number }[]>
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
