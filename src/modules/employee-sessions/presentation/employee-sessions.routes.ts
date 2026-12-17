import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok, OkSchema } from '../../../presentation/http/response'
import type { EmployeeSessionsService } from '../application/employee-sessions.service'

const DeviceRef = t.Object({ id: t.String(), name: t.String(), code: t.String() })
export const EmployeeSession = t.Object(
  {
    id: t.String(),
    employeeId: t.String(),
    employeeName: t.String(),
    device: DeviceRef,
    startedAt: t.String({ description: 'Waktu PIN dimasukkan di perangkat' }),
    lastSeenAt: t.String({ description: 'Heartbeat terakhir' }),
    active: t.Boolean(),
    endedAt: t.Nullable(t.String()),
    endReason: t.Nullable(
      t.Union(
        [
          t.Literal('logout'),
          t.Literal('taken_over'),
          t.Literal('ended_by_owner'),
          t.Literal('device_revoked'),
          t.Literal('employee_disabled'),
          t.Literal('expired'),
        ],
        { description: 'logout: keluar/kunci atau diganti karyawan lain di perangkat yang sama; taken_over: karyawan yang sama masuk di perangkat lain (lihat endedBy); ended_by_owner: dikeluarkan pemilik; device_revoked; employee_disabled; expired: tanpa heartbeat 12 jam' },
      ),
    ),
    endedBy: t.Nullable(DeviceRef),
  },
  { title: 'EmployeeSession' },
)

export const employeeSessionsRoutes = (auth: ReturnType<typeof authPlugin>, svc: EmployeeSessionsService) =>
  new Elysia({ prefix: '/employee-sessions', tags: ['Sesi karyawan'] })
    .use(auth)
    .post('/', async ({ device, body, set }) => {
      set.status = 201
      return ok(await svc.start(device, body))
    }, {
      device: true,
      body: t.Object({
        employeeId: t.String({ format: 'uuid' }),
        startedAt: t.Optional(t.String({ format: 'date-time', description: 'Waktu PIN dimasukkan. Isi bila login terjadi saat offline dan baru diklaim sekarang.' })),
        force: t.Optional(t.Boolean({ description: 'true = ambil alih: sesi karyawan ini di perangkat lain diakhiri (`taken_over`).' })),
      }),
      response: { 201: Envelope(EmployeeSession), ...Errors(400, 401, 403, 404, 409) },
      detail: {
        summary: 'Mulai sesi karyawan (setelah PIN benar)',
        description: [
          'PIN tetap dicek di perangkat (offline). Endpoint ini hanya mengklaim "karyawan ini sedang bertugas di perangkat ini".',
          '',
          '- Karyawan masih aktif di perangkat lain → `409 EMPLOYEE_SESSION_ACTIVE`, `details.session` berisi perangkat dan waktu mulainya. Tampilkan konfirmasi, lalu ulangi dengan `force: true` untuk mengambil alih.',
          '- Sesi lama tanpa heartbeat lebih dari 12 jam dianggap kedaluwarsa dan langsung diganti tanpa 409.',
          '- Karyawan lain yang masih aktif di perangkat ini otomatis diakhiri (`logout`).',
          '- Karyawan nonaktif → `403 EMPLOYEE_INACTIVE`.',
          '',
          'Login offline: perangkat menyimpan klaim tertunda dan mengirimnya saat online dengan `startedAt` = waktu PIN, tanpa `force`. Bila 409 dan `details.session.startedAt` lebih baru dari `startedAt` lokal, perangkat ini yang kalah (kunci layar); bila lebih lama, ulangi dengan `force: true` (login terakhir menang).',
        ].join('\n'),
      },
    })
    .post('/:id/heartbeat', async ({ device, params }) => ok(await svc.heartbeat(device, params.id)), {
      device: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(EmployeeSession), ...Errors(401, 404) },
      detail: {
        summary: 'Heartbeat sesi karyawan',
        description: 'Dikirim perangkat setiap siklus sinkron (±30 detik) selama karyawan masuk. Bila `active` false, perangkat mengunci layar kasir dan menampilkan alasan (`endReason`, `endedBy`). Sesi milik perangkat lain → 404.',
      },
    })
    .post('/:id/end', async ({ device, params }) => ok(await svc.end(device, params.id)), {
      device: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Akhiri sesi karyawan', description: 'Saat karyawan keluar atau mengunci layar. Idempoten.' },
    })
    .get('/', async ({ owner }) => ok(await svc.listActive(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(EmployeeSession)), ...Errors(401) },
      detail: { summary: 'Karyawan yang sedang masuk', description: 'Untuk dashboard: sesi aktif per karyawan beserta perangkatnya. Sesi kedaluwarsa (tanpa heartbeat 12 jam) tidak ikut.' },
    })
    .delete('/:id', async ({ owner, params }) => ok(await svc.endByOwner(owner.tenantId, params.id)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Envelope(OkSchema), ...Errors(401, 404) },
      detail: { summary: 'Keluarkan karyawan dari perangkat', description: 'Pemilik mengakhiri sesi (`ended_by_owner`). Perangkat itu mengunci layar di heartbeat berikutnya.' },
    })
