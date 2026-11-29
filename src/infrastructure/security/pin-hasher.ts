import type { PinHash, PinHasher } from '../../shared/application/ports'

/**
 * PIN di-hash dengan PBKDF2-SHA256, 100000 iterasi, 32 byte, salt 16 byte.
 * Formatnya sengaja sama dengan WebCrypto di browser supaya perangkat kasir
 * bisa memverifikasi PIN saat offline:
 *   pinHash = hex(PBKDF2-SHA256(pin, hexToBytes(pinSalt), 100000, 32 byte))
 */
export const PIN_ITERATIONS = 100_000

const toHex = (buf: ArrayBuffer | Uint8Array) =>
  Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString('hex')

export const derivePinHash = async (pin: string, saltHex: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(saltHex, 'hex'), iterations: PIN_ITERATIONS },
    key,
    256,
  )
  return toHex(bits)
}

export class Pbkdf2PinHasher implements PinHasher {
  async hash(pin: string): Promise<PinHash> {
    const pinSalt = toHex(crypto.getRandomValues(new Uint8Array(16)))
    return { pinSalt, pinHash: await derivePinHash(pin, pinSalt) }
  }
  async verify(pin: string, stored: PinHash) {
    return (await derivePinHash(pin, stored.pinSalt)) === stored.pinHash
  }
}
