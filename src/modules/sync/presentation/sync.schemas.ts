import { t, type Static } from 'elysia'
import { TypeCompiler } from '@sinclair/typebox/compiler'

const Uuid = t.String({ format: 'uuid' })
const Rupiah = t.Integer({ description: 'Rupiah, bilangan bulat' })
const NonNeg = t.Integer({ minimum: 0 })
const IsoTime = t.String({ format: 'date-time' })
const Nullable = <T extends Parameters<typeof t.Nullable>[0]>(s: T) => t.Union([s, t.Null()])

export const PaidOrderPayload = t.Object({
  order: t.Object({
    id: Uuid,
    number: t.String({ minLength: 1, maxLength: 40 }),
    deviceId: Uuid,
    shiftId: Nullable(Uuid),
    employeeId: Nullable(Uuid),
    orderType: t.Union([t.Literal('dine_in'), t.Literal('take_away'), t.Literal('online')]),
    channel: t.Optional(Nullable(t.Union([t.Literal('gofood'), t.Literal('grabfood'), t.Literal('shopeefood')]))),
    table: Nullable(t.String({ maxLength: 30 })),
    subtotal: Rupiah,
    discount: t.Optional(NonNeg),
    discountName: t.Optional(Nullable(t.String({ maxLength: 60 }))),
    discountId: t.Optional(Nullable(Uuid)),
    memberId: t.Optional(Nullable(Uuid)),
    memberName: t.Optional(Nullable(t.String({ maxLength: 60 }))),
    pointsEarned: t.Optional(NonNeg),
    pointsRedeemed: t.Optional(t.Integer({ minimum: 0, description: 'Poin yang ditukar di order ini' })),
    pointsDiscount: t.Optional(t.Integer({ minimum: 0, description: 'Potongan rupiah dari poin yang ditukar; mengurangi subtotal' })),
    savedOrderId: t.Optional(Nullable(Uuid)),
    billId: t.Optional(Nullable(Uuid)),
    serviceCharge: NonNeg,
    tax: NonNeg,
    taxIncluded: t.Optional(t.Boolean()),
    rounding: Rupiah,
    total: NonNeg,
    createdAt: IsoTime,
    paidAt: IsoTime,
  }),
  items: t.Array(
    t.Object({
      id: Uuid,
      menuItemId: Nullable(Uuid),
      isCustom: t.Boolean(),
      name: t.String({ minLength: 1, maxLength: 120 }),
      categoryName: t.Optional(Nullable(t.String({ maxLength: 60 }))),
      unitPrice: NonNeg,
      menuPrice: Nullable(NonNeg),
      priceChanged: t.Boolean(),
      qty: t.Integer({ minimum: 1 }),
      discount: t.Optional(NonNeg),
      discountName: t.Optional(Nullable(t.String({ maxLength: 60 }))),
      discountId: t.Optional(Nullable(Uuid)),
      note: Nullable(t.String({ maxLength: 200 })),
      addons: t.Array(
        t.Object({
          addonId: Nullable(t.String()),
          name: t.String({ minLength: 1, maxLength: 60 }),
          price: NonNeg,
          isCustom: t.Boolean(),
        }),
        { maxItems: 30 },
      ),
      lineTotal: Rupiah,
    }),
    { minItems: 1, maxItems: 200 },
  ),
  payments: t.Array(
    t.Object({
      id: Uuid,
      method: t.Union([t.Literal('cash'), t.Literal('qris'), t.Literal('edc'), t.Literal('ojol')]),
      amount: NonNeg,
      received: Nullable(NonNeg),
      change: Nullable(NonNeg),
      reference: Nullable(t.String({ maxLength: 60 })),
    }),
    { minItems: 1, maxItems: 10 },
  ),
  taxBreakdown: t.Optional(
    t.Array(
      t.Object({
        taxId: t.String({ maxLength: 60, description: 'id aturan pajak dari /sync/pull taxRules' }),
        name: t.String({ minLength: 1, maxLength: 60 }),
        pct: t.Number({ minimum: 0, maximum: 100 }),
        amount: NonNeg,
        included: t.Boolean(),
        isService: t.Boolean(),
      }),
      { maxItems: 20, description: 'Rincian pajak/service yang diterapkan (TaxLineBreakdown). Disimpan ke order_taxes.' },
    ),
  ),
  billLineIds: t.Optional(t.Array(Uuid, { maxItems: 500, description: 'Baris open bill (order.billId) yang tercakup pembayaran ini' })),
})

export const OrderEventPayload = t.Object({
  id: Uuid,
  orderId: Uuid,
  amount: NonNeg,
  reason: t.String({ minLength: 1, maxLength: 200 }),
  approvedBy: Nullable(Uuid),
  createdAt: IsoTime,
})

