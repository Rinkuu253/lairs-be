import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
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
      response: { 201: Envelope(t.Object({ device: Device, deviceToken: t.String() })), ...Errors(400, 401, 409) },
      detail: { summary: 'Daftarkan perangkat kasir', description: 'Dipanggil sekali setelah pemilik masuk di perangkat. `deviceToken` hanya tampil di respons ini; simpan di perangkat dan kirim sebagai `Authorization: Device <token>`. Perangkat terdaftar = sesi akun kafe di perangkat itu. Maksimal 5 perangkat aktif per akun: perangkat keenam ditolak `409 DEVICE_LIMIT_REACHED` dengan `details.devices` (daftar perangkat aktif, untuk dipilih dan dicabut) dan `details.limit`; kode kembar `409 DEVICE_CODE_TAKEN`.' },
    })
    .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Device)), ...Errors(401) },
      detail: { summary: 'Daftar perangkat kasir', description: 'Untuk halaman Perangkat kasir, dengan waktu sinkron terakhir.' },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.revoke(owner.tenantId, params.id)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Cabut perangkat', description: 'deviceToken tidak berlaku lagi dan sesi karyawan di perangkat itu berakhir (`device_revoked`). Setelah dicabut, slot perangkat bebas untuk perangkat baru.' },
    })
