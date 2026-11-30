import type { Clock, IdGenerator, OpaqueTokenService } from '../../../shared/application/ports'
import { conflict, notFound, unauthorized } from '../../../shared/domain/errors'
import { toPublicDevice, type Device } from '../domain/device'
import type { DeviceRepository } from './ports'

/** Keputusan Mat (2026-11-30): satu perangkat kasir per outlet. */
export const MAX_DEVICES_PER_OUTLET = 1

export class DevicesService {
  constructor(
    private readonly repo: DeviceRepository,
    private readonly opaque: OpaqueTokenService,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async register(tenantId: string, input: { name: string; code: string }) {
    const code = input.code.toUpperCase()
    if (await this.repo.findActiveByCode(tenantId, code)) {
      throw conflict('DEVICE_CODE_TAKEN', `Kode perangkat ${code} sudah dipakai`)
    }
    const outletId = await this.repo.defaultOutletId(tenantId)
    const active = await this.repo.listActive(tenantId)
    if (active.filter((d) => d.outletId === outletId).length >= MAX_DEVICES_PER_OUTLET) {
      throw conflict(
        'DEVICE_LIMIT_REACHED',
        `Satu outlet hanya boleh ${MAX_DEVICES_PER_OUTLET} perangkat kasir aktif. Cabut perangkat lama dulu.`,
      )
    }
    const { token, hash } = this.opaque.generate()
    const device = await this.repo.create({
      id: this.ids.next(),
      tenantId,
      outletId,
      name: input.name.trim(),
      code,
      tokenHash: hash,
    })
    return { device: toPublicDevice(device), deviceToken: token }
  }

  async list(tenantId: string) {
    return (await this.repo.listActive(tenantId)).map(toPublicDevice)
  }

  async revoke(tenantId: string, id: string) {
    if (!(await this.repo.revoke(tenantId, id, this.clock.now()))) throw notFound('Perangkat')
    return { ok: true as const }
  }

  /** Dipakai plugin auth untuk header "Authorization: Device <token>". */
  async authenticate(token: string): Promise<Device> {
    const device = await this.repo.findActiveByTokenHash(this.opaque.hash(token))
    if (!device) throw unauthorized('Token perangkat tidak valid atau sudah dicabut')
    return device
  }

  touchSync(id: string) {
    return this.repo.touchSync(id, this.clock.now())
  }
}
