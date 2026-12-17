/**
 * Entrypoint serverless (Vercel, preset Elysia + runtime Bun).
 * Vercel memanggil app yang di-export default; tidak memakai .listen().
 * Untuk server biasa (Docker/VPS) tetap pakai src/main.ts.
 */
import { buildApp } from './app'
import { loadConfig } from './config/env'
import { buildContainer } from './container'
import { createDatabase } from './infrastructure/db/client'

const config = loadConfig()
const { db } = createDatabase(config.databaseUrl)

export default buildApp(buildContainer(config, db))
