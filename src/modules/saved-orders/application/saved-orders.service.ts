import type { Clock } from '../../../shared/application/ports'
import type { OrderChannel, OrderType } from '../../../shared/domain/types'
import type { Device } from '../../devices/domain/device'
import type { EntryOutcome, EntryRecorder } from '../../sync/application/ports'
import { toPublicSavedOrder, type SavedOrderMember, type SavedOrderStatus } from '../domain/saved-order'
import type { SavedOrderRepository } from './ports'

export interface SavedOrderSavedPayload {
  id: string
  customerName: string
  savedAt: string
  orderType: OrderType
  channel: OrderChannel | null
  table: string | null
  lines: unknown[]
  orderDiscount?: unknown
  member?: SavedOrderMember | null
  employeeId?: string | null
}
export interface SavedOrderClosedPayload {
  id: string
  closedAt: string
  reason: 'loaded' | 'deleted'
}

const qtyOf = (l: unknown) => {
  const q = (l as { qty?: unknown })?.qty
  return typeof q === 'number' && Number.isInteger(q) && q > 0 ? q : 1
}

/** Pesanan tersimpan dari kasir. Disimpan di server agar tidak hilang bila perangkat diganti atau datanya terhapus. */
export class SavedOrdersService {
  constructor(
    private readonly repo: SavedOrderRepository,
    private readonly clock: Clock,
  ) {}

  async save(device: Device, p: SavedOrderSavedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    if (await this.repo.findById(device.tenantId, p.id)) return { status: 'duplicate' }
    if (p.orderType === 'online' && !p.channel) return { status: 'rejected', reason: 'pesanan online wajib punya channel' }
    if (p.orderType !== 'online' && p.channel) return { status: 'rejected', reason: 'channel hanya untuk orderType online' }
    await this.repo.insert(record('ok'), {
      id: p.id,
      tenantId: device.tenantId,
      outletId: device.outletId,
      deviceId: device.id,
      employeeId: p.employeeId ?? null,
      customerName: p.customerName.trim(),
      memberId: p.member?.id ?? null,
      orderType: p.orderType,
      channel: p.channel,
      tableName: p.table,
      lines: p.lines,
      orderDiscount: p.orderDiscount ?? null,
      member: p.member ?? null,
      itemCount: p.lines.reduce<number>((s, l) => s + qtyOf(l), 0),
      savedAt: new Date(p.savedAt),
      status: 'open',
      closedAt: null,
      updatedAt: this.clock.now(),
    })
    return { status: 'ok' }
  }

  async close(device: Device, p: SavedOrderClosedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const s = await this.repo.findById(device.tenantId, p.id)
    if (!s) return { status: 'rejected', reason: 'Pesanan tersimpan tidak ditemukan; kirim saved_order.saved lebih dulu' }
    if (s.status !== 'open') return { status: 'duplicate' }
    await this.repo.close(record('ok'), device.tenantId, p.id, p.reason, new Date(p.closedAt))
    return { status: 'ok' }
  }

  async changedSince(tenantId: string, since: Date | null) {
    return (await this.repo.changedSince(tenantId, since)).map(toPublicSavedOrder)
  }

  async list(tenantId: string, status?: SavedOrderStatus) {
    return (await this.repo.list(tenantId, status)).map(toPublicSavedOrder)
  }
}
