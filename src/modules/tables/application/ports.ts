import type { DiningTable } from '../domain/table'

export interface TableRepository {
  list(tenantId: string): Promise<DiningTable[]>
  /** Meja hidup (belum dihapus) dengan nama sama, tanpa beda huruf besar. */
  findByName(tenantId: string, name: string): Promise<DiningTable | null>
  changedSince(tenantId: string, since: Date | null): Promise<DiningTable[]>
  insert(t: DiningTable): Promise<DiningTable>
  update(tenantId: string, id: string, patch: Partial<DiningTable>): Promise<DiningTable | null>
}
