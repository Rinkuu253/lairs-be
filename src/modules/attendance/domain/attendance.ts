import type { BusinessDayContext } from '../../../shared/domain/business-day'

/** Satu sesi kerja: absen masuk sampai absen pulang. */
export interface Attendance {
  id: string
  tenantId: string
  outletId: string
  deviceId: string
  employeeId: string
  businessDate: string
  clockInAt: Date
  clockOutAt: Date | null
}

/** Hari bisnis (YYYY-MM-DD) sebuah waktu: zona outlet, digeser jam tutup. Sama dengan businessDate() di SQL. */
export const businessDateOf = (at: Date, ctx: BusinessDayContext): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ctx.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(at.getTime() - ctx.cutoffMinutes * 60_000),
  )

export const durationSec = (a: Pick<Attendance, 'clockInAt' | 'clockOutAt'>) =>
  a.clockOutAt ? Math.max(0, Math.floor((a.clockOutAt.getTime() - a.clockInAt.getTime()) / 1000)) : 0
