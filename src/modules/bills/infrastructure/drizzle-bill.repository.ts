import { and, desc, eq, gt } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { bills } from '../../../infrastructure/db/schema'
import type { OrderType } from '../../../shared/domain/types'
import type { SyncEntryRecord } from '../../sync/application/ports'
import { writeSyncEntry } from '../../sync/infrastructure/write-sync-entry'
import type { BillRepository } from '../application/ports'
import { applyPayment, type Bill, type BillMember, type BillStatus } from '../domain/bill'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const toDomain = ({ receivedAt: _r, ...b }: typeof bills.$inferSelect): Bill => ({
  ...b,
  orderType: b.orderType as OrderType,
  status: b.status as BillStatus,
  member: (b.member as BillMember | null) ?? null,
})

/** Kunci baris bill sampai transaksi selesai, lalu simpan hasil perubahannya. */
const lockAndUpdate = async (tx: Tx, tenantId: string, id: string, change: (b: Bill) => Bill) => {
  const [row] = await tx.select().from(bills).where(and(eq(bills.tenantId, tenantId), eq(bills.id, id))).for('update')
  if (!row) return
  const { id: _id, tenantId: _t, ...next } = change(toDomain(row))
  await tx.update(bills).set({ ...next, updatedAt: new Date() }).where(eq(bills.id, id))
}

/** Dipakai order.paid supaya order dan penutupan bill masuk dalam satu transaksi. */
export const markBillPaid = (tx: Tx, tenantId: string, billId: string, lineIds: string[], at: Date) =>
  lockAndUpdate(tx, tenantId, billId, (b) => applyPayment(b, lineIds, at))

export class DrizzleBillRepository implements BillRepository {
  constructor(private readonly db: Database) {}

  async findById(tenantId: string, id: string) {
    const [r] = await this.db.select().from(bills).where(and(eq(bills.tenantId, tenantId), eq(bills.id, id)))
    return r ? toDomain(r) : null
  }

  async upsert(entry: SyncEntryRecord, initial: Bill, change: (current: Bill) => Bill) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.insert(bills).values(initial).onConflictDoNothing()
      await lockAndUpdate(tx, initial.tenantId, initial.id, change)
    })
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(bills)
      .where(and(eq(bills.tenantId, tenantId), since ? gt(bills.updatedAt, since) : eq(bills.status, 'open')))
    return rows.map(toDomain)
  }

  async list(tenantId: string, status?: BillStatus) {
    const rows = await this.db
      .select()
      .from(bills)
      .where(and(eq(bills.tenantId, tenantId), status ? eq(bills.status, status) : undefined))
      .orderBy(desc(bills.openedAt))
      .limit(500)
    return rows.map(toDomain)
  }
}
