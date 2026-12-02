import type { BusinessDayContext } from '../../../shared/domain/business-day'

export interface OrderListQuery {
  from: string
  to: string
  page: number
  limit: number
}

export interface OrderListRow {
  id: string
  number: string
  deviceCode: string
  employeeName: string | null
  orderType: string
  table: string | null
  memberName: string | null
  total: number
  status: 'paid' | 'voided' | 'refunded'
  flags: string[]
  paidAt: string
}

export interface OrderQueryRepository {
  list(tenantId: string, q: OrderListQuery, ctx: BusinessDayContext): Promise<{ rows: OrderListRow[]; total: number }>
  detail(tenantId: string, id: string): Promise<unknown | null>
}
