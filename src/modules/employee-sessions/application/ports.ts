import type { EmployeeSession, EmployeeSessionEndReason } from '../domain/employee-session'

export interface NewEmployeeSession {
  id: string
  tenantId: string
  employeeId: string
  deviceId: string
  startedAt: Date
  lastSeenAt: Date
}

export interface EmployeeSessionRepository {
  findById(tenantId: string, id: string): Promise<EmployeeSession | null>
  findActiveByEmployee(tenantId: string, employeeId: string): Promise<EmployeeSession | null>
  listActive(tenantId: string): Promise<EmployeeSession[]>
  /** Melempar error unique violation bila karyawan sudah punya sesi aktif (balapan antarperangkat). */
  insert(s: NewEmployeeSession): Promise<void>
  /** Mengakhiri satu sesi bila masih aktif; true bila ada yang diakhiri. */
  end(id: string, at: Date, reason: EmployeeSessionEndReason, endedByDeviceId?: string | null): Promise<boolean>
  /** Mengakhiri sesi aktif di perangkat ini milik karyawan selain `exceptEmployeeId`. */
  endOthersOnDevice(deviceId: string, exceptEmployeeId: string, at: Date): Promise<void>
  touch(id: string, at: Date): Promise<void>
}
