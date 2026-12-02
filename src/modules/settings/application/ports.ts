import type { OutletProfile } from '../domain/outlet-profile'
import type { PaymentSettings } from '../domain/payment-settings'
import type { ReceiptSettings } from '../domain/receipt-settings'

export interface ReceiptSettingsRepository {
  get(tenantId: string): Promise<ReceiptSettings | null>
  save(tenantId: string, data: ReceiptSettings, at: Date): Promise<void>
}

export interface OutletProfileRepository {
  get(tenantId: string): Promise<OutletProfile | null>
  /** Simpan profil sekaligus menyamakan nama tenant dan outlet. */
  save(tenantId: string, data: OutletProfile, at: Date): Promise<void>
}

export interface PaymentSettingsRepository {
  get(tenantId: string): Promise<PaymentSettings | null>
  save(tenantId: string, data: PaymentSettings, at: Date): Promise<void>
}
