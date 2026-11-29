import { and, asc, eq, gt, inArray } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { employees } from '../../../infrastructure/db/schema'
import type { EmployeeRole } from '../../../shared/domain/types'
import type { EmployeeRepository } from '../application/ports'
import type { Employee } from '../domain/employee'

type Row = typeof employees.$inferSelect
const toEntity = (r: Row): Employee => ({
  id: r.id,
  tenantId: r.tenantId,
  name: r.name,
  role: r.role as EmployeeRole,
  pinHash: r.pinHash,
  pinSalt: r.pinSalt,
  active: r.active,
  updatedAt: r.updatedAt,
})

export class DrizzleEmployeeRepository implements EmployeeRepository {
  constructor(private readonly db: Database) {}

  async list(tenantId: string) {
    const rows = await this.db
      .select()
      .from(employees)
      .where(eq(employees.tenantId, tenantId))
      .orderBy(asc(employees.name))
    return rows.map(toEntity)
  }

  async findById(tenantId: string, id: string) {
    const [r] = await this.db
      .select()
      .from(employees)
      .where(and(eq(employees.tenantId, tenantId), eq(employees.id, id)))
    return r ? toEntity(r) : null
  }

  async findManyByIds(tenantId: string, ids: string[]) {
    if (ids.length === 0) return []
    const rows = await this.db
      .select()
      .from(employees)
      .where(and(eq(employees.tenantId, tenantId), inArray(employees.id, ids)))
    return rows.map(toEntity)
  }

  async changedSince(tenantId: string, since: Date | null) {
    const rows = await this.db
      .select()
      .from(employees)
      .where(
        since ? and(eq(employees.tenantId, tenantId), gt(employees.updatedAt, since)) : eq(employees.tenantId, tenantId),
      )
    return rows.map(toEntity)
  }

  async insert(e: Employee) {
    const [r] = await this.db.insert(employees).values(e).returning()
    return toEntity(r!)
  }

  async update(tenantId: string, id: string, patch: Partial<Employee>) {
    const [r] = await this.db
      .update(employees)
      .set(patch)
      .where(and(eq(employees.tenantId, tenantId), eq(employees.id, id)))
      .returning()
    return r ? toEntity(r) : null
  }
}
