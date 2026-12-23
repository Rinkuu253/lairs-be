import { expectedTotal } from '../../../shared/domain/pricing'
import { MAX_EARN_POINTS, MIN_POINTS_PER_AMOUNT } from '../../members/domain/member'
import type { OrderChannel, OrderType, PaymentMethod } from '../../../shared/domain/types'

export interface PaidOrderAddon {
  addonId: string | null
  name: string
  price: number
  isCustom: boolean
}

export interface PaidOrderItem {
  id: string
  menuItemId: string | null
  isCustom: boolean
  name: string
  categoryName?: string | null
  unitPrice: number
  menuPrice: number | null
  priceChanged: boolean
  qty: number
  discount?: number
  discountName?: string | null
  discountId?: string | null
  note: string | null
  addons: PaidOrderAddon[]
  lineTotal: number
}

export interface PaidOrderPayment {
  id: string
  method: PaymentMethod
  amount: number
  received: number | null
  change: number | null
  reference: string | null
}

export interface PaidOrderHeader {
  id: string
  number: string
  deviceId: string
  shiftId: string | null
  employeeId: string | null
  orderType: OrderType
  channel?: OrderChannel | null
  table: string | null
  subtotal: number
  discount?: number
  discountName?: string | null
  discountId?: string | null
  memberId?: string | null
  memberName?: string | null
  pointsEarned?: number
  /** Poin yang ditukar dan potongannya dalam rupiah. */
  pointsRedeemed?: number
  pointsDiscount?: number
  /** Opsional: pesanan tersimpan yang dibayar lewat order ini. */
  savedOrderId?: string | null
  /** Opsional: open bill yang dibayar lewat order ini. */
  billId?: string | null
  serviceCharge: number
  tax: number
  taxIncluded?: boolean
  rounding: number
  total: number
  createdAt: string
  paidAt: string
}

/** Satu baris rincian pajak/service yang diterapkan (frontend: TaxLineBreakdown). */
export interface PaidOrderTax {
  taxId: string
  name: string
  pct: number
  amount: number
  included: boolean
  isService: boolean
}

export interface PaidOrder {
  order: PaidOrderHeader
  /** Opsional untuk klien lama. Bila ada, dicek terhadap serviceCharge dan tax. */
  taxBreakdown?: PaidOrderTax[]
  items: PaidOrderItem[]
  payments: PaidOrderPayment[]
  /** Baris open bill yang tercakup order ini (id baris bill, bukan id items). */
  billLineIds?: string[]
}

/** Selisih jam perangkat ke depan yang masih ditoleransi. */
export const CLOCK_SKEW_TOLERANCE_MS = 10 * 60 * 1000

/**
 * Validasi hitungan order paid. Mengembalikan daftar pelanggaran;
 * kosong berarti valid. Pelanggaran = entri ditolak (rejected).
 */
export const validatePaidOrder = (p: PaidOrder, ctx: { deviceId: string; deviceCode: string }): string[] => {
  const errors: string[] = []
  const o = p.order

  if (o.deviceId !== ctx.deviceId) errors.push('order.deviceId tidak sama dengan perangkat pengirim')
  if (!o.number.startsWith(`${ctx.deviceCode}-`))
    errors.push(`nomor struk harus diawali kode perangkat ${ctx.deviceCode}-`)
  if (o.orderType === 'online' && !o.channel) errors.push('pesanan online wajib punya channel (gofood/grabfood/shopeefood)')
  if (o.orderType !== 'online' && o.channel) errors.push('channel hanya untuk orderType online')
  if (o.orderType === 'online' && o.serviceCharge !== 0) errors.push('pesanan online tidak dikenai service charge')
  if (o.orderType !== 'online' && p.payments.some((x) => x.method === 'ojol'))
    errors.push('metode bayar ojol hanya untuk orderType online')
  if (o.memberId && !o.memberName?.trim()) errors.push('order.memberId wajib disertai memberName')
  if (!o.memberId && (o.pointsEarned ?? 0) > 0) errors.push('pointsEarned hanya untuk order dengan member')
  // Batas kewajaran untuk kedua cara poin: per nominal (aturan paling murah hati) atau per item (jumlah qty).
  const itemCount = p.items.reduce((s, it) => s + it.qty, 0)
  if ((o.pointsEarned ?? 0) > Math.max((o.subtotal * MAX_EARN_POINTS) / MIN_POINTS_PER_AMOUNT, itemCount)) errors.push('pointsEarned melebihi batas wajar')
  if (!o.memberId && (o.pointsRedeemed ?? 0) > 0) errors.push('pointsRedeemed hanya untuk order dengan member')
  if ((o.pointsRedeemed ?? 0) > 0 !== (o.pointsDiscount ?? 0) > 0) errors.push('pointsRedeemed dan pointsDiscount harus diisi bersama')
  if (p.items.length === 0) errors.push('order tanpa item')
  if (p.payments.length === 0) errors.push('order tanpa pembayaran')

  const itemIds = new Set<string>()
  for (const [i, it] of p.items.entries()) {
    const at = `items[${i}]`
    if (itemIds.has(it.id)) errors.push(`${at}.id duplikat`)
    itemIds.add(it.id)
    if (it.isCustom && it.menuItemId !== null) errors.push(`${at}: item custom tidak boleh punya menuItemId`)
    if (!it.isCustom && it.menuItemId === null) errors.push(`${at}: item menu wajib punya menuItemId`)
    if (it.priceChanged && it.menuPrice === null)
      errors.push(`${at}: priceChanged=true wajib menyertakan menuPrice (harga asli)`)
    if (it.priceChanged && it.menuPrice === it.unitPrice)
      errors.push(`${at}: priceChanged=true tetapi unitPrice sama dengan menuPrice`)
    const addonSum = it.addons.reduce((s, a) => s + a.price, 0)
    const gross = (it.unitPrice + addonSum) * it.qty
    if ((it.discount ?? 0) > gross) errors.push(`${at}: diskon melebihi harga item`)
    if ((it.discount ?? 0) > 0 && !it.discountName?.trim()) errors.push(`${at}: diskon wajib punya discountName`)
    const expected = gross - (it.discount ?? 0)
    if (expected !== it.lineTotal) errors.push(`${at}.lineTotal ${it.lineTotal} != ${expected}`)
    if (expected < 0) errors.push(`${at}: lineTotal negatif`)
  }

  const itemsTotal = p.items.reduce((s, it) => s + it.lineTotal, 0)
  if ((o.discount ?? 0) > itemsTotal) errors.push('order.discount melebihi jumlah item')
  if ((o.discount ?? 0) > 0 && !o.discountName?.trim()) errors.push('order.discount wajib punya discountName')
  if ((o.pointsDiscount ?? 0) > itemsTotal - (o.discount ?? 0)) errors.push('order.pointsDiscount melebihi jumlah setelah diskon')
  const subtotal = itemsTotal - (o.discount ?? 0) - (o.pointsDiscount ?? 0)
  if (subtotal !== o.subtotal) errors.push(`order.subtotal ${o.subtotal} != ${subtotal}`)
  const total = expectedTotal(o)
  if (total !== o.total) errors.push(`order.total ${o.total} != ${total}`)
  if (o.total < 0) errors.push('order.total negatif')

  if (p.taxBreakdown) errors.push(...validateTaxBreakdown(p))

  const paid = p.payments.reduce((s, x) => s + x.amount, 0)
  if (paid !== o.total) errors.push(`jumlah pembayaran ${paid} != total ${o.total}`)
  for (const [i, pay] of p.payments.entries()) {
    if (pay.method === 'cash' && pay.received !== null && pay.change !== null) {
      if (pay.received - pay.amount !== pay.change)
        errors.push(`payments[${i}].change ${pay.change} != ${pay.received - pay.amount}`)
    }
  }

  if (Number.isNaN(Date.parse(o.createdAt)) || Number.isNaN(Date.parse(o.paidAt)))
    errors.push('createdAt/paidAt bukan waktu ISO')
  return errors
}

