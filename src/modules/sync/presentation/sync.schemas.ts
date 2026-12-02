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

export const EntryType = t.Union([
  t.Literal('order.paid'),
  t.Literal('order.voided'),
  t.Literal('order.refunded'),
  t.Literal('shift.opened'),
  t.Literal('shift.closed'),
  t.Literal('member.created'),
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
      payload: t.Unknown(),
    }),
    { maxItems: 100 },
  ),
})

const payloadCheckers = {
  'order.paid': TypeCompiler.Compile(PaidOrderPayload),
  'order.voided': TypeCompiler.Compile(OrderEventPayload),
  'order.refunded': TypeCompiler.Compile(OrderEventPayload),
  'shift.opened': TypeCompiler.Compile(ShiftOpenedPayload),
  'shift.closed': TypeCompiler.Compile(ShiftClosedPayload),
  'member.created': TypeCompiler.Compile(MemberCreatedPayload),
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
})
