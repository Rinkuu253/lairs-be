import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'
import { Elysia } from 'elysia'
import { join } from 'node:path'
import type { Container } from './container'
import { authRoutes } from './modules/auth/presentation/auth.routes'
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
import { authPlugin } from './presentation/http/plugins/auth'
import { errorHandler } from './presentation/http/plugins/error-handler'

export const buildApp = (c: Container) => {
  const auth = authPlugin({ accessTokens: c.accessTokens, devices: c.devices })

  const api = new Elysia({ prefix: '/api/v1' })
    .use(authRoutes(auth, c.auth))
    .use(devicesRoutes(auth, c.devices))
    .use(employeesRoutes(auth, c.employees))
    .use(menuRoutes(auth, c.menu))
    .use(tablesRoutes(auth, c.tables))
    .use(discountsRoutes(auth, c.discounts))
    .use(membersRoutes(auth, c.members))
    .use(settingsRoutes(auth, c.settings))
    .use(syncRoutes(auth, c.sync, c.devices))
    .use(ordersRoutes(auth, c.orders))
    .use(dashboardRoutes(auth, c.dashboard))

  return new Elysia()
    .use(errorHandler)
    .use(cors({ origin: c.config.corsOrigins, allowedHeaders: ['Content-Type', 'Authorization'] }))
    .use(
      swagger({
        path: '/docs',
        documentation: {
          info: { title: 'Laris API', version: '1.0.0', description: 'Backend aplikasi kasir Laris' },
          components: {
            securitySchemes: {
              bearer: { type: 'http', scheme: 'bearer', description: 'Token pemilik' },
              device: { type: 'apiKey', in: 'header', name: 'Authorization', description: 'Device <deviceToken>' },
            },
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
