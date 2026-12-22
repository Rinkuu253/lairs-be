export interface DashboardSummary {
  omzet: number
  trxCount: number
  avgTicket: number
  customAmount: number
  customShare: number
  deltaPct: number | null
  daily: { date: string; omzet: number }[]
  topItems: { name: string; qty: number; omzet: number; isCustom: boolean }[]
  heatmap: { dow: number; hour: number; count: number }[]
  /** Porsi terjual (jumlah qty). */
  itemsSold: number
  /** Omzet dan transaksi per jam lokal outlet, seluruh rentang. */
  hourly: { hour: number; omzet: number; count: number }[]
  payments: { method: string; amount: number; count: number }[]
  channels: { channel: string; amount: number; count: number }[]
  orderTypes: { orderType: string; amount: number; count: number }[]
  review: {
    customCount: number
    customAmount: number
    priceChangedCount: number
    priceChangedDiff: number
    voidCount: number
    voidAmount: number
    refundCount: number
    refundAmount: number
    discountTotal: number
    flaggedCount: number
  }
  unsyncedDevices: { code: string; name: string; lastSyncAt: string | null }[]
}

/** Jumlah kemunculan tiap hari dalam minggu (0 = Minggu) pada rentang tanggal. */
export const countWeekdays = (from: string, to: string): number[] => {
  const counts = [0, 0, 0, 0, 0, 0, 0]
  const d = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  while (d <= end) {
    counts[d.getUTCDay()]!++
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return counts
}

export const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
