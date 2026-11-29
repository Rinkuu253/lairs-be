import type { Clock, IdGenerator, PinHasher } from '../../../shared/application/ports'
import { notFound } from '../../../shared/domain/errors'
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

  async create(tenantId: string, input: { name: string; role: EmployeeRole; pin: string }) {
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
