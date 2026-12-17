/**
 * Sesi karyawan: karyawan yang sedang bertugas di satu perangkat setelah memasukkan PIN.
 * Satu karyawan hanya boleh punya satu sesi aktif di seluruh perangkat akun kafe.
 */
export type EmployeeSessionEndReason =
  /** Karyawan keluar/kunci layar, atau karyawan lain masuk di perangkat yang sama. */
  | 'logout'
  /** Karyawan yang sama masuk di perangkat lain dan memilih mengambil alih. */
  | 'taken_over'
  /** Pemilik mengeluarkan karyawan dari dashboard. */
  | 'ended_by_owner'
  | 'device_revoked'
  | 'employee_disabled'
  /** Tidak ada heartbeat lebih dari batas kedaluwarsa. */
  | 'expired'

export interface DeviceRef {
  id: string
  name: string
  code: string
}

export interface EmployeeSession {
  id: string
  tenantId: string
  employeeId: string
  employeeName: string
  device: DeviceRef
  startedAt: Date
  lastSeenAt: Date
  endedAt: Date | null
  endReason: EmployeeSessionEndReason | null
  endedBy: DeviceRef | null
}

export const toPublicSession = (s: EmployeeSession) => ({
  id: s.id,
  employeeId: s.employeeId,
  employeeName: s.employeeName,
  device: s.device,
  startedAt: s.startedAt.toISOString(),
  lastSeenAt: s.lastSeenAt.toISOString(),
  active: s.endedAt === null,
  endedAt: s.endedAt?.toISOString() ?? null,
  endReason: s.endReason,
  endedBy: s.endedBy,
})

export type PublicEmployeeSession = ReturnType<typeof toPublicSession>
