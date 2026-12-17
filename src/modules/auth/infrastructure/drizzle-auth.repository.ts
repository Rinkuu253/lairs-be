import { eq, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { outletProfiles, outlets, owners, receiptSettings, refreshTokens, tenants, taxRules } from '../../../infrastructure/db/schema'
import type { AuthRepository, NewTenantBundle } from '../application/ports'

export class DrizzleAuthRepository implements AuthRepository {
  constructor(private readonly db: Database) {}

  async findOwnerByEmail(email: string) {
    const [row] = await this.db
      .select()
      .from(owners)
      .where(eq(sql`lower(${owners.email})`, email.toLowerCase()))
      .limit(1)
    return row ?? null
  }

  async findOwnerById(id: string) {
    const [row] = await this.db.select().from(owners).where(eq(owners.id, id)).limit(1)
    return row ?? null
  }

  async findTenantById(id: string) {
    const [row] = await this.db.select().from(tenants).where(eq(tenants.id, id)).limit(1)
    return row ?? null
  }

  async createTenantWithOwner(b: NewTenantBundle) {
    await this.db.transaction(async (tx) => {
      await tx.insert(tenants).values(b.tenant)
      await tx.insert(outlets).values({ ...b.outlet, tenantId: b.tenant.id })
      await tx.insert(owners).values(b.owner)
      await tx.insert(receiptSettings).values({ tenantId: b.tenant.id, data: b.receiptSettings })
      await tx.insert(outletProfiles).values({ tenantId: b.tenant.id, data: b.outletProfile })
      if (b.taxRules.length) await tx.insert(taxRules).values(b.taxRules.map(({ menuItemIds: _m, ...r }) => r))
    })
  }

  async saveRefreshToken(rec: Parameters<AuthRepository['saveRefreshToken']>[0]) {
    await this.db.insert(refreshTokens).values(rec)
  }

  async findRefreshToken(tokenHash: string) {
    const [row] = await this.db
      .select({
        id: refreshTokens.id,
        ownerId: refreshTokens.ownerId,
        expiresAt: refreshTokens.expiresAt,
        revokedAt: refreshTokens.revokedAt,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1)
    return row ?? null
  }

  async revokeRefreshToken(id: string, at: Date) {
    await this.db.update(refreshTokens).set({ revokedAt: at }).where(eq(refreshTokens.id, id))
  }
}
