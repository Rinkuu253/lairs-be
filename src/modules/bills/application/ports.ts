import type { SyncEntryRecord } from '../../sync/application/ports'
import type { Bill, BillStatus } from '../domain/bill'

export interface BillRepository {
  findById(tenantId: string, id: string): Promise<Bill | null>
  /**
   * Buat bill bila belum ada, kunci barisnya, lalu simpan hasil `change` bersama sync_entries dalam satu
   * transaksi. Dua perangkat yang mengirim bersamaan diproses bergantian.
   */
  upsert(entry: SyncEntryRecord, initial: Bill, change: (current: Bill) => Bill): Promise<void>
  changedSince(tenantId: string, since: Date | null): Promise<Bill[]>
  list(tenantId: string, status?: BillStatus): Promise<Bill[]>
}
