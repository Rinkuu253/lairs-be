import type { SyncEntryRecord } from '../../sync/application/ports'
import type { SavedOrder, SavedOrderStatus } from '../domain/saved-order'

export interface SavedOrderRepository {
  findById(tenantId: string, id: string): Promise<SavedOrder | null>
  insert(entry: SyncEntryRecord, s: SavedOrder): Promise<void>
  close(entry: SyncEntryRecord, tenantId: string, id: string, status: Exclude<SavedOrderStatus, 'open'>, closedAt: Date): Promise<void>
  changedSince(tenantId: string, since: Date | null): Promise<SavedOrder[]>
  list(tenantId: string, status?: SavedOrderStatus): Promise<SavedOrder[]>
}
