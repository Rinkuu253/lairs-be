import type { EmployeeRole } from '../../../shared/domain/types'

export interface Employee {
  id: string
  tenantId: string
  name: string
  role: EmployeeRole
  pinHash: string
  pinSalt: string
  active: boolean
  updatedAt: Date
}

/** Untuk dashboard: tanpa hash PIN. */
export const toAdminEmployee = (e: Employee) => ({
  id: e.id,
  name: e.name,
  role: e.role,
  active: e.active,
  updatedAt: e.updatedAt.toISOString(),
})

/** Untuk perangkat kasir: dengan hash PIN agar bisa login offline. */
export const toDeviceEmployee = (e: Employee) => ({
  id: e.id,
  name: e.name,
  role: e.role,
  pinHash: e.pinHash,
  pinSalt: e.pinSalt,
  active: e.active,
})

export const PIN_PATTERN = '^[0-9]{4,6}$'
