import type { Employee } from '../domain/employee'

export interface EmployeeRepository {
  list(tenantId: string): Promise<Employee[]>
  findById(tenantId: string, id: string): Promise<Employee | null>
  findManyByIds(tenantId: string, ids: string[]): Promise<Employee[]>
  changedSince(tenantId: string, since: Date | null): Promise<Employee[]>
  insert(e: Employee): Promise<Employee>
  update(tenantId: string, id: string, patch: Partial<Omit<Employee, 'id' | 'tenantId'>>): Promise<Employee | null>
}
