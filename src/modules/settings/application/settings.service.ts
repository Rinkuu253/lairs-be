import type { Clock, FileStorage, IdGenerator } from '../../../shared/application/ports'
import { unprocessable } from '../../../shared/domain/errors'
import { defaultOutletProfile, normalizeOutletProfile, type OutletProfile } from '../domain/outlet-profile'
import { defaultReceiptSettings, type ReceiptSettings } from '../domain/receipt-settings'
import {
  defaultPaymentSettings,
  normalizePaymentSettings,
  type PaymentSettings,
  type PaymentSettingsInput,
} from '../domain/payment-settings'
import type { OutletProfileRepository, PaymentSettingsRepository, ReceiptSettingsRepository } from './ports'

const LOGO_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
export const MAX_LOGO_BYTES = 512 * 1024

export class SettingsService {
  constructor(
    private readonly repo: ReceiptSettingsRepository,
    private readonly storage: FileStorage,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly payments: PaymentSettingsRepository,
    private readonly profiles: OutletProfileRepository,
    private readonly tenantName: (tenantId: string) => Promise<string>,
  ) {}

  /** Belum pernah disimpan = nilai bawaan (semua metode dan kanal aktif). */
  async getPayment(tenantId: string): Promise<PaymentSettings> {
    return (await this.payments.get(tenantId)) ?? defaultPaymentSettings()
  }

  async putPayment(tenantId: string, data: PaymentSettingsInput) {
    const openBillOn = data.openBillOn ?? (await this.getPayment(tenantId)).openBillOn
    const clean = normalizePaymentSettings({ ...data, openBillOn })
    await this.payments.save(tenantId, clean, this.clock.now())
    return clean
  }

  async getReceipt(tenantId: string): Promise<ReceiptSettings> {
    return (await this.repo.get(tenantId)) ?? defaultReceiptSettings()
  }

  async putReceipt(tenantId: string, data: ReceiptSettings) {
    await this.repo.save(tenantId, data, this.clock.now())
    return data
  }

  async getOutlet(tenantId: string): Promise<OutletProfile> {
    return (await this.profiles.get(tenantId)) ?? defaultOutletProfile(await this.tenantName(tenantId))
  }

  async putOutlet(tenantId: string, data: OutletProfile) {
    const clean = normalizeOutletProfile(data)
    if (!clean.name) throw unprocessable('NAME_REQUIRED', 'Nama outlet wajib diisi')
    await this.profiles.save(tenantId, clean, this.clock.now())
    return clean
  }

  async uploadLogo(tenantId: string, file: File) {
    const ext = LOGO_TYPES[file.type]
    if (!ext) throw unprocessable('INVALID_FILE_TYPE', 'Logo harus PNG, JPEG, atau WebP')
    if (file.size > MAX_LOGO_BYTES) throw unprocessable('FILE_TOO_LARGE', 'Logo maksimal 512 KB')
    const logoUrl = await this.storage.save(
      `logos/${tenantId}/${this.ids.next()}.${ext}`,
      await file.arrayBuffer(),
      file.type,
    )
    const current = await this.getOutlet(tenantId)
    await this.profiles.save(tenantId, { ...current, logoUrl }, this.clock.now())
    return { logoUrl }
  }
}
