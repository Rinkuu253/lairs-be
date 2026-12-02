import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { notFound, unprocessable } from '../../../shared/domain/errors'
import { toPublicDiscount, type DiscountKind, type DiscountScope } from '../domain/discount'
import type { DiscountRepository } from './ports'

export interface DiscountInput {
  name: string
  kind: DiscountKind
  value: number
  scope: DiscountScope
  maxAmount?: number | null
  membersOnly?: boolean
  active?: boolean
  sort?: number
}

const assertValue = (kind: DiscountKind, value: number) => {
  if (kind === 'percent' && (value < 1 || value > 100)) throw unprocessable('INVALID_DISCOUNT', 'Diskon persen harus 1-100')
  if (kind === 'amount' && value < 1) throw unprocessable('INVALID_DISCOUNT', 'Potongan harus lebih dari 0')
}

/** Master diskon. Hapus = soft delete agar perangkat ikut menghapus lewat /sync/pull. */
export class DiscountsService {
  constructor(
    private readonly repo: DiscountRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(tenantId: string) {
    return (await this.repo.list(tenantId)).map(toPublicDiscount)
  }

  async create(tenantId: string, input: DiscountInput) {
    assertValue(input.kind, input.value)
    let sort = input.sort
    if (sort === undefined) sort = (await this.repo.list(tenantId)).reduce((m, d) => Math.max(m, d.sort), 0) + 1
    const d = await this.repo.insert({
      id: this.ids.next(),
      tenantId,
      name: input.name.trim(),
      kind: input.kind,
      value: input.value,
      scope: input.scope,
      // batas hanya berarti untuk diskon persen
      maxAmount: input.kind === 'percent' ? (input.maxAmount ?? null) : null,
      membersOnly: input.membersOnly ?? false,
      active: input.active ?? true,
      sort,
      deleted: false,
      updatedAt: this.clock.now(),
    })
    return toPublicDiscount(d)
  }

  async update(tenantId: string, id: string, input: Partial<DiscountInput>) {
    const cur = (await this.repo.list(tenantId)).find((d) => d.id === id)
    if (!cur) throw notFound('Diskon')
    const kind = input.kind ?? cur.kind
    const value = input.value ?? cur.value
    assertValue(kind, value)
    const d = await this.repo.update(tenantId, id, {
      ...input,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      maxAmount: kind === 'percent' ? (input.maxAmount !== undefined ? input.maxAmount : cur.maxAmount) : null,
      updatedAt: this.clock.now(),
    })
    if (!d || d.deleted) throw notFound('Diskon')
    return toPublicDiscount(d)
  }

  async remove(tenantId: string, id: string) {
    const d = await this.repo.update(tenantId, id, { deleted: true, updatedAt: this.clock.now() })
    if (!d) throw notFound('Diskon')
    return { ok: true as const }
  }
}
