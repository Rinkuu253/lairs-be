import type { Device } from '../domain/device'

export interface DeviceRepository {
  create(device: Omit<Device, 'createdAt' | 'lastSyncAt' | 'revokedAt'> & { tokenHash: string }): Promise<Device>
  listActive(tenantId: string): Promise<Device[]>
  findActiveByCode(tenantId: string, code: string): Promise<Device | null>
  findActiveByTokenHash(tokenHash: string): Promise<Device | null>
  revoke(tenantId: string, id: string, at: Date): Promise<boolean>
  touchSync(id: string, at: Date): Promise<void>
  defaultOutletId(tenantId: string): Promise<string>
}
