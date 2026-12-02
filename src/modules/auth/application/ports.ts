import type { OutletProfile } from '../../settings/domain/outlet-profile'
import type { ReceiptSettings } from '../../settings/domain/receipt-settings'
import type { Owner, RefreshTokenRecord, Tenant } from '../domain/entities'

export interface NewTenantBundle {
  tenant: Tenant
  outlet: { id: string; name: string }
  owner: Owner
  receiptSettings: ReceiptSettings
  outletProfile: OutletProfile
}

export interface AuthRepository {
  findOwnerByEmail(email: string): Promise<Owner | null>
  findOwnerById(id: string): Promise<Owner | null>
  findTenantById(id: string): Promise<Tenant | null>
  createTenantWithOwner(bundle: NewTenantBundle): Promise<void>
  saveRefreshToken(rec: RefreshTokenRecord & { tokenHash: string }): Promise<void>
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>
  revokeRefreshToken(id: string, at: Date): Promise<void>
}
