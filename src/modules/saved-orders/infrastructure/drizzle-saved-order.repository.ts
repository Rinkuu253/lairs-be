import { and, desc, eq, gt } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { savedOrders } from '../../../infrastructure/db/schema'
import type { OrderChannel, OrderType } from '../../../shared/domain/types'
import type { SyncEntryRecord } from '../../sync/application/ports'
import { writeSyncEntry } from '../../sync/infrastructure/write-sync-entry'
import type { SavedOrderRepository } from '../application/ports'
import type { SavedOrder, SavedOrderMember, SavedOrderStatus } from '../domain/saved-order'

const toDomain = ({ receivedAt: _r, ...s }: typeof savedOrders.$inferSelect): SavedOrder => ({
  ...s,
  orderType: s.orderType as OrderType,
  channel: s.channel as OrderChannel | null,
  status: s.status as SavedOrderStatus,
  member: (s.member as SavedOrderMember | null) ?? null,
})

export class DrizzleSavedOrderRepository implements SavedOrderRepository {
  constructor(private readonly db: Database) {}

  async findById(tenantId: string, id: string) {
    const [r] = await this.db.select().from(savedOrders).where(and(eq(savedOrders.tenantId, tenantId), eq(savedOrders.id, id)))
    return r ? toDomain(r) : null
  }

  async insert(entry: SyncEntryRecord, s: SavedOrder) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.insert(savedOrders).values(s)
    })
  }

  async close(entry: SyncEntryRecord, tenantId: string, id: string, status: Exclude<SavedOrderStatus, 'open'>, closedAt: Date) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx
        .update(savedOrders)
        .set({ status, closedAt, updatedAt: new Date() })
        .where(and(eq(savedOrders.tenantId, tenantId), eq(savedOrders.id, id)))
    })
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(savedOrders)
      .where(since ? and(eq(savedOrders.tenantId, tenantId), gt(savedOrders.updatedAt, since)) : and(eq(savedOrders.tenantId, tenantId), eq(savedOrders.status, 'open')))
    return rows.map(toDomain)
  }

  async list(tenantId: string, status?: SavedOrderStatus) {
    const rows = await this.db
      .select()
      .from(savedOrders)
      .where(and(eq(savedOrders.tenantId, tenantId), status ? eq(savedOrders.status, status) : undefined))
      .orderBy(desc(savedOrders.savedAt))
      .limit(500)
    return rows.map(toDomain)
  }
}
