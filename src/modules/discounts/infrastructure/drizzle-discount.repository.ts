import { and, asc, eq, gt } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { discounts } from '../../../infrastructure/db/schema'
import type { DiscountRepository } from '../application/ports'
import type { Discount, DiscountKind, DiscountScope } from '../domain/discount'

const strip = ({ createdAt: _c, kind, scope, ...r }: typeof discounts.$inferSelect): Discount => ({
  ...r,
  kind: kind as DiscountKind,
  scope: scope as DiscountScope,
})

export class DrizzleDiscountRepository implements DiscountRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(discounts)
      .where(and(eq(discounts.tenantId, tenantId), eq(discounts.deleted, false)))
      .orderBy(asc(discounts.sort), asc(discounts.name))
    return rows.map(strip)
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(discounts)
      .where(since ? and(eq(discounts.tenantId, tenantId), gt(discounts.updatedAt, since)) : eq(discounts.tenantId, tenantId))
    return rows.map(strip)
  }

  async insert(d: Discount) {
    const [r] = await this.db.insert(discounts).values(d).returning()
    return strip(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<Discount>) {
    const [r] = await this.db
      .update(discounts)
      .set(patch)
      .where(and(eq(discounts.tenantId, tenantId), eq(discounts.id, id)))
      .returning()
    return r ? strip(r) : null
  }
}
