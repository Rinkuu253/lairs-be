import { eq } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { outletProfiles, outlets, tenants } from '../../../infrastructure/db/schema'
import type { OutletProfileRepository } from '../application/ports'
import type { OutletProfile } from '../domain/outlet-profile'

export class DrizzleOutletProfileRepository implements OutletProfileRepository {
  constructor(private readonly db: Database) {}

  async get(tenantId: string) {
    const [r] = await this.db.select().from(outletProfiles).where(eq(outletProfiles.tenantId, tenantId))
    return r?.data ?? null
  }

  async save(tenantId: string, data: OutletProfile, at: Date) {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(outletProfiles)
        .values({ tenantId, data, updatedAt: at })
        .onConflictDoUpdate({ target: outletProfiles.tenantId, set: { data, updatedAt: at } })
      // v1: satu outlet per tenant, nama kafe = nama outlet.
      await tx.update(tenants).set({ name: data.name }).where(eq(tenants.id, tenantId))
      await tx.update(outlets).set({ name: data.name }).where(eq(outlets.tenantId, tenantId))
    })
  }
}
