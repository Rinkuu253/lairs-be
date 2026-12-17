import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { TaxRule } from '../domain/tax-rule'

export interface TaxReportRow {
  name: string
  pct: number
  included: boolean
  isService: boolean
  orderCount: number
  amount: number
}

export interface TaxRuleRepository {
  /** Aturan hidup (belum dihapus), urut sort lalu nama. */
  list(tenantId: string): Promise<TaxRule[]>
  findById(tenantId: string, id: string): Promise<TaxRule | null>
  /** Simpan aturan beserta daftar menunya dalam satu transaksi. */
  insert(r: TaxRule): Promise<TaxRule>
  /** menuItemIds undefined = daftar menu tidak diubah. */
  update(tenantId: string, id: string, patch: Partial<Omit<TaxRule, 'menuItemIds'>>, menuItemIds?: string[]): Promise<TaxRule | null>
  /** Id menu hidup milik tenant; dipakai untuk productIds aturan "semua menu". */
  liveMenuItemIds(tenantId: string): Promise<string[]>
  /** Laporan pajak dari order_taxes, order yang dibatalkan tidak dihitung. */
  report(tenantId: string, range: { from: string; to: string }, ctx: BusinessDayContext): Promise<TaxReportRow[]>
}
