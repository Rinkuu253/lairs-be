import { and, asc, eq, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { cashMovements, shiftOpeningCashChanges, shifts } from '../../../infrastructure/db/schema'
import type { BusinessDayContext } from '../../../shared/domain/business-day'
import { businessRange } from '../../../shared/infrastructure/business-day'
import type { SyncEntryRecord } from '../../sync/application/ports'
import { writeSyncEntry } from '../../sync/infrastructure/write-sync-entry'
import type { CashRepository, ShiftSummaryRow } from '../application/ports'
import type { CashMovement, CashMovementType, OpeningCashChange } from '../domain/cash'

const NOT_VOIDED = sql.raw(`not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void')`)

/** Satu baris ringkasan per shift; angka penjualan hanya dari order yang tidak dibatalkan. */
const summarySql = (where: SQL) => sql`
  select s.id, s.device_id as "deviceId", d.code as "deviceCode", s.employee_id as "employeeId", e.name as "employeeName",
    s.opened_at as "openedAt", s.closed_at as "closedAt", s.opening_cash as "openingCash", s.closing_cash as "closingCash",
    s.expected_cash as "expectedCash", s.difference,
    (select count(*) from orders o where o.shift_id = s.id and ${NOT_VOIDED})::int as "orderCount",
    (select coalesce(sum(o.total - o.tax), 0) from orders o where o.shift_id = s.id and ${NOT_VOIDED})::int as "omzet",
    (select coalesce(sum(p.amount), 0) from payments p join orders o on o.id = p.order_id
      where o.shift_id = s.id and p.method = 'cash' and ${NOT_VOIDED})::int as "cashSales",
    (select coalesce(sum(m.amount), 0) from cash_movements m where m.shift_id = s.id and m.type = 'in' and m.removed_at is null)::int as "cashIn",
    (select coalesce(sum(m.amount), 0) from cash_movements m where m.shift_id = s.id and m.type = 'out' and m.removed_at is null)::int as "cashOut"
  from shifts s
  join devices d on d.id = s.device_id
  left join employees e on e.id = s.employee_id
  where ${where}
  order by s.opened_at desc`

const toDate = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v : new Date(String(v)))
const toRow = (r: Record<string, unknown>): ShiftSummaryRow =>
  ({ ...r, openedAt: toDate(r.openedAt)!, closedAt: toDate(r.closedAt) }) as ShiftSummaryRow

export class DrizzleCashRepository implements CashRepository {
  constructor(private readonly db: Database) {}

  async findShift(tenantId: string, id: string) {
    const [r] = await this.db
      .select({ id: shifts.id, deviceId: shifts.deviceId, openingCash: shifts.openingCash, closedAt: shifts.closedAt })
      .from(shifts)
      .where(and(eq(shifts.tenantId, tenantId), eq(shifts.id, id)))
    return r ?? null
  }

  async findMovement(tenantId: string, id: string) {
    const [r] = await this.db.select().from(cashMovements).where(and(eq(cashMovements.tenantId, tenantId), eq(cashMovements.id, id)))
    if (!r) return null
    const { receivedAt: _r, ...m } = r
    return { ...m, type: m.type as CashMovementType }
  }

  async openingChangeExists(tenantId: string, id: string) {
    const [r] = await this.db
      .select({ id: shiftOpeningCashChanges.id })
      .from(shiftOpeningCashChanges)
      .where(and(eq(shiftOpeningCashChanges.tenantId, tenantId), eq(shiftOpeningCashChanges.id, id)))
    return !!r
  }

  async changeOpeningCash(entry: SyncEntryRecord, c: OpeningCashChange) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.insert(shiftOpeningCashChanges).values(c)
      await tx.update(shifts).set({ openingCash: c.newAmount }).where(and(eq(shifts.tenantId, c.tenantId), eq(shifts.id, c.shiftId)))
    })
  }

  async insertMovement(entry: SyncEntryRecord, m: CashMovement) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.insert(cashMovements).values(m)
    })
  }

  async removeMovement(entry: SyncEntryRecord, tenantId: string, id: string, removedAt: Date) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.update(cashMovements).set({ removedAt }).where(and(eq(cashMovements.tenantId, tenantId), eq(cashMovements.id, id)))
    })
  }

  async listShifts(tenantId: string, q: { from: string; to: string }, ctx: BusinessDayContext) {
    const { start, end } = businessRange(q.from, q.to, ctx)
    const rows = (await this.db.execute(
      summarySql(sql`s.tenant_id = ${tenantId} and s.opened_at >= ${start} and s.opened_at < ${end}`),
    )) as unknown as Record<string, unknown>[]
    return rows.map(toRow)
  }

  async shiftSummary(tenantId: string, id: string) {
    const rows = (await this.db.execute(summarySql(sql`s.tenant_id = ${tenantId} and s.id = ${id}`))) as unknown as Record<string, unknown>[]
    return rows[0] ? toRow(rows[0]) : null
  }

  async movements(tenantId: string, shiftId: string) {
    const rows = await this.db
      .select()
      .from(cashMovements)
      .where(and(eq(cashMovements.tenantId, tenantId), eq(cashMovements.shiftId, shiftId)))
      .orderBy(asc(cashMovements.createdAt))
    return rows.map(({ receivedAt: _r, ...m }) => ({ ...m, type: m.type as CashMovementType }))
  }

  async openingChanges(tenantId: string, shiftId: string) {
    const rows = await this.db
      .select()
      .from(shiftOpeningCashChanges)
      .where(and(eq(shiftOpeningCashChanges.tenantId, tenantId), eq(shiftOpeningCashChanges.shiftId, shiftId)))
      .orderBy(asc(shiftOpeningCashChanges.changedAt))
    return rows.map(({ receivedAt: _r, ...c }) => c)
  }

  async paymentsByMethod(tenantId: string, shiftId: string) {
    const rows = (await this.db.execute(sql`
      select p.method, coalesce(sum(p.amount), 0)::int as amount, count(*)::int as count
      from payments p join orders o on o.id = p.order_id
      where o.tenant_id = ${tenantId} and o.shift_id = ${shiftId} and ${NOT_VOIDED}
      group by p.method order by p.method`)) as unknown as { method: string; amount: number; count: number }[]
    return rows
  }
}
