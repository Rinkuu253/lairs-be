import { and, asc, desc, eq, gte, isNull, lte, or, type SQL } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { attendances, devices, employees } from '../../../infrastructure/db/schema'
import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { SyncEntryRecord } from '../../sync/application/ports'
import { writeSyncEntry } from '../../sync/infrastructure/write-sync-entry'
import type { AttendanceRepository } from '../application/ports'
import type { Attendance } from '../domain/attendance'

const strip = ({ receivedAt: _r, updatedAt: _u, ...a }: typeof attendances.$inferSelect): Attendance => a

export class DrizzleAttendanceRepository implements AttendanceRepository {
  constructor(private readonly db: Database) {}

  async findById(tenantId: string, id: string) {
    const [r] = await this.db.select().from(attendances).where(and(eq(attendances.tenantId, tenantId), eq(attendances.id, id)))
    return r ? strip(r) : null
  }

  async findOpen(tenantId: string, employeeId: string) {
    const [r] = await this.db
      .select()
      .from(attendances)
      .where(and(eq(attendances.tenantId, tenantId), eq(attendances.employeeId, employeeId), isNull(attendances.clockOutAt)))
      .orderBy(desc(attendances.clockInAt))
      .limit(1)
    return r ? strip(r) : null
  }

  async insert(entry: SyncEntryRecord, a: Attendance) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx.insert(attendances).values(a)
    })
  }

  async close(entry: SyncEntryRecord, tenantId: string, id: string, clockOutAt: Date) {
    await this.db.transaction(async (tx) => {
      await writeSyncEntry(tx, entry)
      await tx
        .update(attendances)
        .set({ clockOutAt, updatedAt: new Date() })
        .where(and(eq(attendances.tenantId, tenantId), eq(attendances.id, id)))
    })
  }

  async list(tenantId: string, q: { from: string; to: string; employeeId?: string }, _ctx: BusinessDayContext) {
    return this.rows(
      and(
        eq(attendances.tenantId, tenantId),
        gte(attendances.businessDate, q.from),
        lte(attendances.businessDate, q.to),
        q.employeeId ? eq(attendances.employeeId, q.employeeId) : undefined,
      ),
    )
  }

  async current(tenantId: string, sinceDate: string) {
    return this.rows(and(eq(attendances.tenantId, tenantId), or(isNull(attendances.clockOutAt), gte(attendances.businessDate, sinceDate))))
  }

  private async rows(where: SQL | undefined) {
    const rows = await this.db
      .select({ a: attendances, employeeName: employees.name, role: employees.role, deviceCode: devices.code })
      .from(attendances)
      .innerJoin(employees, eq(employees.id, attendances.employeeId))
      .innerJoin(devices, eq(devices.id, attendances.deviceId))
      .where(where)
      .orderBy(asc(attendances.businessDate), asc(attendances.clockInAt))
    return rows.map((r) => ({ ...strip(r.a), employeeName: r.employeeName, role: r.role, deviceCode: r.deviceCode }))
  }
}
