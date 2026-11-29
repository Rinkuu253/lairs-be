import type { ReceiptSettings } from '../domain/receipt-settings'

export interface ReceiptSettingsRepository {
  get(tenantId: string): Promise<ReceiptSettings | null>
  save(tenantId: string, data: ReceiptSettings, at: Date): Promise<void>
}
