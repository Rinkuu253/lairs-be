import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { EmployeesService } from '../application/employees.service'
import { PIN_PATTERN } from '../domain/employee'

const Role = t.Union([t.Literal('kasir'), t.Literal('supervisor'), t.Literal('pemilik')])
const Employee = t.Object({
  id: t.String(),
  name: t.String(),
  role: Role,
  active: t.Boolean(),
  updatedAt: t.String(),
})
const Pin = t.String({ pattern: PIN_PATTERN, description: 'PIN 6 digit; server hanya menyimpan hash' })

export const employeesRoutes = (auth: ReturnType<typeof authPlugin>, svc: EmployeesService) =>
  new Elysia({ prefix: '/employees', tags: ['Karyawan'] })
    .use(auth)
    .get('/', async ({ owner }) => ok(await svc.list(owner.tenantId)), {
      owner: true,
      response: { 200: Envelope(t.Array(Employee)), ...Errors(401) },
      detail: { summary: 'Daftar karyawan', description: 'Tanpa hash PIN. Hash PIN hanya dikirim ke perangkat lewat `/sync/pull` agar PIN bisa dicek offline.' },
    })
    .post('/', async ({ owner, body, set }) => {
      set.status = 201
      return ok(await svc.create(owner.tenantId, body))
    }, {
      owner: true,
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 60 }), role: Role, pin: Pin }),
      response: { 201: Envelope(Employee), ...Errors(400, 401, 409) },
      detail: { summary: 'Tambah karyawan dengan PIN', description: 'PIN polos 6 digit; server menyimpan hash PBKDF2 + salt. Peran: kasir, supervisor, pemilik. Maksimal 5 karyawan aktif per akun: lebih dari itu ditolak `409 EMPLOYEE_LIMIT_REACHED` (nonaktifkan yang lama dulu).' },
    })
    .patch('/:id', async ({ owner, params, body }) => ok(await svc.update(owner.tenantId, params.id, body)), {
      owner: true,
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1, maxLength: 60 })),
        role: t.Optional(Role),
        pin: t.Optional(Pin),
        active: t.Optional(t.Boolean()),
      }),
      response: { 200: Envelope(Employee), ...Errors(400, 401, 404, 409) },
      detail: { summary: 'Ubah karyawan', description: 'Ubah nama, peran, PIN, atau nonaktifkan (`active: false`). Karyawan tidak dihapus agar riwayat transaksi tetap menunjuk ke orangnya. Mengaktifkan lagi saat sudah 5 karyawan aktif ditolak `409 EMPLOYEE_LIMIT_REACHED`. Karyawan yang dinonaktifkan saat sedang masuk dikeluarkan dari perangkatnya di heartbeat berikutnya.' },
    })
