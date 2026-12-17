import { buildApp } from './create-app'
import { loadConfig } from './config/env'
import { buildContainer } from './container'
import { createDatabase } from './infrastructure/db/client'

const config = loadConfig()
const { db } = createDatabase(config.databaseUrl)
const app = buildApp(buildContainer(config, db)).listen(config.port)

console.log(`Laris API jalan di http://localhost:${app.server?.port} (dokumentasi: /docs)`)
