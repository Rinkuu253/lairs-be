import type { Invitation } from '../domain/invitation'

export interface InvitationRepository {
  list(): Promise<Invitation[]>
  findById(id: string): Promise<Invitation | null>
  findByTokenHash(tokenHash: string): Promise<Invitation | null>
  insert(inv: Invitation): Promise<void>
  /** Cabut semua undangan yang belum dipakai untuk email ini. */
  revokePendingForEmail(email: string, at: Date): Promise<void>
  update(id: string, patch: Partial<Pick<Invitation, 'tokenHash' | 'expiresAt' | 'revokedAt' | 'cafeName'>>): Promise<void>
  /**
   * Klaim atomik: set accepted_at hanya bila belum dipakai/dicabut. false = sudah diklaim lebih dulu.
   */
  claim(id: string, at: Date): Promise<boolean>
  releaseClaim(id: string): Promise<void>
  setAcceptedTenant(id: string, tenantId: string): Promise<void>
}
