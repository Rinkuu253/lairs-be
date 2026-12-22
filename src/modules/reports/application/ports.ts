import type { BusinessDayContext } from '../../../shared/domain/business-day'

export interface ReportRange {
  from: string
  to: string
}

/** Satu baris per menu; semua item custom digabung (menuItemId null, isManual true). */
export interface ProductSalesRow {
  menuItemId: string | null
  isManual: boolean
  name: string
  categoryId: string | null
  categoryName: string | null
  sold: number
  /** Jumlah baris setelah diskon item. */
  gross: number
  /** Bagian service dan pajak order, dibagi proporsional ke tiap baris. */
  service: number
  tax: number
  sales: number
}

export interface EmployeeSalesRow {
  employeeId: string | null
  trxCount: number
  totalSales: number
}

export interface ReportQueries {
  products(tenantId: string, r: ReportRange, ctx: BusinessDayContext): Promise<ProductSalesRow[]>
  employees(tenantId: string, r: ReportRange, ctx: BusinessDayContext): Promise<EmployeeSalesRow[]>
}
