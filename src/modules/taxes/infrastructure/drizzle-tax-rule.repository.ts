import { and, asc, eq, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { menuItems, orderEvents, orders, orderTaxes, taxRuleItems, taxRules } from '../../../infrastructure/db/schema'
import { businessRange, type BusinessDayContext } from '../../../shared/infrastructure/business-day'
import type { TaxRuleRepository } from '../application/ports'
import type { TaxNature, TaxRule } from '../domain/tax-rule'

type Row = typeof taxRules.$inferSelect

const toRule = ({ createdAt: _c, ...r }: Row, menuItemIds: string[]): TaxRule => ({
  ...r,
  pct: Number(r.pct),
  nature: r.nature as TaxNature,
  menuItemIds,
})

export class DrizzleTaxRuleRepository implements TaxRuleRepository {
  constructor(private readonly db: Database) {}

  private async withItems(rows: Row[]) {
    if (rows.length === 0) return []
    const links = await this.db
      .select({ taxRuleId: taxRuleItems.taxRuleId, menuItemId: taxRuleItems.menuItemId })
      .from(taxRuleItems)
      .where(sql`${taxRuleItems.taxRuleId} in ${rows.map((r) => r.id)}`)
    const by = new Map<string, string[]>()
    for (const l of links) by.set(l.taxRuleId, [...(by.get(l.taxRuleId) ?? []), l.menuItemId])
    return rows.map((r) => toRule(r, by.get(r.id) ?? []))
  }

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(taxRules)
      .where(and(eq(taxRules.tenantId, tenantId), eq(taxRules.deleted, false)))
      .orderBy(asc(taxRules.sort), asc(taxRules.name))
    return this.withItems(rows)
  }

  async findById(tenantId: string, id: string) {
    const rows = await this.db
      .select()
      .from(taxRules)
      .where(and(eq(taxRules.tenantId, tenantId), eq(taxRules.id, id)))
    const [r] = await this.withItems(rows)
    return r ?? null
  }

  async insert(r: TaxRule) {
    const { menuItemIds, ...row } = r
    await this.db.transaction(async (tx) => {
      await tx.insert(taxRules).values(row)
      if (menuItemIds.length)
        await tx.insert(taxRuleItems).values(menuItemIds.map((menuItemId) => ({ taxRuleId: r.id, menuItemId, tenantId: r.tenantId })))
    })
    return r
  }

  async update(tenantId: string, id: string, patch: Partial<Omit<TaxRule, 'menuItemIds'>>, menuItemIds?: string[]) {
    const updated = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(taxRules)
        .set(patch)
        .where(and(eq(taxRules.tenantId, tenantId), eq(taxRules.id, id)))
        .returning({ id: taxRules.id })
      if (!row) return false
      if (menuItemIds) {
        await tx.delete(taxRuleItems).where(eq(taxRuleItems.taxRuleId, id))
        if (menuItemIds.length)
          await tx.insert(taxRuleItems).values(menuItemIds.map((menuItemId) => ({ taxRuleId: id, menuItemId, tenantId })))
      }
      return true
    })
    return updated ? this.findById(tenantId, id) : null
  }

  async liveMenuItemIds(tenantId: string) {
    const rows = await this.db
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(and(eq(menuItems.tenantId, tenantId), eq(menuItems.deleted, false)))
      .orderBy(asc(menuItems.name))
    return rows.map((r) => r.id)
  }

  async report(tenantId: string, range: { from: string; to: string }, ctx: BusinessDayContext) {
    const { start, end } = businessRange(range.from, range.to, ctx)
    const rows = await this.db
      .select({
        name: orderTaxes.name,
        pct: orderTaxes.pct,
        included: orderTaxes.included,
        isService: orderTaxes.isService,
        orderCount: sql<number>`count(distinct ${orderTaxes.orderId})::int`,
        amount: sql<number>`coalesce(sum(${orderTaxes.amount}), 0)::int`,
      })
      .from(orderTaxes)
      .innerJoin(orders, eq(orders.id, orderTaxes.orderId))
      .where(
        and(
          eq(orderTaxes.tenantId, tenantId),
          sql`${orders.paidAt} >= ${start} and ${orders.paidAt} < ${end}`,
          sql`not exists (select 1 from ${orderEvents} e where e.order_id = ${orders.id} and e.type = 'void')`,
        ),
      )
      .groupBy(orderTaxes.name, orderTaxes.pct, orderTaxes.included, orderTaxes.isService)
      .orderBy(asc(orderTaxes.isService), asc(orderTaxes.name))
    // Order dari versi aplikasi lama tidak membawa rincian: tampilkan jumlahnya di baris tersendiri.
    const [old] = (await this.db.execute(sql`
      select count(*) filter (where o.service_charge > 0)::int as service_count, coalesce(sum(o.service_charge), 0)::int as service,
        count(*) filter (where o.tax > 0 and not o.tax_included)::int as tax_count,
        coalesce(sum(o.tax) filter (where not o.tax_included), 0)::int as tax,
        count(*) filter (where o.tax > 0 and o.tax_included)::int as incl_count,
        coalesce(sum(o.tax) filter (where o.tax_included), 0)::int as incl
      from orders o
      where o.tenant_id = ${tenantId} and o.paid_at >= ${start} and o.paid_at < ${end}
        and not exists (select 1 from order_taxes x where x.order_id = o.id)
        and not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void')`)) as unknown as Record<string, number>[]
    const legacy = (name: string, amount: number, orderCount: number, included: boolean, isService: boolean) =>
      amount > 0 ? [{ name, pct: 0, included, isService, orderCount, amount }] : []
    return [
      ...rows.map((r) => ({ ...r, pct: Number(r.pct) })),
      ...legacy('Pajak (tanpa rincian)', old!.tax!, old!.tax_count!, false, false),
      ...legacy('Pajak termasuk harga (tanpa rincian)', old!.incl!, old!.incl_count!, true, false),
      ...legacy('Service (tanpa rincian)', old!.service!, old!.service_count!, false, true),
    ]
  }
}
