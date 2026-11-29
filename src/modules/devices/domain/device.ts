export interface Device {
  id: string
  tenantId: string
  outletId: string
  name: string
  code: string
  lastSyncAt: Date | null
  revokedAt: Date | null
  createdAt: Date
}

/** Kode perangkat dipakai di nomor struk, mis. KSR1-20261129-0043. */
export const DEVICE_CODE_PATTERN = '^[A-Z0-9]{2,6}$'

export const toPublicDevice = (d: Device) => ({
  id: d.id,
  name: d.name,
  code: d.code,
  lastSyncAt: d.lastSyncAt?.toISOString() ?? null,
  createdAt: d.createdAt.toISOString(),
})
