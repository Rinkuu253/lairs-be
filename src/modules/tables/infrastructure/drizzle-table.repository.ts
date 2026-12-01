import { and, asc, eq, gt, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { diningTables } from '../../../infrastructure/db/schema'
import type { TableRepository } from '../application/ports'
import type { DiningTable } from '../domain/table'

const strip = ({ createdAt: _c, ...r }: typeof diningTables.$inferSelect): DiningTable => r

export class DrizzleTableRepository implements TableRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.deleted, false)))
      .orderBy(asc(diningTables.sort), asc(diningTables.name))
    return rows.map(strip)
  }

  async findByName(tenantId: string, name: string) {
    const [r] = await this.db
      .select()
      .from(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, tenantId),
          eq(diningTables.deleted, false),
          sql`lower(${diningTables.name}) = lower(${name})`,
        ),
      )
    return r ? strip(r) : null
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(diningTables)
      .where(
        since ? and(eq(diningTables.tenantId, tenantId), gt(diningTables.updatedAt, since)) : eq(diningTables.tenantId, tenantId),
      )
    return rows.map(strip)
  }

  async insert(t: DiningTable) {
    const [r] = await this.db.insert(diningTables).values(t).returning()
    return strip(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<DiningTable>) {
    const [r] = await this.db
      .update(diningTables)
      .set(patch)
      .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.id, id)))
      .returning()
    return r ? strip(r) : null
  }
}
