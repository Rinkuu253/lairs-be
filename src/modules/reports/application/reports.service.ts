import type { BusinessDayContext } from '../../../shared/domain/business-day'
import { unprocessable } from '../../../shared/domain/errors'
import type { ReportQueries, ReportRange } from './ports'

/** Laporan penjualan dari semua perangkat. Order batal tidak dihitung. */
export class ReportsService {
  constructor(
    private readonly queries: ReportQueries,
    private readonly businessDay: (tenantId: string) => Promise<BusinessDayContext>,
  ) {}

  async products(tenantId: string, r: ReportRange) {
    this.check(r)
    return { ...r, rows: await this.queries.products(tenantId, r, await this.businessDay(tenantId)) }
  }

  async employees(tenantId: string, r: ReportRange) {
    this.check(r)
    return { ...r, rows: await this.queries.employees(tenantId, r, await this.businessDay(tenantId)) }
  }

  private check(r: ReportRange) {
    if (r.from > r.to) throw unprocessable('INVALID_RANGE', 'from harus sebelum atau sama dengan to')
  }
}
