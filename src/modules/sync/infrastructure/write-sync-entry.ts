import { and, eq } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { syncEntries } from '../../../infrastructure/db/schema'
import type { SyncEntryRecord } from '../application/ports'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

/**
 * Catat entri outbox. Catatan `rejected` boleh ditimpa hasil pengiriman ulang; catatan lain tidak.
 * Mengembalikan false bila entri itu sudah pernah diterima.
 */
export const upsertSyncEntry = async (db: Database | Tx, entry: SyncEntryRecord): Promise<boolean> => {
  const rows = await db
    .insert(syncEntries)
    .values(entry)
    .onConflictDoUpdate({
      target: syncEntries.id,
      set: { deviceId: entry.deviceId, status: entry.status, reason: entry.reason, receivedAt: new Date() },
      setWhere: and(eq(syncEntries.tenantId, entry.tenantId), eq(syncEntries.status, 'rejected')),
    })
    .returning({ id: syncEntries.id })
  return rows.length > 0
}

/** Kode sama dengan unique violation Postgres, supaya SyncService menanganinya sebagai kiriman bersamaan. */
class SyncEntryTakenError extends Error {
  readonly code = '23505'
}

/** Untuk dipakai di dalam transaksi penulisan data: entri yang sudah diterima membatalkan transaksi. */
export const writeSyncEntry = async (tx: Tx, entry: SyncEntryRecord): Promise<void> => {
  if (!(await upsertSyncEntry(tx, entry))) throw new SyncEntryTakenError(`Entri ${entry.id} sudah diterima`)
}
