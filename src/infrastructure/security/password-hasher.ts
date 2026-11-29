import type { PasswordHasher } from '../../shared/application/ports'

export class BunPasswordHasher implements PasswordHasher {
  hash(plain: string) {
    return Bun.password.hash(plain, { algorithm: 'argon2id' })
  }
  verify(plain: string, hash: string) {
    return Bun.password.verify(plain, hash)
  }
}
