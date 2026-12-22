import type { Clock } from '../../../shared/application/ports'
import { unprocessable } from '../../../shared/domain/errors'
import type { AuthRepository } from '../../auth/application/ports'
import { countWeekdays, shiftDate, type DashboardSummary } from '../domain/summary'
import type { DashboardQueries, DashboardRange } from './ports'

/** Perangkat dianggap belum sinkron bila sinkron terakhir lebih lama dari ini. */
const STALE_DEVICE_MS = 15 * 60 * 1000
const MAX_RANGE_DAYS = 366

export class DashboardService {
  constructor(
    private readonly q: DashboardQueries,
    private readonly auth: AuthRepository,
    private readonly clock: Clock,
  ) {}

  async summary(tenantId: string, from: string, to: string): Promise<DashboardSummary> {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
    if (!(days >= 1)) throw unprocessable('INVALID_RANGE', '`from` harus sebelum atau sama dengan `to`')
    if (days > MAX_RANGE_DAYS) throw unprocessable('INVALID_RANGE', `Rentang maksimal ${MAX_RANGE_DAYS} hari`)

    const t = await this.auth.findTenantById(tenantId)
    const ctx = { timezone: t!.timezone, cutoffMinutes: t!.businessDayCutoffMinutes }
    const r: DashboardRange = { tenantId, from, to, ctx }
    // pembanding: rentang yang sama, satu minggu sebelumnya
    const prev: DashboardRange = { ...r, from: shiftDate(from, -7), to: shiftDate(to, -7) }

    const [totals, prevTotals, daily, topItems, hourly, payments, orderTypes, channels, custom, events, stale, itemsSold] =
      await Promise.all([
        this.q.totals(r),
        this.q.totals(prev),
        this.q.daily(r),
        this.q.topItems(r, 10),
        this.q.hourly(r),
        this.q.payments(r),
        this.q.orderTypes(r),
        this.q.channels(r),
        this.q.custom(r),
        this.q.events(r),
        this.q.staleDevices(tenantId, new Date(this.clock.now().getTime() - STALE_DEVICE_MS)),
        this.q.itemsSold(r),
      ])

    const weekdays = countWeekdays(from, to)
    return {
      omzet: totals.omzet,
      trxCount: totals.trxCount,
      avgTicket: totals.trxCount > 0 ? Math.round(totals.omzet / totals.trxCount) : 0,
      customAmount: custom.customAmount,
      customShare: totals.subtotal > 0 ? Math.round((custom.customAmount / totals.subtotal) * 1000) / 1000 : 0,
      deltaPct:
        prevTotals.omzet > 0 ? Math.round(((totals.omzet - prevTotals.omzet) / prevTotals.omzet) * 1000) / 1000 : null,
      daily: fillDays(from, to, daily),
      topItems,
      itemsSold,
      hourly: byHour(hourly),
      heatmap: hourly.map((h) => ({
        dow: h.dow,
        hour: h.hour,
        count: weekdays[h.dow] ? Math.round((h.count / weekdays[h.dow]!) * 10) / 10 : 0,
      })),
      payments,
      orderTypes,
      channels,
      review: {
        ...custom,
        ...events,
        discountTotal: totals.discountTotal,
        flaggedCount: totals.flaggedCount,
      },
      unsyncedDevices: stale.map((d) => ({ ...d, lastSyncAt: d.lastSyncAt?.toISOString() ?? null })),
    }
  }
}

const byHour = (rows: { hour: number; omzet: number; count: number }[]) => {
  const map = new Map<number, { hour: number; omzet: number; count: number }>()
  for (const r of rows) {
    const cur = map.get(r.hour) ?? { hour: r.hour, omzet: 0, count: 0 }
    map.set(r.hour, { hour: r.hour, omzet: cur.omzet + r.omzet, count: cur.count + r.count })
  }
  return [...map.values()].sort((a, b) => a.hour - b.hour)
}

const fillDays = (from: string, to: string, rows: { date: string; omzet: number }[]) => {
  const map = new Map(rows.map((r) => [r.date, r.omzet]))
  const out: { date: string; omzet: number }[] = []
  for (let d = from; d <= to; d = shiftDate(d, 1)) out.push({ date: d, omzet: map.get(d) ?? 0 })
  return out
}
