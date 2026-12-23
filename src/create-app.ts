import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'
import { Elysia } from 'elysia'
import { join } from 'node:path'
import type { Container } from './container'
import { authRoutes } from './modules/auth/presentation/auth.routes'
import { configRoutes } from './modules/auth/presentation/config.routes'
import { employeeSessionsRoutes } from './modules/employee-sessions/presentation/employee-sessions.routes'
import { dashboardRoutes } from './modules/dashboard/presentation/dashboard.routes'
import { discountsRoutes } from './modules/discounts/presentation/discounts.routes'
import { devicesRoutes } from './modules/devices/presentation/devices.routes'
import { employeesRoutes } from './modules/employees/presentation/employees.routes'
import { membersRoutes } from './modules/members/presentation/members.routes'
import { menuRoutes } from './modules/menu/presentation/menu.routes'
import { ordersRoutes } from './modules/orders/presentation/orders.routes'
import { settingsRoutes } from './modules/settings/presentation/settings.routes'
import { tablesRoutes } from './modules/tables/presentation/tables.routes'
import { syncRoutes } from './modules/sync/presentation/sync.routes'
import { attendanceRoutes } from './modules/attendance/presentation/attendance.routes'
import { cashRoutes } from './modules/cash/presentation/cash.routes'
import { billsRoutes } from './modules/bills/presentation/bills.routes'
import { savedOrdersRoutes } from './modules/saved-orders/presentation/saved-orders.routes'
import { reportsRoutes } from './modules/reports/presentation/reports.routes'
import { taxesRoutes } from './modules/taxes/presentation/taxes.routes'
import { invitationAdminRoutes, invitationPublicRoutes } from './modules/invitations/presentation/invitations.routes'
import { onboardingRoutes } from './modules/onboarding/presentation/onboarding.routes'
import { syncPayloadSchemas } from './modules/sync/presentation/sync.schemas'
import { authPlugin } from './presentation/http/plugins/auth'
import { errorHandler } from './presentation/http/plugins/error-handler'

