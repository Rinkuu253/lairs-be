import type { SyncResultStatus } from '../../../shared/domain/types'
import type { EmployeeRepository } from '../../employees/application/ports'
import type { SyncEntryRecord, SyncRepository } from './ports'

export interface OrderEventPayload {
  id: string
  orderId: string
  amount: number
  reason: string
  approvedBy: string | null
  createdAt: string
}

export interface OrderEventOutcome {
  status: SyncResultStatus
  reason?: string
  flags?: string[]
}

/**
 * Aturan batal/refund, dipakai oleh sinkron perangkat dan dashboard:
 * - void hanya sekali per order (void kedua = duplicate), nominalnya sisa yang belum direfund.
 * - total refund tidak boleh melebihi total bayar.
 * - penyetuju harus supervisor/pemilik; kalau tidak, tetap dicatat tetapi ditandai.
 */
export const applyOrderEvent = async (
  deps: { repo: SyncRepository; employees: EmployeeRepository },
  input: { tenantId: string; type: 'void' | 'refund'; source: 'device' | 'dashboard'; payload: OrderEventPayload },
  makeEntry: ((status: SyncResultStatus, reason?: string) => SyncEntryRecord) | null,
): Promise<OrderEventOutcome> => {
  const { repo, employees } = deps
  const p = input.payload
  const order = await repo.findOrderSummary(input.tenantId, p.orderId)
  if (!order) return { status: 'rejected', reason: 'Order tidak ditemukan; kirim order.paid lebih dulu' }
  if (order.voided) {
    if (makeEntry) await repo.recordEntry(makeEntry('duplicate'))
    return { status: 'duplicate', reason: 'Order sudah dibatalkan' }
  }
  const remaining = order.total - order.refunded
  const amount = input.type === 'void' ? remaining : p.amount
  if (amount <= 0 || amount > remaining)
    return { status: 'rejected', reason: `Nominal ${p.amount} melebihi sisa yang bisa dikembalikan (${remaining})` }

  const flags: string[] = []
  if (input.source === 'device') {
    const approver = p.approvedBy ? (await employees.findManyByIds(input.tenantId, [p.approvedBy]))[0] : undefined
    if (!approver || approver.role === 'kasir') flags.push('approver_not_supervisor')
  }
  const status: SyncResultStatus = flags.length > 0 ? 'conflict' : 'ok'
  await repo.insertOrderEvent(makeEntry ? makeEntry(status, flags.join(',') || undefined) : null, {
    id: p.id,
    tenantId: input.tenantId,
    orderId: p.orderId,
    type: input.type,
    amount,
    reason: p.reason,
    approvedBy: p.approvedBy,
    source: input.source,
    flags,
    createdAt: new Date(p.createdAt),
  })
  return flags.length > 0 ? { status, flags } : { status }
}
