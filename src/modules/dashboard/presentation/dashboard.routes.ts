import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { Errors, ok } from '../../../presentation/http/response'
import type { DashboardService } from '../application/dashboard.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis' })

export const dashboardRoutes = (auth: ReturnType<typeof authPlugin>, svc: DashboardService) =>
  new Elysia({ prefix: '/dashboard', tags: ['Dashboard'] })
    .use(auth)
    .get('/summary', async ({ owner, query }) => ok(await svc.summary(owner.tenantId, query.from, query.to)), {
      owner: true,
      query: t.Object({ from: DateOnly, to: DateOnly }),
      response: { ...Errors(400, 401, 422) },
      detail: { summary: 'Ringkasan penjualan', description: 'Untuk halaman Ringkasan. Omzet = total order lunas yang tidak dibatalkan dikurangi refund, termasuk service tetapi tidak termasuk pajak. Hari bisnis zona outlet, berakhir 04.00. Rentang maksimal 366 hari.' },
    })
