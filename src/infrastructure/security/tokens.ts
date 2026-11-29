import { jwtVerify, SignJWT } from 'jose'
import type {
  AccessTokenClaims,
  AccessTokenService,
  OpaqueTokenService,
} from '../../shared/application/ports'

export class JoseAccessTokenService implements AccessTokenService {
  private readonly key: Uint8Array
  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret)
  }

  sign(claims: AccessTokenClaims) {
    return new SignJWT({ tid: claims.tenantId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.ownerId)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key)
  }

  async verify(token: string): Promise<AccessTokenClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] })
      if (typeof payload.sub !== 'string' || typeof payload.tid !== 'string') return null
      return { ownerId: payload.sub, tenantId: payload.tid }
    } catch {
      return null
    }
  }
}

export class Sha256OpaqueTokenService implements OpaqueTokenService {
  generate() {
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
    return { token, hash: this.hash(token) }
  }
  hash(token: string) {
    return new Bun.CryptoHasher('sha256').update(token).digest('hex')
  }
}
