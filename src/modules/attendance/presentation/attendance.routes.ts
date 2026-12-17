import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Envelope, Errors, ok } from '../../../presentation/http/response'
import type { AttendanceService } from '../application/attendance.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis', examples: ['2026-12-17'] })

const AttendanceReport = t.Object({
  from: t.String(),
  to: t.String(),
  items: t.Array(
    t.Object({
      id: t.String({ format: 'uuid' }),
      employeeId: t.String({ format: 'uuid' }),
      employeeName: t.String(),
      role: t.String({ examples: ['kasir'] }),
      deviceCode: t.String({ examples: ['KSR1'] }),
      businessDate: t.String({ examples: ['2026-12-17'] }),
      clockInAt: t.String({ format: 'date-time' }),
      clockOutAt: t.Nullable(t.String({ format: 'date-time' }), { description: 'null = belum absen pulang' }),
      durationSec: t.Integer({ description: '0 bila belum absen pulang' }),
    }),
  ),
  summary: t.Array(
    t.Object({
      employeeId: t.String(),
      employeeName: t.String(),
      role: t.String(),
      days: t.Integer({ description: 'Jumlah hari bisnis hadir' }),
      sessions: t.Integer(),
      totalSec: t.Integer(),
      open: t.Integer({ description: 'Sesi yang belum absen pulang' }),
    }),
  ),
})

export const attendanceRoutes = (auth: ReturnType<typeof authPlugin>, svc: AttendanceService) =>
  new Elysia({ prefix: '/attendances', tags: ['Absensi'] })
    .use(auth)
    .get('/', async ({ owner, query }) => ok(await svc.list(owner.tenantId, query)), {
      owner: true,
      query: t.Object({ from: DateOnly, to: DateOnly, employeeId: t.Optional(t.String({ format: 'uuid' })) }),
      response: { 200: Envelope(AttendanceReport), ...Errors(400, 401, 422) },
      detail: {
        summary: 'Laporan absensi',
        description:
          'Sesi absen masuk/pulang per karyawan beserta durasi dan ringkasan per karyawan. Data ditulis perangkat lewat entri `attendance.clock_in` dan `attendance.clock_out` di `/sync/push`.',
      },
    })