/**
 * Rincian pajak harus cocok dengan header (rumus frontend calculateTotalsWithTaxes):
 * - service = jumlah baris isService yang tidak termasuk harga
 * - pajak di luar harga (bukan service) ada -> tax = jumlahnya, taxIncluded false
 * - selain itu tax = jumlah baris termasuk harga, taxIncluded true bila > 0
 * - pesanan ojol bebas pajak dan service, rincian harus kosong
 */
export const validateTaxBreakdown = (p: PaidOrder): string[] => {
  const errors: string[] = []
  const rows = p.taxBreakdown ?? []
  const o = p.order
  if (o.orderType === 'online' && rows.length > 0) errors.push('pesanan online bebas pajak dan service; taxBreakdown harus kosong')
  for (const [i, r] of rows.entries()) {
    if (r.amount < 0) errors.push(`taxBreakdown[${i}].amount negatif`)
    if (r.pct < 0 || r.pct > 100) errors.push(`taxBreakdown[${i}].pct di luar 0-100`)
  }
  const service = rows.filter((r) => r.isService && !r.included).reduce((s, r) => s + r.amount, 0)
  const exclusive = rows.filter((r) => !r.isService && !r.included).reduce((s, r) => s + r.amount, 0)
  const inclusive = rows.filter((r) => r.included).reduce((s, r) => s + r.amount, 0)
  if (service !== o.serviceCharge) errors.push(`serviceCharge ${o.serviceCharge} != jumlah service di taxBreakdown ${service}`)
  const tax = exclusive > 0 ? exclusive : inclusive
  const included = exclusive === 0 && inclusive > 0
  if (tax !== o.tax) errors.push(`tax ${o.tax} != jumlah pajak di taxBreakdown ${tax}`)
  if (tax > 0 && (o.taxIncluded ?? false) !== included) errors.push(`taxIncluded harus ${included} sesuai taxBreakdown`)
  return errors
}

/** Penanda konflik (diterima tetapi perlu ditinjau). */
export const detectOrderFlags = (
  p: PaidOrder,
  ctx: { receivedAt: Date; knownMenuItemIds: Set<string>; knownEmployeeIds: Set<string>; memberKnown?: boolean; memberPoints?: number; pointsPaused?: boolean },
): string[] => {
  const flags = new Set<string>()
  if (Date.parse(p.order.createdAt) - ctx.receivedAt.getTime() > CLOCK_SKEW_TOLERANCE_MS) flags.add('clock_skew')
  for (const it of p.items) {
    if (it.menuItemId && !ctx.knownMenuItemIds.has(it.menuItemId)) flags.add('menu_item_missing')
  }
  if (p.order.employeeId && !ctx.knownEmployeeIds.has(p.order.employeeId)) flags.add('unknown_employee')
  if (p.order.memberId && ctx.memberKnown === false) flags.add('unknown_member')
  const redeemed = p.order.pointsRedeemed ?? 0
  if (redeemed > 0) {
    // Potongan sudah diberikan ke pelanggan: order tetap diterima, pemilik meninjau.
    if (ctx.pointsPaused) flags.add('points_frozen')
    if (ctx.memberPoints !== undefined && redeemed > ctx.memberPoints) flags.add('points_insufficient')
  }
  return [...flags]
}
