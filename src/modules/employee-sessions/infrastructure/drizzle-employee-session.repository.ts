import { and, asc, eq, isNull, ne, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Database } from '../../../infrastructure/db/client'
import { devices, employeeSessions, employees } from '../../../infrastructure/db/schema'
import type { EmployeeSession, EmployeeSessionEndReason } from '../domain/employee-session'
import type { EmployeeSessionRepository, NewEmployeeSession } from '../application/ports'

const endedBy = alias(devices, 'ended_by_device')

export class DrizzleEmployeeSessionRepository implements EmployeeSessionRepository {
  constructor(private readonly db: Database) {}

  private async select(where: SQL | undefined, limit?: number): Promise<EmployeeSession[]> {
    const q = this.db
      .select({
        id: employeeSessions.id,
        tenantId: employeeSessions.tenantId,
        employeeId: employeeSessions.employeeId,
        employeeName: employees.name,
        deviceId: devices.id,
        deviceName: devices.name,
        deviceCode: devices.code,
        startedAt: employeeSessions.startedAt,
        lastSeenAt: employeeSessions.lastSeenAt,
        endedAt: employeeSessions.endedAt,
        endReason: employeeSessions.endReason,
        endedById: endedBy.id,
        endedByName: endedBy.name,
        endedByCode: endedBy.code,
      })
      .from(employeeSessions)
      .innerJoin(employees, eq(employees.id, employeeSessions.employeeId))
      .innerJoin(devices, eq(devices.id, employeeSessions.deviceId))
      .leftJoin(endedBy, eq(endedBy.id, employeeSessions.endedByDeviceId))
      .where(where)
      .orderBy(asc(employees.name))
    const rows = limit ? await q.limit(limit) : await q
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      device: { id: r.deviceId, name: r.deviceName, code: r.deviceCode },
      startedAt: r.startedAt,
      lastSeenAt: r.lastSeenAt,
      endedAt: r.endedAt,
      endReason: r.endReason as EmployeeSessionEndReason | null,
      endedBy: r.endedById ? { id: r.endedById, name: r.endedByName!, code: r.endedByCode! } : null,
    }))
  }

  async findById(tenantId: string, id: string) {
    const [s] = await this.select(and(eq(employeeSessions.tenantId, tenantId), eq(employeeSessions.id, id)), 1)
    return s ?? null
  }

  async findActiveByEmployee(tenantId: string, employeeId: string) {
    const [s] = await this.select(
      and(eq(employeeSessions.tenantId, tenantId), eq(employeeSessions.employeeId, employeeId), isNull(employeeSessions.endedAt)),
      1,
    )
    return s ?? null
  }

  listActive(tenantId: string) {
    return this.select(and(eq(employeeSessions.tenantId, tenantId), isNull(employeeSessions.endedAt)))
  }

  async insert(s: NewEmployeeSession) {
    await this.db.insert(employeeSessions).values(s)
  }

  async end(id: string, at: Date, reason: EmployeeSessionEndReason, endedByDeviceId: string | null = null) {
    const rows = await this.db
      .update(employeeSessions)
      .set({ endedAt: at, endReason: reason, endedByDeviceId })
      .where(and(eq(employeeSessions.id, id), isNull(employeeSessions.endedAt)))
      .returning({ id: employeeSessions.id })
    return rows.length > 0
  }

  async endOthersOnDevice(deviceId: string, exceptEmployeeId: string, at: Date) {
    await this.db
      .update(employeeSessions)
      .set({ endedAt: at, endReason: 'logout' })
      .where(
        and(
          eq(employeeSessions.deviceId, deviceId),
          ne(employeeSessions.employeeId, exceptEmployeeId),
          isNull(employeeSessions.endedAt),
        ),
      )
  }

  async touch(id: string, at: Date) {
    await this.db.update(employeeSessions).set({ lastSeenAt: at }).where(eq(employeeSessions.id, id))
  }
}
