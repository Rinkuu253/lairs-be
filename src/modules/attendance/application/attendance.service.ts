import { unprocessable } from '../../../shared/domain/errors'
import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { Device } from '../../devices/domain/device'
import type { EmployeeRepository } from '../../employees/application/ports'
import type { EntryOutcome, EntryRecorder } from '../../sync/application/ports'
import { businessDateOf, durationSec } from '../domain/attendance'
import type { AttendanceRepository } from './ports'

export interface ClockInPayload {
  id: string
  employeeId: string
  clockInAt: string
}
export interface ClockOutPayload {
  id: string
  employeeId: string
  clockOutAt: string
}

/** Absensi karyawan. Ditulis perangkat lewat /sync/push, dibaca pemilik di laporan absensi. */
export class AttendanceService {
  constructor(
    private readonly repo: AttendanceRepository,
    private readonly employees: EmployeeRepository,
    private readonly businessDay: (tenantId: string) => Promise<BusinessDayContext>,
  ) {}

  async clockIn(device: Device, p: ClockInPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const prev = await this.repo.findById(device.tenantId, p.id)
    if (prev) return { status: 'duplicate' }
    const [emp] = await this.employees.findManyByIds(device.tenantId, [p.employeeId])
    if (!emp) return { status: 'rejected', reason: 'Karyawan tidak dikenal' }
    const open = await this.repo.findOpen(device.tenantId, p.employeeId)
    const at = new Date(p.clockInAt)
    const businessDate = businessDateOf(at, await this.businessDay(device.tenantId))
    // Sudah absen masuk hari ini di perangkat lain: pakai sesi itu. Sesi hari sebelumnya yang lupa
    // absen pulang dibiarkan terbuka dan tidak menghalangi absen hari ini.
    if (open && open.businessDate === businessDate) return { status: 'duplicate' }
    await this.repo.insert(record('ok'), {
      id: p.id,
      tenantId: device.tenantId,
      outletId: device.outletId,
      deviceId: device.id,
      employeeId: p.employeeId,
      businessDate,
      clockInAt: at,
      clockOutAt: null,
    })
    return { status: 'ok' }
  }

  async clockOut(device: Device, p: ClockOutPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const at = new Date(p.clockOutAt)
    const known = await this.repo.findById(device.tenantId, p.id)
    // Absen masuknya dianggap duplikat dari sesi perangkat lain: tutup sesi yang terbuka di hari itu.
    const open = known ? null : await this.repo.findOpen(device.tenantId, p.employeeId)
    const a = known ?? (open?.businessDate === businessDateOf(at, await this.businessDay(device.tenantId)) ? open : null)
    if (!a) return { status: 'rejected', reason: 'Sesi absensi tidak ditemukan; kirim attendance.clock_in lebih dulu' }
    if (a.employeeId !== p.employeeId) return { status: 'rejected', reason: 'employeeId tidak sama dengan sesi absen masuk' }
    if (a.clockOutAt) return a.clockOutAt.getTime() === at.getTime() ? { status: 'duplicate' } : { status: 'rejected', reason: 'Sesi sudah absen pulang' }
    if (at < a.clockInAt) return { status: 'rejected', reason: 'clockOutAt sebelum clockInAt' }
    await this.repo.close(record('ok'), device.tenantId, a.id, at)
    return { status: 'ok' }
  }

  /** Untuk perangkat: sesi hari bisnis ini dan sesi yang masih terbuka, dari semua perangkat. */
  async current(tenantId: string, now: Date) {
    const rows = await this.repo.current(tenantId, businessDateOf(now, await this.businessDay(tenantId)))
    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      role: r.role,
      businessDate: r.businessDate,
      clockInAt: r.clockInAt.toISOString(),
      clockOutAt: r.clockOutAt?.toISOString() ?? null,
    }))
  }

  async list(tenantId: string, q: { from: string; to: string; employeeId?: string }) {
    if (q.from > q.to) throw unprocessable('INVALID_RANGE', 'from harus sebelum atau sama dengan to')
    const rows = await this.repo.list(tenantId, q, await this.businessDay(tenantId))
    const items = rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      role: r.role,
      deviceCode: r.deviceCode,
      businessDate: r.businessDate,
      clockInAt: r.clockInAt.toISOString(),
      clockOutAt: r.clockOutAt?.toISOString() ?? null,
      durationSec: durationSec(r),
    }))
    const by = new Map<string, { employeeId: string; employeeName: string; role: string; days: Set<string>; sessions: number; totalSec: number; open: number }>()
    for (const r of items) {
      const s = by.get(r.employeeId) ?? { employeeId: r.employeeId, employeeName: r.employeeName, role: r.role, days: new Set(), sessions: 0, totalSec: 0, open: 0 }
      s.days.add(r.businessDate)
      s.sessions++
      s.totalSec += r.durationSec
      if (!r.clockOutAt) s.open++
      by.set(r.employeeId, s)
    }
    const summary = [...by.values()]
      .map(({ days, ...s }) => ({ ...s, days: days.size }))
      .sort((a, b) => a.employeeName.localeCompare(b.employeeName))
    return { from: q.from, to: q.to, items, summary }
  }
}
