import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { conflict, notFound } from '../../../shared/domain/errors'
import { toPublicTable } from '../domain/table'
import type { TableRepository } from './ports'

export interface TableInput {
  name: string
  area?: string | null
  sort?: number
  active?: boolean
}

const isUniqueViolation = (err: unknown) =>
  typeof err === 'object' && err !== null && ((err as { code?: string }).code === '23505' ||
    (err as { cause?: { code?: string } }).cause?.code === '23505')

/** Dua permintaan bersamaan dengan nama sama: indeks unik menolak, jawab 409 bukan 500. */
const nameTaken = async <T>(name: string, fn: () => Promise<T>) => {
  try {
    return await fn()
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('TABLE_NAME_TAKEN', `Meja "${name}" sudah ada`)
    throw err
  }
}

const cleanArea = (a: string | null | undefined) => (a === undefined ? undefined : a?.trim() || null)

/** Master data meja. Hapus = soft delete agar perangkat ikut menghapus lewat /sync/pull. */
export class TablesService {
  constructor(
    private readonly repo: TableRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(tenantId: string) {
    return (await this.repo.list(tenantId)).map(toPublicTable)
  }

  async create(tenantId: string, input: TableInput) {
    const name = input.name.trim()
    await this.assertNameFree(tenantId, name)
    let sort = input.sort
    if (sort === undefined) {
      const all = await this.repo.list(tenantId)
      sort = all.reduce((m, t) => Math.max(m, t.sort), 0) + 1
    }
    const t = await nameTaken(name, () => this.repo.insert({
      id: this.ids.next(),
      tenantId,
      name,
      area: cleanArea(input.area) ?? null,
      sort,
      active: input.active ?? true,
      deleted: false,
      updatedAt: this.clock.now(),
    }))
    return toPublicTable(t)
  }

  async update(tenantId: string, id: string, input: Partial<TableInput>) {
    const name = input.name?.trim()
    if (name !== undefined) await this.assertNameFree(tenantId, name, id)
    const area = cleanArea(input.area)
    const t = await nameTaken(name ?? '', () => this.repo.update(tenantId, id, {
      ...(name !== undefined ? { name } : {}),
      ...(area !== undefined ? { area } : {}),
      ...(input.sort !== undefined ? { sort: input.sort } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      updatedAt: this.clock.now(),
    }))
    if (!t || t.deleted) throw notFound('Meja')
    return toPublicTable(t)
  }

  async remove(tenantId: string, id: string) {
    const t = await this.repo.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!t) throw notFound('Meja')
    return { ok: true as const }
  }

  private async assertNameFree(tenantId: string, name: string, exceptId?: string) {
    const other = await this.repo.findByName(tenantId, name)
    if (other && other.id !== exceptId) throw conflict('TABLE_NAME_TAKEN', `Meja "${name}" sudah ada`)
  }
}
