import type { Member, MemberSettings, MemberWithStats } from '../domain/member'

export interface MemberOrderRow {
  id: string
  number: string
  paidAt: Date
  total: number
  pointsEarned: number
  itemCount: number
  voided: boolean
  refunded: number
}

export interface MemberRepository {
  list(tenantId: string): Promise<MemberWithStats[]>
  changedSince(tenantId: string, since: Date | null): Promise<MemberWithStats[]>
  findById(tenantId: string, id: string): Promise<MemberWithStats | null>
  /** Member hidup dengan no HP ini (selain `exceptId`). */
  findByPhone(tenantId: string, phone: string, exceptId?: string): Promise<Member | null>
  exists(tenantId: string, id: string): Promise<boolean>
  insert(m: Member): Promise<void>
  update(tenantId: string, id: string, patch: Partial<Member>): Promise<boolean>
  orders(tenantId: string, memberId: string, limit: number): Promise<MemberOrderRow[]>
}

export interface MemberSettingsRepository {
  get(tenantId: string): Promise<MemberSettings | null>
  save(tenantId: string, data: MemberSettings, at: Date): Promise<void>
}
