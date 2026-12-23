import { eq } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { paymentSettings } from '../../../infrastructure/db/schema'
import type { PaymentSettingsRepository } from '../application/ports'
import { defaultPaymentSettings, type PaymentSettings } from '../domain/payment-settings'

export class DrizzlePaymentSettingsRepository implements PaymentSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(tenantId: string) {
    const [r] = await this.db.select().from(paymentSettings).where(eq(paymentSettings.tenantId, tenantId))
    // Data yang disimpan sebelum ada open bill tidak punya kolom barunya.
    return r ? { ...defaultPaymentSettings(), ...r.data } : null
  }

  async save(tenantId: string, data: PaymentSettings, at: Date) {
    await this.db
      .insert(paymentSettings)
      .values({ tenantId, data, updatedAt: at })
      .onConflictDoUpdate({ target: paymentSettings.tenantId, set: { data, updatedAt: at } })
  }
}
