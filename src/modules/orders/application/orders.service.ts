import type { Clock, IdGenerator } from '../../../shared/application/ports'
import { AppError, notFound } from '../../../shared/domain/errors'
import type { AuthRepository } from '../../auth/application/ports'
import type { EmployeeRepository } from '../../employees/application/ports'
import { applyOrderEvent } from '../../sync/application/order-events'
import type { SyncRepository } from '../../sync/application/ports'
import type { OrderListQuery, OrderQueryRepository } from './ports'

export class OrdersService {
  constructor(
    private readonly queries: OrderQueryRepository,
    private readonly auth: AuthRepository,
    private readonly sync: SyncRepository,
    private readonly employees: EmployeeRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async list(tenantId: string, q: OrderListQuery) {
    const t = await this.auth.findTenantById(tenantId)
    const { rows, total } = await this.queries.list(tenantId, q, {
      timezone: t!.timezone,
      cutoffMinutes: t!.businessDayCutoffMinutes,
    })
    return { items: rows, page: q.page, limit: q.limit, total }
  }

  async detail(tenantId: string, id: string) {
    const o = await this.queries.detail(tenantId, id)
    if (!o) throw notFound('Transaksi')
    return o
  }

  /** Batal/refund dari dashboard oleh pemilik. Order asal tidak diubah. */
  async addEvent(tenantId: string, orderId: string, type: 'void' | 'refund', input: { amount?: number; reason: string; approvedBy?: string | null }) {
    // Siapa yang menyetujui: karyawan yang masuk area kelola dengan PIN. Wajib pemilik/supervisor aktif.
    if (input.approvedBy) {
      const [emp] = await this.employees.findManyByIds(tenantId, [input.approvedBy])
      if (!emp || !emp.active || emp.role === 'kasir') {
        throw new AppError('APPROVER_NOT_ALLOWED', 'Batal dan refund hanya boleh disetujui pemilik atau supervisor aktif', 403)
      }
    }
    const outcome = await applyOrderEvent(
      { repo: this.sync, employees: this.employees },
      {
        tenantId,
        type,
        source: 'dashboard',
        payload: {
          id: this.ids.next(),
          orderId,
          amount: input.amount ?? 0,
          reason: input.reason,
          approvedBy: input.approvedBy ?? null,
          createdAt: this.clock.now().toISOString(),
        },
      },
      null,
    )
    if (outcome.status === 'rejected') {
      throw new AppError(outcome.reason?.startsWith('Order tidak') ? 'NOT_FOUND' : 'INVALID_AMOUNT', outcome.reason!, outcome.reason?.startsWith('Order tidak') ? 404 : 422)
    }
    if (outcome.status === 'duplicate') throw new AppError('ALREADY_VOIDED', 'Order sudah dibatalkan', 409)
    return this.detail(tenantId, orderId)
  }
}
