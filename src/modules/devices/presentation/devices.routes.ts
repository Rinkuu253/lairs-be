import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, ok, OkSchema } from '../../../presentation/http/response'
import type { DevicesService } from '../application/devices.service'
import { DEVICE_CODE_PATTERN } from '../domain/device'

const Device = t.Object({
  id: t.String(),
  name: t.String(),
  code: t.String(),
  lastSyncAt: t.Nullable(t.String()),
  createdAt: t.String(),
})

export const devicesRoutes = (auth: ReturnType<typeof authPlugin>, svc: DevicesService) =>
  new Elysia({ prefix: '/devices', tags: ['Perangkat'] })
    .use(auth)
    .post('/', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.register(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 60 }),
        code: t.String({ pattern: DEVICE_CODE_PATTERN, description: '2-6 huruf kapital/angka, mis. KSR1' }),
      }),
      response: { 201: Envelope(t.Object({ device: Device, deviceToken: t.String() })) },
      detail: { summary: 'Daftarkan perangkat kasir; deviceToken hanya ditampilkan sekali' },
    })
    .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Device)) },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.revoke(owner.tenantId, params.id)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(OkSchema) },
      detail: { summary: 'Cabut perangkat (deviceToken tidak berlaku lagi)' },
    })
