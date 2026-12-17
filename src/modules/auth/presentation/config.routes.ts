import { Elysia, t } from 'elysia'
import { Envelope } from '../../../presentation/http/response'
import { EMPLOYEE_SESSION_STALE_MS, MAX_ACTIVE_DEVICES, MAX_ACTIVE_EMPLOYEES } from '../../../shared/domain/limits'
import type { AuthService } from '../application/auth.service'

const PublicConfig = t.Object({
  allowRegister: t.Boolean({ description: 'false = sembunyikan "Daftarkan kafe"; `POST /auth/register` menolak 403 REGISTRATION_CLOSED' }),
  limits: t.Object({
    devices: t.Integer({ description: 'Perangkat aktif maksimal per akun kafe' }),
    employees: t.Integer({ description: 'User/karyawan aktif maksimal per akun kafe' }),
    employeeSessionStaleMinutes: t.Integer({ description: 'Sesi karyawan tanpa heartbeat selama ini dianggap kedaluwarsa' }),
  }),
})

/** Konfigurasi publik, dibaca halaman masuk sebelum login. */
export const configRoutes = (svc: AuthService) =>
  new Elysia({ tags: ['Auth'] }).get(
    '/config',
    () => ({
      data: {
        ...svc.publicConfig(),
        limits: {
          devices: MAX_ACTIVE_DEVICES,
          employees: MAX_ACTIVE_EMPLOYEES,
          employeeSessionStaleMinutes: EMPLOYEE_SESSION_STALE_MS / 60_000,
        },
      },
    }),
    {
      response: { 200: Envelope(PublicConfig) },
      detail: {
        summary: 'Konfigurasi publik aplikasi',
        description: 'Tanpa login. Apakah pendaftaran akun kafe baru dibuka (env `ALLOW_REGISTER`), dan batas per akun: perangkat aktif dan user/karyawan aktif.',
      },
    },
  )