export const buildApp = (c: Container) => {
  const auth = authPlugin({ accessTokens: c.accessTokens, devices: c.devices })

  const api = new Elysia({ prefix: '/api/v1' })
    .use(configRoutes(c.auth))
    .use(authRoutes(auth, c.auth))
    .use(invitationPublicRoutes(c.invitations))
    .use(invitationAdminRoutes(auth, c.invitations))
    .use(onboardingRoutes(auth, c.onboarding))
    .use(devicesRoutes(auth, c.devices))
    .use(employeesRoutes(auth, c.employees))
    .use(employeeSessionsRoutes(auth, c.employeeSessions))
    .use(menuRoutes(auth, c.menu))
    .use(tablesRoutes(auth, c.tables))
    .use(discountsRoutes(auth, c.discounts))
    .use(membersRoutes(auth, c.members))
    .use(settingsRoutes(auth, c.settings))
    .use(syncRoutes(auth, c.sync, c.devices))
    .use(ordersRoutes(auth, c.orders))
    .use(dashboardRoutes(auth, c.dashboard))
    .use(taxesRoutes(auth, c.taxes))
    .use(reportsRoutes(auth, c.reports))
    .use(attendanceRoutes(auth, c.attendance))
    .use(cashRoutes(auth, c.cash))
    .use(savedOrdersRoutes(auth, c.savedOrders))
    .use(billsRoutes(auth, c.bills))

  return new Elysia()
    .use(errorHandler)
    .use(cors({ origin: c.config.corsOrigins, allowedHeaders: ['Content-Type', 'Authorization'] }))
    .use(
      swagger({
        path: '/docs',
        // Scalar dengan tema ElysiaJS (bawaan @elysiajs/swagger), sama seperti dokumentasi Elysia.
        provider: 'scalar',
        scalarConfig: { layout: 'modern', defaultHttpClient: { targetKey: 'javascript', clientKey: 'fetch' } },
        exclude: ['/docs', '/docs/json', '/health', /^\/uploads/],
        documentation: {
          info: {
            title: 'Laris API',
            version: '1.1.0',
            description: [
              'Backend aplikasi kasir Laris (kafe/restoran, PWA offline first). Semua path diawali `/api/v1`.',
              '',
              '**Dua jenis akses**',
              '- Dashboard/pemilik: `Authorization: Bearer <accessToken>` dari `/auth/login`.',
              '- Perangkat kasir: `Authorization: Device <deviceToken>` dari `POST /devices`. Hanya untuk `/sync/*`.',
              '',
              '**Alur perangkat**: pemilik masuk → daftarkan perangkat → `GET /sync/pull` (menu, karyawan + hash PIN, pengaturan, pajak) → karyawan masuk dengan PIN (dicek offline) → bila online, klaim sesi karyawan `POST /employee-sessions` → semua kejadian kasir masuk antrean dan dikirim lewat `POST /sync/push`.',
              '',
              '**Dua lapis sesi**: (1) sesi akun kafe = perangkat terdaftar, maksimal 5 perangkat aktif per akun; (2) sesi karyawan lewat PIN, maksimal 5 karyawan aktif per akun, dan satu karyawan hanya boleh aktif di satu perangkat (lihat tag Sesi karyawan).',
              '',
              '**Envelope**: sukses `{ data }`, gagal `{ error: { code, message, details? } }`. Uang selalu rupiah bilangan bulat. Waktu ISO 8601. Tanggal laporan = hari bisnis zona outlet yang berakhir pukul 04.00.',
            ].join('\n'),
          },
          tags: [
            { name: 'Auth', description: 'Akun pemilik: daftar kafe, masuk, perbarui token.' },
            { name: 'Undangan', description: 'Akun kafe baru hanya lewat undangan: admin platform (env `PLATFORM_ADMIN_EMAILS`) menambahkan email, penerima membuka tautan `/undangan/<token>` dan membuat akunnya.' },
            { name: 'Onboarding', description: 'Persiapan akun baru setelah daftar: PIN pemilik, status langkah, tandai selesai.' },
            { name: 'Perangkat', description: 'Perangkat terdaftar = sesi akun kafe. Maksimal 5 perangkat aktif per akun.' },
            { name: 'Sesi karyawan', description: 'Sesi user/karyawan (PIN) per perangkat. Satu karyawan hanya aktif di satu perangkat.' },
            { name: 'Sinkronisasi', description: 'Jalur perangkat kasir: tarik master data, kirim antrean outbox.' },
            { name: 'Dashboard', description: 'Ringkasan penjualan.' },
            { name: 'Laporan', description: 'Penjualan per produk, kategori, dan karyawan dari semua perangkat.' },
            { name: 'Transaksi', description: 'Daftar dan detail order, batal, refund.' },
            { name: 'Rekap kas', description: 'Shift, modal awal, kas masuk/keluar, tutup kas.' },
            { name: 'Absensi', description: 'Absen masuk dan pulang karyawan.' },
            { name: 'Pesanan tersimpan', description: 'Keranjang yang ditahan kasir. Bukan open bill: tetap bayar di depan.' },
            { name: 'Open bill', description: 'Opsional (`openBillOn` di /settings/payment). Pesanan dibuka dulu, bisa ditambah dari perangkat mana pun, dibayar di akhir.' },
            { name: 'Menu', description: 'Kategori, menu, harga ojol, add-on khusus dan add-on bersama.' },
            { name: 'Diskon', description: 'Diskon item atau pesanan, persen atau nominal, bisa khusus member.' },
            { name: 'Pajak', description: 'Pajak dan service per produk, termasuk/di luar harga; laporan pajak.' },
            { name: 'Member', description: 'Member pelanggan opsional dan poin.' },
            { name: 'Meja', description: 'Meja dine-in.' },
            { name: 'Karyawan', description: 'Karyawan (user), peran, dan PIN. Maksimal 5 aktif per akun.' },
            { name: 'Pengaturan', description: 'Struk, metode bayar, profil outlet.' },
          ],
          components: {
            securitySchemes: {
              bearer: { type: 'http', scheme: 'bearer', description: 'Access token pemilik dari /auth/login' },
              device: { type: 'apiKey', in: 'header', name: 'Authorization', description: 'Isi dengan `Device <deviceToken>`' },
            },
            // Payload per tipe entri /sync/push, agar terbaca di dokumentasi.
            schemas: syncPayloadSchemas as unknown as Record<string, never>,
          },
        },
      }),
    )
    .get('/health', () => ({ ok: true }))
    .get('/uploads/*', ({ params, set }) => {
      const rel = params['*']
      if (rel.includes('..')) {
        set.status = 400
        return 'bad path'
      }
      return Bun.file(join(c.config.uploadDir, rel))
    })
    .use(api)
}

export type App = ReturnType<typeof buildApp>
