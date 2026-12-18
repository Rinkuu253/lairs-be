export interface Invitation {
  id: string
  email: string
  cafeName: string | null
  tokenHash: string
  invitedByOwnerId: string | null
  expiresAt: Date
  acceptedAt: Date | null
  acceptedTenantId: string | null
  revokedAt: Date | null
  createdAt: Date
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired'

export const invitationStatus = (inv: Invitation, now: Date): InvitationStatus => {
  if (inv.acceptedAt) return 'accepted'
  if (inv.revokedAt) return 'revoked'
  if (inv.expiresAt <= now) return 'expired'
  return 'pending'
}
