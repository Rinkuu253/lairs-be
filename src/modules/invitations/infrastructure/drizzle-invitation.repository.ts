import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { invitations } from '../../../infrastructure/db/schema'
import type { InvitationRepository } from '../application/ports'
import type { Invitation } from '../domain/invitation'

export class DrizzleInvitationRepository implements InvitationRepository {
  constructor(private readonly db: Database) {}

  list() {
    return this.db.select().from(invitations).orderBy(desc(invitations.createdAt)).limit(500)
  }

  async findById(id: string) {
    const [row] = await this.db.select().from(invitations).where(eq(invitations.id, id)).limit(1)
    return row ?? null
  }

  async findByTokenHash(tokenHash: string) {
    const [row] = await this.db.select().from(invitations).where(eq(invitations.tokenHash, tokenHash)).limit(1)
    return row ?? null
  }

  async insert(inv: Invitation) {
    await this.db.insert(invitations).values(inv)
  }

  async revokePendingForEmail(email: string, at: Date) {
    await this.db
      .update(invitations)
      .set({ revokedAt: at })
      .where(and(eq(sql`lower(${invitations.email})`, email.toLowerCase()), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
  }

  async update(id: string, patch: Parameters<InvitationRepository['update']>[1]) {
    await this.db.update(invitations).set(patch).where(eq(invitations.id, id))
  }

  async claim(id: string, at: Date) {
    const rows = await this.db
      .update(invitations)
      .set({ acceptedAt: at })
      .where(and(eq(invitations.id, id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning({ id: invitations.id })
    return rows.length > 0
  }

  async releaseClaim(id: string) {
    await this.db.update(invitations).set({ acceptedAt: null }).where(eq(invitations.id, id))
  }

  async setAcceptedTenant(id: string, tenantId: string) {
    await this.db.update(invitations).set({ acceptedTenantId: tenantId }).where(eq(invitations.id, id))
  }
}
