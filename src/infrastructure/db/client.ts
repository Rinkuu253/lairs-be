import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

export type Database = PostgresJsDatabase<typeof schema>

export const createDatabase = (url: string) => {
  // Pooler mode transaksi (mis. Supabase port 6543) tidak mendukung prepared statement.
  const transactionPooler = /:6543\//.test(url) || process.env.DATABASE_PREPARE === 'false'
  const sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    prepare: !transactionPooler,
    // Serverless: tutup koneksi menganggur (detik), agar tidak menumpuk di pooler. 0 = tidak pernah.
    idle_timeout: Number(process.env.DATABASE_IDLE_TIMEOUT ?? 0) || undefined,
    // Gagal cepat bila host DB salah/tak terjangkau, agar error terlihat di log.
    connect_timeout: Number(process.env.DATABASE_CONNECT_TIMEOUT ?? 10),
    onnotice: () => {},
  })
  const db = drizzle(sql, { schema, casing: 'snake_case' })
  return { db, close: () => sql.end() }
}
