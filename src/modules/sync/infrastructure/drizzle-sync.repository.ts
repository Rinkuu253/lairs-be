import { and, desc, eq, gt, gte, inArray, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { members, orderEvents, orderItems, orders, orderTaxes, payments, shifts, syncEntries } from '../../../infrastructure/db/schema'
import { markBillPaid } from '../../bills/infrastructure/drizzle-bill.repository'
import type { SyncEntryRecord, SyncRepository } from '../application/ports'
import { upsertSyncEntry, writeSyncEntry } from './write-sync-entry'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

export class DrizzleSyncRepository implements SyncRepository {
  constructor(private readonly db: Database) {}

  async findEntries(tenantId: string, ids: string[]) {
    const map = new Map<string, SyncEntryRecord>()
    if (ids.length === 0) return map
    const rows = await this.db
      .select()
      .from(syncEntries)
      .where(and(eq(syncEntries.tenantId, tenantId), inArray(syncEntries.id, ids)))
    for (const r of rows) map.set(r.id, r as SyncEntryRecord)
    return map
  }

  async recordEntry(entry: SyncEntryRecord) {
    await upsertSyncEntry(this.db, entry)
  }

  private async record(tx: Tx, entry: SyncEntryRecord | null) {
    if (entry) await writeSyncEntry(tx, entry)
  }

  async orderExists(tenantId: string, orderId: string) {
    const [r] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
    return !!r
  }

  /** Order lain yang belum dibatalkan dan membayar pesanan tersimpan yang sama. */
  async otherOrderForSavedOrder(tenantId: string, savedOrderId: string, exceptOrderId: string) {
    const [r] = await this.db
      .select({ number: orders.number })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, tenantId),
          eq(orders.savedOrderId, savedOrderId),
          ne(orders.id, exceptOrderId),
          sql`not exists (select 1 from ${orderEvents} e where e.order_id = ${orders.id} and e.type = 'void')`,
        ),
      )
      .limit(1)
    return r?.number ?? null
  }

  /** Order yang dibatalkan (dari perangkat mana pun atau dashboard) sejak waktu itu. */
  async voidedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select({ orderId: orderEvents.orderId, voidedAt: orderEvents.createdAt, reason: orderEvents.reason })
      .from(orderEvents)
      .where(and(eq(orderEvents.tenantId, tenantId), eq(orderEvents.type, 'void'), since ? gt(orderEvents.receivedAt, since) : undefined))
    return rows.map((r) => ({ ...r, voidedAt: r.voidedAt.toISOString() }))
  }

  async orderNumberTaken(tenantId: string, number: string) {
    const [r] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.number, number)))
    return !!r
  }

  async lastReceiptSequences(tenantId: string, deviceCode: string, since: Date) {
    const day = sql<string>`split_part(${orders.number}, '-', 2)`
    const rows = await this.db
      .select({ day, seq: sql<number>`max(split_part(${orders.number}, '-', 3)::int)` })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, tenantId),
          gte(orders.paidAt, since),
          sql`${orders.number} ~ ${`^${deviceCode}-[0-9]{8}-[0-9]{1,9}(-[0-9]+)?$`}`,
        ),
      )
      .groupBy(day)
      .orderBy(day)
    return rows.map((r) => ({ date: `${r.day.slice(0, 4)}-${r.day.slice(4, 6)}-${r.day.slice(6)}`, seq: r.seq }))
  }

  async rejectedOrderEntries(tenantId: string, deviceId: string) {
    return this.db
      .select({ id: syncEntries.id, reason: syncEntries.reason })
      .from(syncEntries)
      .where(
        and(
          eq(syncEntries.tenantId, tenantId),
          eq(syncEntries.deviceId, deviceId),
          eq(syncEntries.status, 'rejected'),
          inArray(syncEntries.type, ['order.paid', 'order.voided', 'order.refunded']),
          sql`not exists (select 1 from ${orders} o where o.id = ${syncEntries.entityId})`,
        ),
      )
      .orderBy(desc(syncEntries.receivedAt))
      .limit(500)
  }

  async insertPaidOrder(
    entry: SyncEntryRecord,
    { order: o, items, payments: pays, taxBreakdown, billLineIds }: Parameters<SyncRepository['insertPaidOrder']>[1],
    meta: { tenantId: string; outletId: string; flags: string[] },
  ) {
    await this.db.transaction(async (tx) => {
      await this.record(tx, entry)
      await tx.insert(orders).values({
        id: o.id,
        tenantId: meta.tenantId,
        outletId: meta.outletId,
        deviceId: o.deviceId,
        shiftId: o.shiftId,
        employeeId: o.employeeId,
        number: o.number,
        orderType: o.orderType,
        channel: o.channel ?? null,
        tableName: o.table,
        subtotal: o.subtotal,
        discount: o.discount ?? 0,
        discountName: o.discountName ?? null,
        discountId: o.discountId ?? null,
        memberId: o.memberId ?? null,
        memberName: o.memberId ? (o.memberName ?? null) : null,
        pointsEarned: o.memberId ? (o.pointsEarned ?? 0) : 0,
        pointsRedeemed: o.memberId ? (o.pointsRedeemed ?? 0) : 0,
        pointsDiscount: o.pointsDiscount ?? 0,
        savedOrderId: o.savedOrderId ?? null,
        billId: o.billId ?? null,
        serviceCharge: o.serviceCharge,
        tax: o.tax,
        taxIncluded: o.taxIncluded ?? false,
        rounding: o.rounding,
        total: o.total,
        flags: meta.flags,
        createdAt: new Date(o.createdAt),
        paidAt: new Date(o.paidAt),
      })
      await tx.insert(orderItems).values(
        items.map((it) => ({
          id: it.id,
          orderId: o.id,
          tenantId: meta.tenantId,
          menuItemId: it.menuItemId,
          isCustom: it.isCustom,
          name: it.name,
          categoryName: it.categoryName ?? (it.isCustom ? 'Custom' : null),
          unitPrice: it.unitPrice,
          menuPrice: it.menuPrice,
          priceChanged: it.priceChanged,
          qty: it.qty,
          discount: it.discount ?? 0,
          discountName: it.discountName ?? null,
          discountId: it.discountId ?? null,
          note: it.note,
          addons: it.addons,
          lineTotal: it.lineTotal,
        })),
      )
      await tx.insert(payments).values(
        pays.map((p) => ({ ...p, orderId: o.id, tenantId: meta.tenantId })),
      )
      if (taxBreakdown?.length)
        await tx.insert(orderTaxes).values(
          taxBreakdown.map((r, i) => ({
            id: Bun.randomUUIDv7(),
            orderId: o.id,
            tenantId: meta.tenantId,
            // Perangkat lama bisa memakai id lokal (mis. "tax-pb1"); simpan null bila bukan UUID.
            taxRuleId: UUID_RE.test(r.taxId) ? r.taxId : null,
            name: r.name,
            pct: r.pct,
            included: r.included,
            isService: r.isService,
            amount: r.amount,
            sort: i,
          })),
        )
      if (o.billId) await markBillPaid(tx, meta.tenantId, o.billId, billLineIds ?? [], new Date(o.paidAt))
      // Statistik member berubah: sentuh updated_at agar ikut /sync/pull berikutnya.
      if (o.memberId) await this.touchMember(tx, meta.tenantId, sql`${o.memberId}::uuid`)
    })
  }

  async findOrderSummary(tenantId: string, orderId: string) {
    const [r] = await this.db
      .select({
        id: orders.id,
        total: orders.total,
        voided: sql<boolean>`exists (select 1 from ${orderEvents} e where e.order_id = "orders"."id" and e.type = 'void')`,
        refunded: sql<number>`coalesce((select sum(e.amount) from ${orderEvents} e where e.order_id = "orders"."id" and e.type = 'refund'), 0)::int`,
      })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.id, orderId)))
    return r ?? null
  }

  async insertOrderEvent(entry: SyncEntryRecord | null, ev: Parameters<SyncRepository['insertOrderEvent']>[1]) {
    await this.db.transaction(async (tx) => {
      await this.record(tx, entry)
      await tx.insert(orderEvents).values(ev)
      await this.touchMember(tx, ev.tenantId, sql`(select member_id from orders where id = ${ev.orderId})`)
    })
  }

  private async touchMember(tx: Tx, tenantId: string, memberId: ReturnType<typeof sql>) {
    await tx
      .update(members)
      .set({ updatedAt: sql`now()` })
      .where(and(eq(members.tenantId, tenantId), sql`${members.id} = ${memberId}`))
  }

  async shiftExists(tenantId: string, shiftId: string) {
    const [r] = await this.db
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.tenantId, tenantId), eq(shifts.id, shiftId)))
    return !!r
  }

  async insertShift(entry: SyncEntryRecord, s: Parameters<SyncRepository['insertShift']>[1]) {
    await this.db.transaction(async (tx) => {
      await this.record(tx, entry)
      await tx.insert(shifts).values(s)
    })
  }

  async closeShift(entry: SyncEntryRecord, tenantId: string, shiftId: string, c: Parameters<SyncRepository['closeShift']>[3]) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .update(shifts)
        .set(c)
        .where(and(eq(shifts.tenantId, tenantId), eq(shifts.id, shiftId)))
        .returning({ id: shifts.id })
      if (rows.length === 0) return false
      await this.record(tx, entry)
      return true
    })
  }
}
