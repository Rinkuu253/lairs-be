import { Elysia } from 'elysia'
import type { AccessTokenService } from '../../../shared/application/ports'
import { unauthorized } from '../../../shared/domain/errors'
import type { DevicesService } from '../../../modules/devices/application/devices.service'

const parse = (header: string | undefined, scheme: 'Bearer' | 'Device') => {
  if (!header) return null
  const [s, token] = header.split(' ')
  return s === scheme && token ? token : null
}

/**
 * Dua jenis akses:
 * - `owner: true`  -> Authorization: Bearer <accessToken> (pemilik/dashboard)
 * - `device: true` -> Authorization: Device <deviceToken> (perangkat kasir)
 */
export const authPlugin = (deps: { accessTokens: AccessTokenService; devices: DevicesService }) =>
  new Elysia({ name: 'auth' }).macro({
    owner: {
      async resolve({ headers }) {
        const token = parse(headers.authorization, 'Bearer')
        const claims = token ? await deps.accessTokens.verify(token) : null
        if (!claims) throw unauthorized()
        return { owner: claims }
      },
      detail: { security: [{ bearer: [] }] },
    },
    device: {
      async resolve({ headers }) {
        const token = parse(headers.authorization, 'Device')
        if (!token) throw unauthorized('Header "Authorization: Device <token>" wajib')
        return { device: await deps.devices.authenticate(token) }
      },
      detail: { security: [{ device: [] }] },
    },
  })
