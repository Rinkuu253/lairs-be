import type { Clock, IdGenerator, OpaqueTokenService } from '../../../shared/application/ports'
import { conflict, notFound, unauthorized } from '../../../shared/domain/errors'
import { toPublicDevice, type Device } from '../domain/device'
import type { DeviceRepository } from './ports'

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
    const { token, hash } = this.opaque.generate()
    const device = await this.repo.create({
      id: this.ids.next(),
      tenantId,
      outletId: await this.repo.defaultOutletId(tenantId),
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
