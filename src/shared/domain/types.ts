export type Rupiah = number

export type EmployeeRole = 'kasir' | 'supervisor' | 'pemilik'
export const EMPLOYEE_ROLES: EmployeeRole[] = ['kasir', 'supervisor', 'pemilik']

export type PaymentMethod = 'cash' | 'qris' | 'edc' | 'ojol'
export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'qris', 'edc', 'ojol']

/** Pesanan ojol diinput manual oleh kasir (API ojol hanya untuk mitra POS resmi). */
export type OrderChannel = 'gofood' | 'grabfood' | 'shopeefood'
export const ORDER_CHANNELS: OrderChannel[] = ['gofood', 'grabfood', 'shopeefood']

export type OrderType = 'dine_in' | 'take_away' | 'online'
export const ORDER_TYPES: OrderType[] = ['dine_in', 'take_away', 'online']

export type SyncEntryType =
  | 'order.paid'
  | 'order.voided'
  | 'order.refunded'
  | 'shift.opened'
  | 'shift.closed'
  | 'member.created'
  | 'attendance.clock_in'
  | 'attendance.clock_out'
  | 'shift.opening_cash_changed'
  | 'cash.recorded'
  | 'cash.removed'
  | 'saved_order.saved'
  | 'saved_order.closed'
  | 'bill.saved'
  | 'bill.cancelled'

export const SYNC_ENTRY_TYPES: SyncEntryType[] = [
  'order.paid',
  'order.voided',
  'order.refunded',
  'shift.opened',
  'shift.closed',
  'member.created',
  'attendance.clock_in',
  'attendance.clock_out',
  'shift.opening_cash_changed',
  'cash.recorded',
  'cash.removed',
  'saved_order.saved',
  'saved_order.closed',
  'bill.saved',
  'bill.cancelled',
]

export type SyncResultStatus = 'ok' | 'duplicate' | 'conflict' | 'rejected'
