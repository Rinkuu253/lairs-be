import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { devices, outlets } from '../../../infrastructure/db/schema'
import type { DeviceRepository } from '../application/ports'

const publicCols = {
  id: devices.id,
  tenantId: devices.tenantId,
  outletId: devices.outletId,
  name: devices.name,
  code: devices.code,
  lastSyncAt: devices.lastSyncAt,
  revokedAt: devices.revokedAt,
  createdAt: devices.createdAt,
}

export class DrizzleDeviceRepository implements DeviceRepository {
  constructor(private readonly db: Database) {}

  async create(d: Parameters<DeviceRepository['create']>[0]) {
    const [row] = await this.db.insert(devices).values(d).returning(publicCols)
    return row!
  }

  listActive(tenantId: string) {
    return this.db
      .select(publicCols)
      .from(devices)
      .where(and(eq(devices.tenantId, tenantId), isNull(devices.revokedAt)))
      .orderBy(asc(devices.code))
  }

  async findActiveByCode(tenantId: string, code: string) {
    const [row] = await this.db
      .select(publicCols)
      .from(devices)
      .where(and(eq(devices.tenantId, tenantId), eq(devices.code, code), isNull(devices.revokedAt)))
      .limit(1)
    return row ?? null
  }

  async findActiveByTokenHash(tokenHash: string) {
    const [row] = await this.db
      .select(publicCols)
      .from(devices)
      .where(and(eq(devices.tokenHash, tokenHash), isNull(devices.revokedAt)))
      .limit(1)
    return row ?? null
  }

  async revoke(tenantId: string, id: string, at: Date) {
    const rows = await this.db
      .update(devices)
      // kode dibebaskan agar bisa dipakai perangkat pengganti
      .set({ revokedAt: at, code: `${id.slice(0, 8)}-revoked` })
      .where(and(eq(devices.tenantId, tenantId), eq(devices.id, id), isNull(devices.revokedAt)))
      .returning({ id: devices.id })
    return rows.length > 0
  }

  async touchSync(id: string, at: Date) {
    await this.db.update(devices).set({ lastSyncAt: at }).where(eq(devices.id, id))
  }

  async defaultOutletId(tenantId: string) {
    const [row] = await this.db
      .select({ id: outlets.id })
      .from(outlets)
      .where(eq(outlets.tenantId, tenantId))
      .orderBy(asc(outlets.createdAt))
      .limit(1)
    if (!row) throw new Error('Tenant tanpa outlet')
    return row.id
  }
}
