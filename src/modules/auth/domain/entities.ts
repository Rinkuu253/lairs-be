export interface Tenant {
  id: string
  name: string
  timezone: string
  businessDayCutoffMinutes: number
}

export interface Owner {
  id: string
  tenantId: string
  name: string
  email: string
  passwordHash: string
}

export interface RefreshTokenRecord {
  id: string
  ownerId: string
  expiresAt: Date
  revokedAt: Date | null
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()
