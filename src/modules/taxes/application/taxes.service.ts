import type { Clock, IdGenerator } from '../../../shared/application/ports'
import type { BusinessDayContext } from '../../../shared/domain/business-day'
import { notFound, unprocessable } from '../../../shared/domain/errors'
import { isServiceTaxName, MANUAL_PRODUCT_ID, toPublicTaxRule, type TaxNature, type TaxRule } from '../domain/tax-rule'
import type { TaxRuleRepository } from './ports'

export interface TaxRuleInput {
  name: string
  pct: number
  nature?: TaxNature
  isService?: boolean
  active?: boolean
  appliesToAllItems?: boolean
  appliesToCustom?: boolean
  menuItemIds?: string[]
  /** Format frontend: id menu + "manual". Dipakai bila menuItemIds/appliesToCustom tidak dikirim. */
  productIds?: string[]
  sort?: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Pisahkan productIds frontend menjadi daftar menu dan penanda item custom. */
const splitProducts = (input: Partial<TaxRuleInput>) => {
  const menuItemIds = input.menuItemIds ?? input.productIds?.filter((p) => p !== MANUAL_PRODUCT_ID)
  const appliesToCustom = input.appliesToCustom ?? (input.productIds ? input.productIds.includes(MANUAL_PRODUCT_ID) : undefined)
  return { menuItemIds: menuItemIds ? [...new Set(menuItemIds)] : undefined, appliesToCustom }
}

/** Master pajak per produk (Produk -> Pajak). Hapus = soft delete. */
export class TaxesService {
  constructor(
    private readonly repo: TaxRuleRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly businessDay: (tenantId: string) => Promise<BusinessDayContext>,
  ) {}

  async list(tenantId: string) {
    const [rules, menuIds] = await Promise.all([this.repo.list(tenantId), this.repo.liveMenuItemIds(tenantId)])
    return rules.map((r) => toPublicTaxRule(r, menuIds))
  }

  async create(tenantId: string, input: TaxRuleInput) {
    const { menuItemIds, appliesToCustom } = splitProducts(input)
    const ids = await this.checkMenuIds(tenantId, menuItemIds ?? [])
    const name = input.name.trim()
    let sort = input.sort
    if (sort === undefined) sort = (await this.repo.list(tenantId)).reduce((m, r) => Math.max(m, r.sort), 0) + 1
    const rule: TaxRule = {
      id: this.ids.next(),
      tenantId,
      name,
      pct: round2(input.pct),
      nature: input.nature ?? 'exclusive',
      isService: input.isService ?? isServiceTaxName(name),
      appliesToAllItems: input.appliesToAllItems ?? false,
      appliesToCustom: appliesToCustom ?? false,
      active: input.active ?? true,
      sort,
      deleted: false,
      updatedAt: this.clock.now(),
      menuItemIds: ids,
    }
    await this.repo.insert(rule)
    return this.publicOne(tenantId, rule.id)
  }

  async update(tenantId: string, id: string, input: Partial<TaxRuleInput>) {
    const { menuItemIds, appliesToCustom } = splitProducts(input)
    const ids = menuItemIds ? await this.checkMenuIds(tenantId, menuItemIds) : undefined
    const name = input.name?.trim()
    const r = await this.repo.update(
      tenantId,
      id,
      {
        ...(name !== undefined ? { name } : {}),
        ...(input.pct !== undefined ? { pct: round2(input.pct) } : {}),
        ...(input.nature !== undefined ? { nature: input.nature } : {}),
        ...(input.isService !== undefined ? { isService: input.isService } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.appliesToAllItems !== undefined ? { appliesToAllItems: input.appliesToAllItems } : {}),
        ...(appliesToCustom !== undefined ? { appliesToCustom } : {}),
        ...(input.sort !== undefined ? { sort: input.sort } : {}),
        updatedAt: this.clock.now(),
      },
      ids,
    )
    if (!r || r.deleted) throw notFound('Aturan pajak')
    return this.publicOne(tenantId, id)
  }

  async remove(tenantId: string, id: string) {
    const r = await this.repo.update(tenantId, id, { deleted: true, active: false, updatedAt: this.clock.now() })
    if (!r) throw notFound('Aturan pajak')
    return { ok: true as const }
  }

  async report(tenantId: string, range: { from: string; to: string }) {
    if (range.from > range.to) throw unprocessable('INVALID_RANGE', 'from harus sebelum atau sama dengan to')
    const rows = await this.repo.report(tenantId, range, await this.businessDay(tenantId))
    return {
      from: range.from,
      to: range.to,
      rows,
      totalTax: rows.filter((r) => !r.isService).reduce((s, r) => s + r.amount, 0),
      totalService: rows.filter((r) => r.isService).reduce((s, r) => s + r.amount, 0),
    }
  }

  private async publicOne(tenantId: string, id: string) {
    const [r, menuIds] = await Promise.all([this.repo.findById(tenantId, id), this.repo.liveMenuItemIds(tenantId)])
    return toPublicTaxRule(r!, menuIds)
  }

  private async checkMenuIds(tenantId: string, ids: string[]) {
    const bad = ids.filter((i) => !uuidRe.test(i))
    if (bad.length) throw unprocessable('MENU_ITEM_NOT_FOUND', `Menu tidak dikenal: ${bad.slice(0, 5).join(', ')}`)
    if (ids.length === 0) return []
    const live = new Set(await this.repo.liveMenuItemIds(tenantId))
    const missing = ids.filter((i) => !live.has(i))
    if (missing.length) throw unprocessable('MENU_ITEM_NOT_FOUND', `Menu tidak dikenal: ${missing.slice(0, 5).join(', ')}`)
    return ids
  }
}