export const ShiftOpenedPayload = t.Object({
  id: Uuid,
  employeeId: Uuid,
  deviceId: Uuid,
  openedAt: IsoTime,
  openingCash: NonNeg,
})

export const ShiftClosedPayload = t.Object({
  id: Uuid,
  closedAt: IsoTime,
  closingCash: NonNeg,
  expectedCash: NonNeg,
  difference: t.Integer(),
})

export const MemberCreatedPayload = t.Object({
  id: Uuid,
  name: t.String({ minLength: 1, maxLength: 60 }),
  phone: t.String({ minLength: 6, maxLength: 20 }),
  email: t.Optional(Nullable(t.String({ maxLength: 120 }))),
  birthDate: t.Optional(Nullable(t.String({ maxLength: 10 }))),
  note: t.Optional(Nullable(t.String({ maxLength: 200 }))),
  createdAt: IsoTime,
})

export const AttendanceClockInPayload = t.Object({
  id: Uuid,
  employeeId: Uuid,
  clockInAt: IsoTime,
})

export const AttendanceClockOutPayload = t.Object({
  id: t.String({ format: 'uuid', description: 'id sesi dari attendance.clock_in' }),
  employeeId: Uuid,
  clockOutAt: IsoTime,
})

export const OpeningCashChangedPayload = t.Object({
  id: Uuid,
  shiftId: Uuid,
  employeeId: t.Optional(Nullable(Uuid)),
  openingCash: t.Integer({ minimum: 0, maximum: 100_000_000 }),
  reason: t.Optional(Nullable(t.String({ maxLength: 200 }))),
  changedAt: IsoTime,
})

export const CashRecordedPayload = t.Object({
  id: Uuid,
  shiftId: Uuid,
  employeeId: t.Optional(Nullable(Uuid)),
  type: t.Union([t.Literal('in'), t.Literal('out')]),
  amount: t.Integer({ minimum: 1, maximum: 100_000_000 }),
  note: t.String({ minLength: 1, maxLength: 120 }),
  createdAt: IsoTime,
})

export const CashRemovedPayload = t.Object({
  id: Uuid,
  removedAt: IsoTime,
})

export const SavedOrderSavedPayload = t.Object({
  id: Uuid,
  customerName: t.String({ minLength: 1, maxLength: 60 }),
  savedAt: IsoTime,
  orderType: t.Union([t.Literal('dine_in'), t.Literal('take_away'), t.Literal('online')]),
  channel: Nullable(t.Union([t.Literal('gofood'), t.Literal('grabfood'), t.Literal('shopeefood')])),
  table: Nullable(t.String({ maxLength: 30 })),
  lines: t.Array(t.Object({ qty: t.Integer({ minimum: 1 }) }, { additionalProperties: true }), { minItems: 1, maxItems: 200 }),
  orderDiscount: t.Optional(t.Unknown()),
  member: t.Optional(Nullable(t.Object({ id: Uuid, name: t.String({ maxLength: 60 }), phone: t.String({ maxLength: 20 }) }))),
  employeeId: t.Optional(Nullable(Uuid)),
})

export const SavedOrderClosedPayload = t.Object({
  id: Uuid,
  closedAt: IsoTime,
  reason: t.Union([t.Literal('loaded'), t.Literal('deleted')]),
})

export const BillSavedPayload = t.Object({
  id: Uuid,
  customerName: t.String({ minLength: 1, maxLength: 60 }),
  openedAt: IsoTime,
  savedAt: IsoTime,
  orderType: t.Union([t.Literal('dine_in'), t.Literal('take_away')]),
  table: Nullable(t.String({ maxLength: 30 })),
  lines: t.Array(t.Object({ id: Uuid, qty: t.Integer({ minimum: 1 }) }, { additionalProperties: true }), {
    maxItems: 200,
    description: 'Hanya baris yang baru atau berubah sejak bill terakhir dibuka di perangkat',
  }),
  removedLineIds: t.Array(Uuid, { maxItems: 200 }),
  orderDiscount: t.Optional(t.Unknown()),
  member: t.Optional(Nullable(t.Object({ id: Uuid, name: t.String({ maxLength: 60 }), phone: t.String({ maxLength: 20 }) }))),
  employeeId: t.Optional(Nullable(Uuid)),
})

export const BillCancelledPayload = t.Object({
  id: Uuid,
  cancelledAt: IsoTime,
  lineIds: t.Array(Uuid, { maxItems: 500, description: 'Baris yang terlihat kasir saat membatalkan' }),
  reason: t.String({ minLength: 1, maxLength: 200 }),
  employeeId: t.Optional(Nullable(Uuid)),
})

