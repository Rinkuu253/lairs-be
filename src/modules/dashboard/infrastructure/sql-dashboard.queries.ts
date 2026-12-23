import { sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { businessDate, businessRange } from '../../../shared/infrastructure/business-day'
import type { DashboardQueries, DashboardRange } from '../application/ports'

/**
 * Query agregasi dashboard. Semua angka dihitung dari baris transaksi
 * (tidak ada angka jadi yang disimpan), jadi data terlambat sinkron
 * otomatis ikut terhitung.
 */
export class SqlDashboardQueries implements DashboardQueries {
  constructor(private readonly db: Database) {}

  /**
   * Order lunas dalam rentang yang tidak dibatalkan, dengan `net` = omzet order
   * tanpa pajak (keputusan Mat: omzet tidak termasuk pajak; service charge tetap
   * dihitung) dan refund yang sudah dikonversi ke nilai tanpa pajak secara proporsional.
   */
  private validOrders(r: DashboardRange): SQL {
    const { start, end } = businessRange(r.from, r.to, r.ctx)
    return sql`select o.*,
        (o.total - o.tax) - coalesce((select round(sum(e.amount)::numeric * (o.total - o.tax) / nullif(o.total, 0))
           from order_events e where e.order_id = o.id and e.type = 'refund'), 0)::int as net
      from orders o
      where o.tenant_id = ${r.tenantId} and o.paid_at >= ${start} and o.paid_at < ${end}
        and not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void')`
  }

  private async rows<T>(q: SQL): Promise<T[]> {
    return (await this.db.execute(q)) as unknown as T[]
  }

  async totals(r: DashboardRange) {
    const [row] = await this.rows<{ omzet: number; subtotal: number; trx_count: number; discount_total: number; flagged: number }>(sql`
      with v as (${this.validOrders(r)})
      select
        coalesce(sum(v.net), 0)::int as omzet,
        coalesce(sum(v.subtotal), 0)::int as subtotal,
        count(*)::int as trx_count,
        (coalesce(sum(v.discount + v.points_discount), 0) + coalesce((select sum(i.discount) from order_items i
           where i.order_id in (select id from v)), 0))::int as discount_total,
        count(*) filter (where cardinality(v.flags) > 0)::int as flagged
      from v`)
    return {
      omzet: row?.omzet ?? 0,
      subtotal: row?.subtotal ?? 0,
      trxCount: row?.trx_count ?? 0,
      discountTotal: row?.discount_total ?? 0,
      flaggedCount: row?.flagged ?? 0,
    }
  }

  async daily(r: DashboardRange) {
    const day = businessDate(sql`v.paid_at`, r.ctx)
    const rows = await this.rows<{ date: string; omzet: number }>(sql`
      with v as (${this.validOrders(r)})
      select to_char(${day}, 'YYYY-MM-DD') as date,
        sum(v.net)::int as omzet
      from v group by 1 order by 1`)
    return rows
  }

  async topItems(r: DashboardRange, limit: number) {
    return this.rows<{ name: string; qty: number; omzet: number; isCustom: boolean }>(sql`
      with v as (${this.validOrders(r)})
      select case when i.is_custom then 'Item custom' else coalesce(m.name, i.name) end as name,
        sum(i.qty)::int as qty, sum(i.line_total)::int as omzet, i.is_custom as "isCustom"
      from order_items i
      join v on v.id = i.order_id
      left join menu_items m on m.id = i.menu_item_id
      group by case when i.is_custom then 'custom' else coalesce(i.menu_item_id::text, i.name) end,
        1, i.is_custom
      order by qty desc, omzet desc
      limit ${limit}`)
  }

  async itemsSold(r: DashboardRange) {
    const [row] = await this.rows<{ n: number }>(sql`
      with v as (${this.validOrders(r)})
      select coalesce(sum(i.qty), 0)::int as n from order_items i join v on v.id = i.order_id`)
    return row?.n ?? 0
  }

  async hourly(r: DashboardRange) {
    const tz = r.ctx.timezone
    return this.rows<{ dow: number; hour: number; count: number; omzet: number }>(sql`
      with v as (${this.validOrders(r)})
      select extract(dow from ${businessDate(sql`v.paid_at`, r.ctx)})::int as dow,
        extract(hour from v.paid_at at time zone ${tz})::int as hour,
        count(*)::int as count, sum(v.net)::int as omzet
      from v group by 1, 2 order by 1, 2`)
  }

  async payments(r: DashboardRange) {
    return this.rows<{ method: string; amount: number; count: number }>(sql`
      with v as (${this.validOrders(r)})
      select p.method, sum(p.amount)::int as amount, count(distinct p.order_id)::int as count
      from payments p join v on v.id = p.order_id
      group by p.method order by amount desc`)
  }

  async channels(r: DashboardRange) {
    return this.rows<{ channel: string; amount: number; count: number }>(sql`
      with v as (${this.validOrders(r)})
      select v.channel, sum(v.net)::int as amount, count(*)::int as count
      from v where v.channel is not null group by 1 order by amount desc`)
  }

  async orderTypes(r: DashboardRange) {
    return this.rows<{ orderType: string; amount: number; count: number }>(sql`
      with v as (${this.validOrders(r)})
      select v.order_type as "orderType", sum(v.net)::int as amount, count(*)::int as count
      from v group by 1 order by amount desc`)
  }

  async custom(r: DashboardRange) {
    const [row] = await this.rows<{
      custom_count: number
      custom_items: number
      custom_addons: number
      changed_count: number
      changed_diff: number
    }>(sql`
      with v as (${this.validOrders(r)}),
      i as (select i.* from order_items i join v on v.id = i.order_id)
      select
        (count(*) filter (where i.is_custom))::int
          + coalesce((select count(*) from i i2, jsonb_array_elements(i2.addons) a
               where not i2.is_custom and (a->>'isCustom')::boolean), 0)::int as custom_count,
        coalesce(sum(i.line_total) filter (where i.is_custom), 0)::int as custom_items,
        coalesce((select sum((a->>'price')::int * i2.qty) from i i2, jsonb_array_elements(i2.addons) a
           where not i2.is_custom and (a->>'isCustom')::boolean), 0)::int as custom_addons,
        (count(*) filter (where i.price_changed))::int as changed_count,
        coalesce(sum((i.unit_price - i.menu_price) * i.qty) filter (where i.price_changed), 0)::int as changed_diff
      from i`)
    return {
      customCount: row?.custom_count ?? 0,
      customAmount: (row?.custom_items ?? 0) + (row?.custom_addons ?? 0),
      priceChangedCount: row?.changed_count ?? 0,
      priceChangedDiff: row?.changed_diff ?? 0,
    }
  }

  async events(r: DashboardRange) {
    const { start, end } = businessRange(r.from, r.to, r.ctx)
    const [row] = await this.rows<{ vc: number; va: number; rc: number; ra: number }>(sql`
      select count(*) filter (where e.type = 'void')::int as vc,
        coalesce(sum(e.amount) filter (where e.type = 'void'), 0)::int as va,
        count(*) filter (where e.type = 'refund')::int as rc,
        coalesce(sum(e.amount) filter (where e.type = 'refund'), 0)::int as ra
      from order_events e join orders o on o.id = e.order_id
      where o.tenant_id = ${r.tenantId} and o.paid_at >= ${start} and o.paid_at < ${end}`)
    return {
      voidCount: row?.vc ?? 0,
      voidAmount: row?.va ?? 0,
      refundCount: row?.rc ?? 0,
      refundAmount: row?.ra ?? 0,
    }
  }

  async staleDevices(tenantId: string, olderThan: Date) {
    const rows = await this.rows<{ code: string; name: string; last_sync_at: Date | string | null }>(sql`
      select code, name, last_sync_at from devices
      where tenant_id = ${tenantId} and revoked_at is null
        and (last_sync_at is null or last_sync_at < ${olderThan.toISOString()}::timestamptz)
      order by code`)
    return rows.map((d) => ({
      code: d.code,
      name: d.name,
      lastSyncAt: d.last_sync_at ? new Date(d.last_sync_at) : null,
    }))
  }
}
