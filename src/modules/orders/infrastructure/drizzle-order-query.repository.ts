import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { devices, employees, orderEvents, orderItems, orders, orderTaxes, payments } from '../../../infrastructure/db/schema'
import { businessRange, type BusinessDayContext } from '../../../shared/infrastructure/business-day'
import type { OrderListQuery, OrderListRow, OrderQueryRepository } from '../application/ports'

const statusExpr = sql<'paid' | 'voided' | 'refunded'>`case
  when exists (select 1 from ${orderEvents} e where e.order_id = "orders"."id" and e.type = 'void') then 'voided'
  when exists (select 1 from ${orderEvents} e where e.order_id = "orders"."id" and e.type = 'refund') then 'refunded'
  else 'paid' end`

export class DrizzleOrderQueryRepository implements OrderQueryRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string, q: OrderListQuery, ctx: BusinessDayContext) {
    const range = businessRange(q.from, q.to, ctx)
    const where = and(eq(orders.tenantId, tenantId), gte(orders.paidAt, range.start), lt(orders.paidAt, range.end),
      q.employeeId ? eq(orders.employeeId, q.employeeId) : undefined,
      q.excludeVoided ? sql`${statusExpr} <> 'voided'` : undefined,
    )
    const [rows, [count]] = await Promise.all([
      this.db
        .select({
          id: orders.id,
          number: orders.number,
          deviceCode: devices.code,
          employeeName: employees.name,
          orderType: orders.orderType,
          table: orders.tableName,
          memberName: orders.memberName,
          total: orders.total,
          paymentMethod: sql<string | null>`(select p.method from ${payments} p where p.order_id = "orders"."id" order by p.id limit 1)`,
          status: statusExpr,
          flags: orders.flags,
          paidAt: orders.paidAt,
        })
        .from(orders)
        .innerJoin(devices, eq(devices.id, orders.deviceId))
        .leftJoin(employees, eq(employees.id, orders.employeeId))
        .where(where)
        .orderBy(desc(orders.paidAt))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      this.db.select({ n: sql<number>`count(*)::int` }).from(orders).where(where),
    ])
    return {
      rows: rows.map((r): OrderListRow => ({ ...r, paidAt: r.paidAt.toISOString() })),
      total: count?.n ?? 0,
    }
  }

  async detail(tenantId: string, id: string) {
    const [o] = await this.db
      .select({ order: orders, deviceCode: devices.code, employeeName: employees.name })
      .from(orders)
      .innerJoin(devices, eq(devices.id, orders.deviceId))
      .leftJoin(employees, eq(employees.id, orders.employeeId))
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, id)))
    if (!o) return null
    const [items, pays, events, taxes] = await Promise.all([
      this.db.select().from(orderItems).where(eq(orderItems.orderId, id)),
      this.db.select().from(payments).where(eq(payments.orderId, id)),
      this.db.select().from(orderEvents).where(eq(orderEvents.orderId, id)).orderBy(asc(orderEvents.createdAt)),
      this.db.select().from(orderTaxes).where(eq(orderTaxes.orderId, id)).orderBy(asc(orderTaxes.sort)),
    ])
    const approverIds = [...new Set(events.flatMap((e) => (e.approvedBy ? [e.approvedBy] : [])))]
    const approvers = approverIds.length
      ? await this.db.select({ id: employees.id, name: employees.name }).from(employees).where(and(eq(employees.tenantId, tenantId), inArray(employees.id, approverIds)))
      : []
    const { tenantId: _t, outletId: _o, tableName, status: _s, ...order } = o.order
    const voided = events.some((e) => e.type === 'void')
    return {
      order: {
        ...order,
        table: tableName,
        status: voided ? 'voided' : events.length > 0 ? 'refunded' : 'paid',
        deviceCode: o.deviceCode,
        employeeName: o.employeeName,
        createdAt: order.createdAt.toISOString(),
        paidAt: order.paidAt.toISOString(),
        receivedAt: order.receivedAt.toISOString(),
      },
      items: items.map(({ tenantId: _x, orderId: _y, ...it }) => it),
      payments: pays.map(({ tenantId: _x, orderId: _y, ...p }) => p),
      taxBreakdown: taxes.map((x) => ({ taxId: x.taxRuleId, name: x.name, pct: Number(x.pct), amount: x.amount, included: x.included, isService: x.isService })),
      events: events.map(({ tenantId: _x, ...e }) => ({
        ...e,
        approvedByName: e.approvedBy ? (approvers.find((a) => a.id === e.approvedBy)?.name ?? null) : null,
        createdAt: e.createdAt.toISOString(),
        receivedAt: e.receivedAt.toISOString(),
      })),
    }
  }
}
