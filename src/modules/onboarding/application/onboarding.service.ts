import type { Clock, IdGenerator, PinHasher } from '../../../shared/application/ports'
import { AppError, unprocessable } from '../../../shared/domain/errors'
import { MAX_ACTIVE_EMPLOYEES } from '../../../shared/domain/limits'
import type { EmployeeRepository } from '../../employees/application/ports'
import { toAdminEmployee, type Employee } from '../../employees/domain/employee'
import type { OnboardingRepository } from './ports'

/**
 * Onboarding pemilik setelah daftar: buat PIN pemilik (karyawan berperan `pemilik`),
 * lalu tandai selesai. Langkah lain (profil outlet, perangkat, menu, karyawan, metode bayar)
 * memakai endpoint biasa; di sini hanya dilaporkan progresnya.
 */
export class OnboardingService {
  constructor(
    private readonly repo: OnboardingRepository,
    private readonly employees: EmployeeRepository,
    private readonly pins: PinHasher,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  private async ownerEmployee(tenantId: string): Promise<Employee | null> {
    const list = await this.employees.list(tenantId)
    return list.find((e) => e.role === 'pemilik' && e.active) ?? list.find((e) => e.role === 'pemilik') ?? null
  }

  async status(tenantId: string) {
    const [onboardedAt, progress, owner] = await Promise.all([
      this.repo.onboardedAt(tenantId),
      this.repo.progress(tenantId),
      this.ownerEmployee(tenantId),
    ])
    return {
      onboardedAt: onboardedAt ? onboardedAt.toISOString() : null,
      ownerEmployee: owner ? toAdminEmployee(owner) : null,
      progress,
    }
  }

  /** Idempoten: membuat karyawan pemilik bila belum ada, selain itu mengganti nama dan PIN-nya. */
  async setOwner(tenantId: string, input: { name: string; pin: string }) {
    const { pinHash, pinSalt } = await this.pins.hash(input.pin)
    const now = this.clock.now()
    const existing = await this.ownerEmployee(tenantId)
    if (existing) {
      const updated = await this.employees.update(tenantId, existing.id, {
        name: input.name.trim(),
        pinHash,
        pinSalt,
        active: true,
        updatedAt: now,
      })
      return toAdminEmployee(updated!)
    }
    if ((await this.employees.list(tenantId)).filter((x) => x.active).length >= MAX_ACTIVE_EMPLOYEES) {
      throw new AppError('EMPLOYEE_LIMIT_REACHED', `Satu akun maksimal ${MAX_ACTIVE_EMPLOYEES} karyawan aktif. Nonaktifkan salah satu dulu.`, 409, { limit: MAX_ACTIVE_EMPLOYEES })
    }
    const e: Employee = {
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      role: 'pemilik',
      pinHash,
      pinSalt,
      active: true,
      updatedAt: now,
    }
    return toAdminEmployee(await this.employees.insert(e))
  }

  /** Tandai selesai. Wajib sudah ada PIN pemilik supaya kasir bisa dibuka. Memanggil ulang aman. */
  async complete(tenantId: string) {
    const current = await this.repo.onboardedAt(tenantId)
    if (current) return { onboardedAt: current.toISOString() }
    if (!(await this.ownerEmployee(tenantId))) {
      throw unprocessable('OWNER_PIN_REQUIRED', 'Buat PIN pemilik dulu sebelum menyelesaikan persiapan')
    }
    const at = await this.repo.markOnboarded(tenantId, this.clock.now())
    return { onboardedAt: at.toISOString() }
  }
}
