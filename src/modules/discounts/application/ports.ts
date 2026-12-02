import type { Discount } from '../domain/discount'

export interface DiscountRepository {
  list(tenantId: string): Promise<Discount[]>
  changedSince(tenantId: string, since: Date | null): Promise<Discount[]>
  insert(d: Discount): Promise<Discount>
  update(tenantId: string, id: string, patch: Partial<Discount>): Promise<Discount | null>
}
