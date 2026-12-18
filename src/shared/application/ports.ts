/**
 * Port lintas modul. Use case hanya bergantung pada interface ini,
 * implementasinya ada di src/infrastructure.
 */
export interface IdGenerator {
  next(): string
}

export interface Clock {
  now(): Date
}

export interface PasswordHasher {
  hash(plain: string): Promise<string>
  verify(plain: string, hash: string): Promise<boolean>
}

export interface PinHash {
  pinHash: string
  pinSalt: string
}

export interface PinHasher {
  hash(pin: string): Promise<PinHash>
  verify(pin: string, stored: PinHash): Promise<boolean>
}

export interface AccessTokenClaims {
  ownerId: string
  tenantId: string
}

export interface AccessTokenService {
  sign(claims: AccessTokenClaims): Promise<string>
  verify(token: string): Promise<AccessTokenClaims | null>
}

/** Token acak buram (refresh token, device token) dan hash-nya untuk disimpan. */
export interface OpaqueTokenService {
  generate(): { token: string; hash: string }
  hash(token: string): string
}

export interface FileStorage {
  save(key: string, data: ArrayBuffer, contentType: string): Promise<string>
}

export interface MailMessage {
  to: string
  subject: string
  html: string
  text: string
}

/** Pengirim email. `enabled` false = tidak ada penyedia email; pemanggil menyalin tautan manual. */
export interface Mailer {
  readonly enabled: boolean
  send(message: MailMessage): Promise<void>
}
