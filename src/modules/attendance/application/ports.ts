import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { SyncEntryRecord } from '../../sync/application/ports'
import type { Attendance } from '../domain/attendance'

export interface AttendanceRow extends Attendance {
  employeeName: string
  role: string
  deviceCode: string
}

export interface AttendanceRepository {
  findById(tenantId: string, id: string): Promise<Attendance | null>
  /** Sesi yang belum absen pulang untuk karyawan ini. */
  findOpen(tenantId: string, employeeId: string): Promise<Attendance | null>
  insert(entry: SyncEntryRecord, a: Attendance): Promise<void>
  close(entry: SyncEntryRecord, tenantId: string, id: string, clockOutAt: Date): Promise<void>
  list(tenantId: string, q: { from: string; to: string; employeeId?: string }, ctx: BusinessDayContext): Promise<AttendanceRow[]>
}
