import { notFound, unprocessable } from '../../../shared/domain/errors'
import type { BusinessDayContext } from '../../../shared/domain/business-day'
import type { Device } from '../../devices/domain/device'
import type { EntryOutcome, EntryRecorder } from '../../sync/application/ports'
import { expectedCash, type CashMovement, type OpeningCashChange } from '../domain/cash'
import type { CashRepository, ShiftSummaryRow } from './ports'

export interface OpeningCashChangedPayload {
  id: string
  shiftId: string
  employeeId?: string | null
  openingCash: number
  reason?: string | null
  changedAt: string
}
export interface CashRecordedPayload {
  id: string
  shiftId: string
  employeeId?: string | null
  type: 'in' | 'out'
  amount: number
  note: string
  createdAt: string
}
export interface CashRemovedPayload {
  id: string
  removedAt: string
}

const iso = (d: Date | null) => d?.toISOString() ?? null

const toPublicShift = (s: ShiftSummaryRow) => ({
  ...s,
  openedAt: s.openedAt.toISOString(),
  closedAt: iso(s.closedAt),
  /** Hitungan server dari data yang sudah tersinkron. */
  serverExpectedCash: expectedCash(s),
})

const toPublicMovement = (m: CashMovement) => ({
  id: m.id,
  shiftId: m.shiftId,
  employeeId: m.employeeId,
  type: m.type,
  amount: m.amount,
  note: m.note,
  createdAt: m.createdAt.toISOString(),
  removedAt: iso(m.removedAt),
})

const toPublicChange = (c: OpeningCashChange) => ({
  id: c.id,
  employeeId: c.employeeId,
  previousAmount: c.previousAmount,
  newAmount: c.newAmount,
  reason: c.reason,
  changedAt: c.changedAt.toISOString(),
})

/** Rekap kas: modal awal, kas masuk/keluar, dan ringkasan shift. */
export class CashService {
  constructor(
    private readonly repo: CashRepository,
    private readonly businessDay: (tenantId: string) => Promise<BusinessDayContext>,
  ) {}

  async changeOpeningCash(device: Device, p: OpeningCashChangedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    if (await this.repo.openingChangeExists(device.tenantId, p.id)) return { status: 'duplicate' }
    const shift = await this.repo.findShift(device.tenantId, p.shiftId)
    if (!shift) return { status: 'rejected', reason: 'Shift tidak ditemukan; kirim shift.opened lebih dulu' }
    if (shift.deviceId !== device.id) return { status: 'rejected', reason: 'Shift milik perangkat lain' }
    if (shift.closedAt) return { status: 'rejected', reason: 'Shift sudah ditutup; modal awal tidak bisa diubah' }
    await this.repo.changeOpeningCash(record('ok'), {
      id: p.id,
      tenantId: device.tenantId,
      shiftId: p.shiftId,
      employeeId: p.employeeId ?? null,
      previousAmount: shift.openingCash,
      newAmount: p.openingCash,
      reason: p.reason?.trim() || null,
      changedAt: new Date(p.changedAt),
    })
    return { status: 'ok' }
  }

  async recordMovement(device: Device, p: CashRecordedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    if (await this.repo.findMovement(device.tenantId, p.id)) return { status: 'duplicate' }
    const shift = await this.repo.findShift(device.tenantId, p.shiftId)
    if (!shift) return { status: 'rejected', reason: 'Shift tidak ditemukan; kirim shift.opened lebih dulu' }
    if (shift.deviceId !== device.id) return { status: 'rejected', reason: 'Shift milik perangkat lain' }
    await this.repo.insertMovement(record('ok'), {
      id: p.id,
      tenantId: device.tenantId,
      shiftId: p.shiftId,
      deviceId: device.id,
      employeeId: p.employeeId ?? null,
      type: p.type,
      amount: p.amount,
      note: p.note.trim(),
      createdAt: new Date(p.createdAt),
      removedAt: null,
    })
    return { status: 'ok' }
  }

  async removeMovement(device: Device, p: CashRemovedPayload, record: EntryRecorder): Promise<EntryOutcome> {
    const m = await this.repo.findMovement(device.tenantId, p.id)
    if (!m) return { status: 'rejected', reason: 'Catatan kas tidak ditemukan' }
    if (m.removedAt) return { status: 'duplicate' }
    await this.repo.removeMovement(record('ok'), device.tenantId, p.id, new Date(p.removedAt))
    return { status: 'ok' }
  }

  async list(tenantId: string, q: { from: string; to: string }) {
    if (q.from > q.to) throw unprocessable('INVALID_RANGE', 'from harus sebelum atau sama dengan to')
    const rows = await this.repo.listShifts(tenantId, q, await this.businessDay(tenantId))
    return rows.map(toPublicShift)
  }

  async detail(tenantId: string, id: string) {
    const s = await this.repo.shiftSummary(tenantId, id)
    if (!s) throw notFound('Shift')
    const [movements, changes, payments] = await Promise.all([
      this.repo.movements(tenantId, id),
      this.repo.openingChanges(tenantId, id),
      this.repo.paymentsByMethod(tenantId, id),
    ])
    return {
      shift: toPublicShift(s),
      cashMovements: movements.map(toPublicMovement),
      openingCashChanges: changes.map(toPublicChange),
      payments,
    }
  }
}
