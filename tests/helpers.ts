import { sql } from 'drizzle-orm'
import { buildApp } from '../src/create-app'
import { loadConfig } from '../src/config/env'
import { buildContainer } from '../src/container'
import { createDatabase } from '../src/infrastructure/db/client'
import { runMigrations } from '../src/infrastructure/db/migrate'

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://laris:laris@localhost:5432/laris_test'

/** DB uji dikosongkan dan dimigrasi ulang, lalu app dibangun di atasnya. */
export const setupApp = async () => {
  const { db, close } = createDatabase(TEST_DB)
  await db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`)
  await runMigrations(TEST_DB)
  // Tes lama mendaftar lewat /auth/register; produksi bawaan tertutup (undangan).
  const config = { ...loadConfig(), databaseUrl: TEST_DB, uploadDir: `/tmp/laris-test-uploads-${process.pid}`, allowRegister: true }
  const app = buildApp(buildContainer(config, db))
  const call = makeCaller(app)
  /** App kedua di DB yang sama dengan konfigurasi lain (mis. ALLOW_REGISTER=false), tanpa mengosongkan DB. */
  const withConfig = (overrides: Partial<typeof config>) => makeCaller(buildApp(buildContainer({ ...config, ...overrides }, db)))

  return { app, db, call, withConfig, close }
}

const makeCaller = (app: ReturnType<typeof buildApp>) => {

  const call = async (method: string, path: string, opts: { body?: unknown; token?: string; device?: string; form?: FormData } = {}) => {
    const headers: Record<string, string> = {}
    if (opts.body !== undefined) headers['content-type'] = 'application/json'
    if (opts.token) headers.authorization = `Bearer ${opts.token}`
    if (opts.device) headers.authorization = `Device ${opts.device}`
    const res = await app.handle(
      new Request(`http://test${path}`, {
        method,
        headers,
        body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      }),
    )
    const text = await res.text()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let json: any = null
    try {
      json = JSON.parse(text)
    } catch {
      json = text
    }
    return { status: res.status, json }
  }
  return call
}

export const uuid = () => Bun.randomUUIDv7()
