import { eq } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { receiptSettings } from '../../../infrastructure/db/schema'
import type { ReceiptSettingsRepository } from '../application/ports'
import type { ReceiptSettings } from '../domain/receipt-settings'

export class DrizzleReceiptSettingsRepository implements ReceiptSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(tenantId: string) {
    const [r] = await this.db.select().from(receiptSettings).where(eq(receiptSettings.tenantId, tenantId))
    return r?.data ?? null
  }

  async save(tenantId: string, data: ReceiptSettings, at: Date) {
    await this.db
      .insert(receiptSettings)
      .values({ tenantId, data, updatedAt: at })
      .onConflictDoUpdate({ target: receiptSettings.tenantId, set: { data, updatedAt: at } })
  }
}
