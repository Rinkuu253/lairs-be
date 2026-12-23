import { and, eq, ne, sql, type SQL } from 'drizzle-orm'
import type { Database } from '../../../infrastructure/db/client'
import { members, memberSettings } from '../../../infrastructure/db/schema'
import type { MemberOrderRow, MemberRepository, MemberSettingsRepository } from '../application/ports'
import type { Member, MemberSettings, MemberWithStats, PointsPause } from '../domain/member'

interface Row {
  id: string
  tenant_id: string
  name: string
  phone: string
  email: string | null
  birth_date: string | null
  note: string | null
  joined_at: Date | string
  deleted: boolean
  updated_at: Date | string
  points: number
  visit_count: number
  total_spent: number
  last_visit_at: Date | string | null
}

const toDate = (v: Date | string) => (v instanceof Date ? v : new Date(v))

const fromRow = (r: Row): MemberWithStats => ({
  id: r.id,
  tenantId: r.tenant_id,
  name: r.name,
  phone: r.phone,
  email: r.email,
  birthDate: r.birth_date,
  note: r.note,
  joinedAt: toDate(r.joined_at),
  deleted: r.deleted,
  updatedAt: toDate(r.updated_at),
  points: r.points,
  visitCount: r.visit_count,
  totalSpent: r.total_spent,
  lastVisitAt: r.last_visit_at ? toDate(r.last_visit_at) : null,
})

/**
 * Member + statistik dari orders yang tidak dibatalkan. Total belanja memakai rumus omzet
 * dashboard: total tanpa pajak, dikurangi refund (proporsional tanpa pajak).
 */
const withStats = (tenantId: string, where: SQL) => sql`
  select m.*,
    coalesce(s.points, 0)::int as points,
    coalesce(s.visit_count, 0)::int as visit_count,
    coalesce(s.total_spent, 0)::int as total_spent,
    s.last_visit_at
  from members m
  left join (
    select o.member_id,
      sum(o.points_earned - o.points_redeemed) as points,
      count(*) as visit_count,
      sum((o.total - o.tax) - coalesce((select round(sum(e.amount)::numeric * (o.total - o.tax) / nullif(o.total, 0))
         from order_events e where e.order_id = o.id and e.type = 'refund'), 0)) as total_spent,
      max(o.paid_at) as last_visit_at
    from orders o
    where o.tenant_id = ${tenantId} and o.member_id is not null
      and not exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void')
    group by o.member_id
  ) s on s.member_id = m.id
  where m.tenant_id = ${tenantId} and ${where}
  order by lower(m.name), m.id`

export class DrizzleMemberRepository implements MemberRepository {
  constructor(private readonly db: Database) {}

  private async rows(q: SQL) {
    return ((await this.db.execute(q)) as unknown as Row[]).map(fromRow)
  }

  list(tenantId: string) {
    return this.rows(withStats(tenantId, sql`m.deleted = false`))
  }

  changedSince(tenantId: string, since: Date | null) {
    return this.rows(withStats(tenantId, since ? sql`m.updated_at > ${since.toISOString()}::timestamptz` : sql`true`))
  }

  async findById(tenantId: string, id: string) {
    const [m] = await this.rows(withStats(tenantId, sql`m.id = ${id}`))
    return m ?? null
  }

  async findByPhone(tenantId: string, phone: string, exceptId?: string) {
    const conds = [eq(members.tenantId, tenantId), eq(members.phone, phone), eq(members.deleted, false)]
    if (exceptId) conds.push(ne(members.id, exceptId))
    const [r] = await this.db.select().from(members).where(and(...conds)).limit(1)
    if (!r) return null
    const { createdAt: _c, ...m } = r
    return m as Member
  }

  async exists(tenantId: string, id: string) {
    const [r] = await this.db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.tenantId, tenantId), eq(members.id, id)))
    return !!r
  }

  async insert(m: Member) {
    await this.db.insert(members).values(m)
  }

  async update(tenantId: string, id: string, patch: Partial<Member>) {
    const rows = await this.db
      .update(members)
      .set(patch)
      .where(and(eq(members.tenantId, tenantId), eq(members.id, id)))
      .returning({ id: members.id })
    return rows.length > 0
  }

  async orders(tenantId: string, memberId: string, limit: number): Promise<MemberOrderRow[]> {
    const rows = (await this.db.execute(sql`
      select o.id, o.number, o.paid_at, o.total, o.points_earned, o.points_redeemed,
        (select coalesce(sum(i.qty), 0) from order_items i where i.order_id = o.id)::int as item_count,
        exists (select 1 from order_events e where e.order_id = o.id and e.type = 'void') as voided,
        coalesce((select sum(e.amount) from order_events e where e.order_id = o.id and e.type = 'refund'), 0)::int as refunded
      from orders o
      where o.tenant_id = ${tenantId} and o.member_id = ${memberId}
      order by o.paid_at desc
      limit ${limit}`)) as unknown as {
      id: string
      number: string
      paid_at: Date | string
      total: number
      points_earned: number
      points_redeemed: number
      item_count: number
      voided: boolean
      refunded: number
    }[]
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      paidAt: toDate(r.paid_at),
      total: r.total,
      pointsEarned: r.points_earned,
      pointsRedeemed: r.points_redeemed,
      itemCount: r.item_count,
      voided: r.voided,
      refunded: r.refunded,
    }))
  }
}

export class DrizzleMemberSettingsRepository implements MemberSettingsRepository {
  constructor(private readonly db: Database) {}

  async get(tenantId: string) {
    const [r] = await this.db.select().from(memberSettings).where(eq(memberSettings.tenantId, tenantId))
    return r?.data ?? null
  }

  async pauses(tenantId: string) {
    const [r] = await this.db.select({ pauses: memberSettings.pointsPauses }).from(memberSettings).where(eq(memberSettings.tenantId, tenantId))
    return r?.pauses ?? []
  }

  async save(tenantId: string, data: MemberSettings, pointsPauses: PointsPause[], at: Date) {
    await this.db
      .insert(memberSettings)
      .values({ tenantId, data, pointsPauses, updatedAt: at })
      .onConflictDoUpdate({ target: memberSettings.tenantId, set: { data, pointsPauses, updatedAt: at } })
  }
}
