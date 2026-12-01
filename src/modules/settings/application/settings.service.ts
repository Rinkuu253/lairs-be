import type { Clock, FileStorage, IdGenerator } from '../../../shared/application/ports'
import { notFound, unprocessable } from '../../../shared/domain/errors'
import type { ReceiptSettings } from '../domain/receipt-settings'
import {
  defaultPaymentSettings,
  normalizePaymentSettings,
  type PaymentSettings,
} from '../domain/payment-settings'
import type { PaymentSettingsRepository, ReceiptSettingsRepository } from './ports'

const LOGO_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }
export const MAX_LOGO_BYTES = 512 * 1024

export class SettingsService {
  constructor(
    private readonly repo: ReceiptSettingsRepository,
    private readonly storage: FileStorage,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly payments: PaymentSettingsRepository,
  ) {}

  /** Belum pernah disimpan = nilai bawaan (semua metode dan kanal aktif). */
  async getPayment(tenantId: string): Promise<PaymentSettings> {
    return (await this.payments.get(tenantId)) ?? defaultPaymentSettings()
  }

  async putPayment(tenantId: string, data: PaymentSettings) {
    const clean = normalizePaymentSettings(data)
    await this.payments.save(tenantId, clean, this.clock.now())
    return clean
  }

  async getReceipt(tenantId: string) {
    const s = await this.repo.get(tenantId)
    if (!s) throw notFound('Pengaturan struk')
    return s
  }

  async putReceipt(tenantId: string, data: ReceiptSettings) {
    await this.repo.save(tenantId, data, this.clock.now())
    return data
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
    const current = await this.getReceipt(tenantId)
    await this.repo.save(tenantId, { ...current, logoUrl }, this.clock.now())
    return { logoUrl }
  }
}
