import { Elysia, t } from 'elysia'
import type { authPlugin } from '../../../presentation/http/plugins/auth'
import { ok } from '../../../presentation/http/response'
import type { DashboardService } from '../application/dashboard.service'

const DateOnly = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD, hari bisnis' })

export const dashboardRoutes = (auth: ReturnType<typeof authPlugin>, svc: DashboardService) =>
  new Elysia({ prefix: '/dashboard', tags: ['Dashboard'] })
    .use(auth)
    .get('/summary', async ({ owner, query }) => ok(await svc.summary(owner.tenantId, query.from, query.to)), {
      owner: true,
      query: t.Object({ from: DateOnly, to: DateOnly }),
      detail: { summary: 'Ringkasan penjualan untuk rentang hari bisnis (maks 90 hari)' },
    })
