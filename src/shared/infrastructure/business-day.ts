import { sql, type SQL } from 'drizzle-orm'
import type { PgColumn } from 'drizzle-orm/pg-core'

import type { BusinessDayContext } from '../domain/business-day'

export type { BusinessDayContext }

/** Tanggal hari bisnis (zona outlet, digeser jam tutup) dari kolom timestamptz. */
export const businessDate = (col: PgColumn | SQL, ctx: BusinessDayContext) =>
  sql`((${col} at time zone ${ctx.timezone}) - make_interval(mins => ${ctx.cutoffMinutes}))::date`

/** Batas waktu UTC [start, end) untuk rentang hari bisnis from..to (YYYY-MM-DD, inklusif). */
export const businessRange = (from: string, to: string, ctx: BusinessDayContext) => ({
  start: sql`((${from}::date + make_interval(mins => ${ctx.cutoffMinutes}))::timestamp at time zone ${ctx.timezone})`,
  end: sql`((${to}::date + 1 + make_interval(mins => ${ctx.cutoffMinutes}))::timestamp at time zone ${ctx.timezone})`,
})
