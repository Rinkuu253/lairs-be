import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { loadConfig } from '../../config/env'
import { createDatabase } from './client'

export const runMigrations = async (url: string) => {
  const { db, close } = createDatabase(url)
  await migrate(db, { migrationsFolder: new URL('../../../drizzle', import.meta.url).pathname })
  await close()
}

if (import.meta.main) {
  await runMigrations(loadConfig().databaseUrl)
  console.log('Migrasi selesai')
}
