import { sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { businessRange, type BusinessDayContext } from '../../../shared/infrastructure/business-day'
import type { EmployeeSalesRow, ProductSalesRow, ReportQueries, ReportRange } from '../application/ports'

export class SqlReportQueries implements ReportQueries {
  constructor(private readonly db: Database) {}

  private validOrders(tenantId: string, r: ReportRange, ctx: BusinessDayContext): SQL {
    const { start, end } = businessRange(r.from, r.to, ctx)
    return sql`select o.* from orders o
      where o.tenant_id = ${tenantId} and o.paid_at >= ${start} and o.paid_at < ${end}
        and not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void')`
  }

  /** Rumus pembagian service/pajak per baris sama dengan laporan lokal di frontend. */
  async products(tenantId: string, r: ReportRange, ctx: BusinessDayContext) {
    return (await this.db.execute(sql`
      with v as (${this.validOrders(tenantId, r, ctx)}),
      l as (
        select i.menu_item_id, (i.is_custom or i.menu_item_id is null) as manual, i.name, i.category_name, i.qty, i.line_total,
          v.service_charge, case when v.tax_included then 0 else v.tax end as tax,
          coalesce(i.line_total::numeric / nullif(sum(i.line_total) over (partition by i.order_id), 0), 0) as share
        from order_items i join v on v.id = i.order_id
      ),
      p as (
        select l.*, round(l.service_charge * l.share)::int as service_part, round(l.tax * l.share)::int as tax_part from l
      )
      select case when p.manual then null else p.menu_item_id end as "menuItemId",
        p.manual as "isManual",
        case when p.manual then 'Transaksi Manual' else max(coalesce(m.name, p.name)) end as name,
        case when p.manual then null else max(m.category_id::text) end as "categoryId",
        case when p.manual then null else max(coalesce(c.name, p.category_name)) end as "categoryName",
        sum(p.qty)::int as sold, sum(p.line_total)::int as gross,
        sum(p.service_part)::int as service, sum(p.tax_part)::int as tax,
        sum(p.line_total + p.service_part + p.tax_part)::int as sales
      from p
      left join menu_items m on m.id = p.menu_item_id
      left join categories c on c.id = m.category_id
      group by p.manual, case when p.manual then null else p.menu_item_id end
      order by sales desc, name`)) as unknown as ProductSalesRow[]
  }

  async employees(tenantId: string, r: ReportRange, ctx: BusinessDayContext) {
    return (await this.db.execute(sql`
      with v as (${this.validOrders(tenantId, r, ctx)})
      select v.employee_id as "employeeId", count(*)::int as "trxCount", sum(v.total)::int as "totalSales"
      from v group by 1 order by 3 desc`)) as unknown as EmployeeSalesRow[]
  }
}
