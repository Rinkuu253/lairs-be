import type { Clock, IdGenerator, PinHasher } from '../../../shared/application/ports'
import { AppError, notFound } from '../../../shared/domain/errors'
import { MAX_ACTIVE_EMPLOYEES } from '../../../shared/domain/limits'
import type { EmployeeRole } from '../../../shared/domain/types'
import { toAdminEmployee, type Employee } from '../domain/employee'
import type { EmployeeRepository } from './ports'

export class EmployeesService {
  constructor(
    private readonly repo: EmployeeRepository,
    private readonly pins: PinHasher,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(tenantId: string) {
    return (await this.repo.list(tenantId)).map(toAdminEmployee)
  }

  /** Maksimal 5 user/karyawan aktif per akun (keputusan Mat 2026-12-17). Nonaktif tidak dihitung. */
  private async ensureSlot(tenantId: string, exceptId?: string) {
    const active = (await this.repo.list(tenantId)).filter((e) => e.active && e.id !== exceptId)
    if (active.length >= MAX_ACTIVE_EMPLOYEES) {
      throw new AppError(
        'EMPLOYEE_LIMIT_REACHED',
        `Satu akun maksimal ${MAX_ACTIVE_EMPLOYEES} karyawan aktif. Nonaktifkan salah satu dulu.`,
        409,
        { limit: MAX_ACTIVE_EMPLOYEES },
      )
    }
  }

  async create(tenantId: string, input: { name: string; role: EmployeeRole; pin: string }) {
    await this.ensureSlot(tenantId)
    const { pinHash, pinSalt } = await this.pins.hash(input.pin)
    const e: Employee = {
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      role: input.role,
      pinHash,
      pinSalt,
      active: true,
      updatedAt: this.clock.now(),
    }
    return toAdminEmployee(await this.repo.insert(e))
  }

  async update(
    tenantId: string,
    id: string,
    input: { name?: string; role?: EmployeeRole; pin?: string; active?: boolean },
  ) {
    if (input.active === true) {
      const current = await this.repo.findById(tenantId, id)
      if (current && !current.active) await this.ensureSlot(tenantId, id)
    }
    const patch: Partial<Employee> = { updatedAt: this.clock.now() }
    if (input.name !== undefined) patch.name = input.name.trim()
    if (input.role !== undefined) patch.role = input.role
    if (input.active !== undefined) patch.active = input.active
    if (input.pin !== undefined) Object.assign(patch, await this.pins.hash(input.pin))
    const updated = await this.repo.update(tenantId, id, patch)
    if (!updated) throw notFound('Karyawan')
    return toAdminEmployee(updated)
  }
}
