import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { loadConfig } from '../../config/env'
import postgres from 'postgres'
import { createDatabase } from './client'

/**
 * Buat database tujuan bila belum ada (mis. Postgres baru di Coolify yang baru punya db "postgres").
 * Konek ke db "postgres" memakai user yang sama; butuh hak CREATEDB. Gagal = hanya peringatan.
 */
export const ensureDatabase = async (url: string) => {
  const target = new URL(url)
  const name = decodeURIComponent(target.pathname.replace(/^\//, ''))
  if (!name || name === 'postgres') return
  const admin = new URL(url)
  admin.pathname = '/postgres'
  const sql = postgres(admin.toString(), { max: 1, connect_timeout: 10, onnotice: () => {} })
  try {
    const rows = await sql`select 1 from pg_database where datname = ${name}`
    if (rows.length === 0) {
      await sql.unsafe(`create database "${name.replace(/"/g, '""')}"`)
      console.log(`Database "${name}" belum ada, sudah dibuat`)
    }
  } catch (err) {
    console.warn(`Tidak bisa memastikan database "${name}" ada (lanjut migrasi):`, (err as Error).message)
  } finally {
    await sql.end()
  }
}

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
    await ensureDatabase(url)
    await runMigrations(url)
    console.log('Migrasi selesai')
  } catch (err) {
    console.error(`Migrasi GAGAL ke ${host}:`, err)
    process.exit(1)
  }
}
