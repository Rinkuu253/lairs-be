import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { loadConfig } from '../../config/env'
import { createDatabase } from './client'

export const runMigrations = async (url: string) => {
  const { db, close } = createDatabase(url)
  await migrate(db, { migrationsFolder: new URL('../../../drizzle', import.meta.url).pathname })
  await close()
}

if (import.meta.main) {
  const url = loadConfig().databaseUrl
  const host = (() => {
    try {
      const u = new URL(url)
      return `${u.hostname}:${u.port || 5432}`
    } catch {
      return '(DATABASE_URL tidak valid)'
    }
  })()
  console.log(`Migrasi dimulai ke ${host}`)
  try {
    await runMigrations(url)
    console.log('Migrasi selesai')
  } catch (err) {
    console.error(`Migrasi GAGAL ke ${host}:`, err)
    process.exit(1)
  }
}