export const EntryType = t.Union([
  t.Literal('order.paid'),
  t.Literal('order.voided'),
  t.Literal('order.refunded'),
  t.Literal('shift.opened'),
  t.Literal('shift.closed'),
  t.Literal('member.created'),
  t.Literal('attendance.clock_in'),
  t.Literal('attendance.clock_out'),
  t.Literal('shift.opening_cash_changed'),
  t.Literal('cash.recorded'),
  t.Literal('cash.removed'),
  t.Literal('saved_order.saved'),
  t.Literal('saved_order.closed'),
  t.Literal('bill.saved'),
  t.Literal('bill.cancelled'),
])

/**
 * Bentuk luar entri divalidasi Elysia (400 jika salah). Payload divalidasi
 * per entri, sehingga satu entri rusak hanya membuat entri itu `rejected`
 * dan tidak menahan antrean lainnya.
 */
export const PushBody = t.Object({
  entries: t.Array(
    t.Object({
      id: Uuid,
      type: EntryType,
      entityId: Uuid,
      createdAt: IsoTime,
      payload: t.Unknown({
        description:
          'Isi sesuai type: order.paid → OrderPaidPayload, order.voided/order.refunded → OrderEventPayload, shift.opened → ShiftOpenedPayload, shift.closed → ShiftClosedPayload, shift.opening_cash_changed → ShiftOpeningCashChangedPayload, cash.recorded → CashRecordedPayload, cash.removed → CashRemovedPayload, attendance.clock_in → AttendanceClockInPayload, attendance.clock_out → AttendanceClockOutPayload, saved_order.saved → SavedOrderSavedPayload, saved_order.closed → SavedOrderClosedPayload, bill.saved → BillSavedPayload, bill.cancelled → BillCancelledPayload, member.created → MemberCreatedPayload. entityId harus sama dengan id entitas di payload.',
        examples: [{ id: '0193f0a0-0000-7000-8000-000000000001', employeeId: '0193f0a0-0000-7000-8000-0000000000e1', clockInAt: '2026-12-17T01:00:00.000Z' }],
      }),
    }),
    { maxItems: 100 },
  ),
})

/** Skema payload per tipe entri untuk dokumentasi OpenAPI (components.schemas). */
export const syncPayloadSchemas = {
  OrderPaidPayload: PaidOrderPayload,
  OrderEventPayload,
  ShiftOpenedPayload,
  ShiftClosedPayload,
  ShiftOpeningCashChangedPayload: OpeningCashChangedPayload,
  CashRecordedPayload,
  CashRemovedPayload,
  AttendanceClockInPayload,
  AttendanceClockOutPayload,
  SavedOrderSavedPayload,
  SavedOrderClosedPayload,
  BillSavedPayload,
  BillCancelledPayload,
  MemberCreatedPayload,
}

const payloadCheckers = {
  'order.paid': TypeCompiler.Compile(PaidOrderPayload),
  'order.voided': TypeCompiler.Compile(OrderEventPayload),
  'order.refunded': TypeCompiler.Compile(OrderEventPayload),
  'shift.opened': TypeCompiler.Compile(ShiftOpenedPayload),
  'shift.closed': TypeCompiler.Compile(ShiftClosedPayload),
  'member.created': TypeCompiler.Compile(MemberCreatedPayload),
  'attendance.clock_in': TypeCompiler.Compile(AttendanceClockInPayload),
  'attendance.clock_out': TypeCompiler.Compile(AttendanceClockOutPayload),
  'shift.opening_cash_changed': TypeCompiler.Compile(OpeningCashChangedPayload),
  'cash.recorded': TypeCompiler.Compile(CashRecordedPayload),
  'cash.removed': TypeCompiler.Compile(CashRemovedPayload),
  'saved_order.saved': TypeCompiler.Compile(SavedOrderSavedPayload),
  'saved_order.closed': TypeCompiler.Compile(SavedOrderClosedPayload),
  'bill.saved': TypeCompiler.Compile(BillSavedPayload),
  'bill.cancelled': TypeCompiler.Compile(BillCancelledPayload),
}

export const payloadErrors = (type: Static<typeof EntryType>, payload: unknown): string | null => {
  const checker = payloadCheckers[type]
  if (checker.Check(payload)) return null
  return [...checker.Errors(payload)]
    .slice(0, 5)
    .map((e) => `${e.path || '/'}: ${e.message}`)
    .join('; ')
}

export const PushResult = t.Object({
  id: t.String(),
  status: t.Union([t.Literal('ok'), t.Literal('duplicate'), t.Literal('conflict'), t.Literal('rejected')]),
  reason: t.Optional(t.String()),
  flags: t.Optional(t.Array(t.String())),
  number: t.Optional(t.String({ description: 'Nomor struk pengganti, hanya bila nomor yang dikirim sudah dipakai order lain (`receipt_number_conflict`)' })),
})
