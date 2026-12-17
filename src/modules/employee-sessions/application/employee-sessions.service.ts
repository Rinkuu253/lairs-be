import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { AppError, notFound } from '../../../shared/domain/errors'
import { EMPLOYEE_SESSION_STALE_MS } from '../../../shared/domain/limits'
import type { Device } from '../../devices/domain/device'
import type { EmployeeRepository } from '../../employees/application/ports'
import { toPublicSession, type EmployeeSession } from '../domain/employee-session'
import type { EmployeeSessionRepository } from './ports'

const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' && err !== null && ((err as { code?: string }).code === '23505' ||
    (err as { cause?: { code?: string } }).cause?.code === '23505')

/** Detail 409 agar layar PIN bisa menampilkan "sedang masuk di Tablet depan sejak 10.12". */
const activeElsewhere = (s: EmployeeSession) =>
  new AppError(
    'EMPLOYEE_SESSION_ACTIVE',
    `${s.employeeName} sedang masuk di perangkat ${s.device.name} (${s.device.code})`,
    409,
    { session: toPublicSession(s) },
  )

/**
 * Sesi karyawan (lapis kedua, di bawah sesi akun = perangkat).
 *
 * Aturan: satu karyawan hanya aktif di satu perangkat. Bila karyawan masuk di perangkat B
 * saat masih aktif di perangkat A, server menolak 409 `EMPLOYEE_SESSION_ACTIVE`; karyawan
 * (yang baru saja membuktikan PIN-nya) boleh mengulang dengan `force: true` untuk mengambil
 * alih. Sesi di A berakhir (`taken_over`) dan A mengunci layarnya di heartbeat berikutnya.
 * Satu perangkat juga hanya punya satu karyawan aktif: masuk di perangkat yang sama
 * mengakhiri sesi karyawan sebelumnya di perangkat itu.
 */
export class EmployeeSessionsService {
  constructor(
    private readonly repo: EmployeeSessionRepository,
    private readonly employees: EmployeeRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  private isStale(s: EmployeeSession, now: Date) {
    return now.getTime() - s.lastSeenAt.getTime() > EMPLOYEE_SESSION_STALE_MS
  }

  async start(device: Device, input: { employeeId: string; startedAt?: string; force?: boolean }) {
    const tenantId = device.tenantId
    const emp = await this.employees.findById(tenantId, input.employeeId)
    if (!emp) throw notFound('Karyawan')
    if (!emp.active) throw new AppError('EMPLOYEE_INACTIVE', `${emp.name} sudah dinonaktifkan`, 403)

    const now = this.clock.now()
    // startedAt = waktu PIN dimasukkan di perangkat (bisa lebih awal bila tadi offline); tidak boleh di masa depan.
    const claimed = input.startedAt ? new Date(input.startedAt) : now
    const startedAt = Number.isNaN(claimed.getTime()) || claimed > now ? now : claimed

    const existing = await this.repo.findActiveByEmployee(tenantId, emp.id)
    if (existing) {
      if (existing.device.id === device.id) await this.repo.end(existing.id, now, 'logout')
      else if (this.isStale(existing, now)) await this.repo.end(existing.id, now, 'expired')
      else if (!input.force) throw activeElsewhere(existing)
      else await this.repo.end(existing.id, now, 'taken_over', device.id)
    }
    await this.repo.endOthersOnDevice(device.id, emp.id, now)

    const id = this.ids.next()
    try {
      await this.repo.insert({ id, tenantId, employeeId: emp.id, deviceId: device.id, startedAt, lastSeenAt: now })
    } catch (err) {
      if (!isUniqueViolation(err)) throw err
      // Perangkat lain menang balapan di milidetik yang sama.
      const winner = await this.repo.findActiveByEmployee(tenantId, emp.id)
      if (winner) throw activeElsewhere(winner)
      throw err
    }
    return toPublicSession((await this.repo.findById(tenantId, id))!)
  }

  /**
   * Dipanggil perangkat secara berkala (bersama sinkron). Bila `active` false, perangkat
   * mengunci layar dan menampilkan alasannya (`endReason`, `endedBy`).
   */
  async heartbeat(device: Device, id: string) {
    const s = await this.ownSession(device, id)
    if (s.endedAt === null) {
      const now = this.clock.now()
      const emp = await this.employees.findById(device.tenantId, s.employeeId)
      if (!emp?.active) await this.repo.end(s.id, now, 'employee_disabled')
      else await this.repo.touch(s.id, now)
    }
    return toPublicSession((await this.repo.findById(device.tenantId, id))!)
  }

  async end(device: Device, id: string) {
    const s = await this.ownSession(device, id)
    if (s.endedAt === null) await this.repo.end(s.id, this.clock.now(), 'logout')
    return { ok: true as const }
  }

  /** Untuk dashboard pemilik: siapa sedang masuk di perangkat mana. Sesi kedaluwarsa tidak ditampilkan. */
  async listActive(tenantId: string) {
    const now = this.clock.now()
    return (await this.repo.listActive(tenantId)).filter((s) => !this.isStale(s, now)).map(toPublicSession)
  }

  async endByOwner(tenantId: string, id: string) {
    const s = await this.repo.findById(tenantId, id)
    if (!s) throw notFound('Sesi karyawan')
    if (s.endedAt === null) await this.repo.end(s.id, this.clock.now(), 'ended_by_owner')
    return { ok: true as const }
  }

  private async ownSession(device: Device, id: string) {
    const s = await this.repo.findById(device.tenantId, id)
    if (!s || s.device.id !== device.id) throw notFound('Sesi karyawan')
    return s
  }
}
