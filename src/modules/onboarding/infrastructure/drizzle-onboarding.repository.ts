import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { devices, employees, menuItems, outletProfiles, tenants } from '../../../infrastructure/db/schema'
import type { OnboardingProgress, OnboardingRepository } from '../application/ports'

export class DrizzleOnboardingRepository implements OnboardingRepository {
  constructor(private readonly db: Database) {}

  async onboardedAt(tenantId: string) {
    const [r] = await this.db.select({ at: tenants.onboardedAt }).from(tenants).where(eq(tenants.id, tenantId))
    return r?.at ?? null
  }

  async markOnboarded(tenantId: string, at: Date) {
    // coalesce: waktu pertama selesai tidak tertimpa bila dipanggil bersamaan.
    const [r] = await this.db
      .update(tenants)
      .set({ onboardedAt: sql`coalesce(${tenants.onboardedAt}, ${at.toISOString()}::timestamptz)` })
      .where(eq(tenants.id, tenantId))
      .returning({ at: tenants.onboardedAt })
    return r?.at ?? at
  }

  async progress(tenantId: string): Promise<OnboardingProgress> {
    const exists = async (q: Promise<unknown[]>) => (await q).length > 0
    const [ownerPin, device, menu, staff, profile] = await Promise.all([
      exists(this.db.select({ id: employees.id }).from(employees)
        .where(and(eq(employees.tenantId, tenantId), eq(employees.role, 'pemilik'), eq(employees.active, true))).limit(1)),
      exists(this.db.select({ id: devices.id }).from(devices)
        .where(and(eq(devices.tenantId, tenantId), isNull(devices.revokedAt))).limit(1)),
      exists(this.db.select({ id: menuItems.id }).from(menuItems)
        .where(and(eq(menuItems.tenantId, tenantId), eq(menuItems.deleted, false))).limit(1)),
      exists(this.db.select({ id: employees.id }).from(employees)
        .where(and(eq(employees.tenantId, tenantId), ne(employees.role, 'pemilik'), eq(employees.active, true))).limit(1)),
      this.db.select({ data: outletProfiles.data }).from(outletProfiles).where(eq(outletProfiles.tenantId, tenantId)),
    ])
    const p = profile[0]?.data
    return {
      ownerPin,
      outletProfile: Boolean(p && (p.address?.trim() || p.phone?.trim())),
      device,
      menu,
      employees: staff,
    }
  }
}
