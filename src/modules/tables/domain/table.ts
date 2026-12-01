/** Meja dine-in. Dipilih kasir saat pesanan "Makan di sini"; nama disalin ke order.table. */
export interface DiningTable {
  id: string
  tenantId: string
  name: string
  area: string | null
  sort: number
  active: boolean
  deleted: boolean
  updatedAt: Date
}

export const toPublicTable = (t: DiningTable) => ({
  id: t.id,
  name: t.name,
  area: t.area,
  sort: t.sort,
  active: t.active,
  deleted: t.deleted,
  updatedAt: t.updatedAt.toISOString(),
})
