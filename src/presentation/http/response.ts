import { t, type TSchema } from 'elysia'

/** Envelope sukses: { data }. */
export const ok = <T>(data: T) => ({ data })

export const Envelope = <T extends TSchema>(schema: T) => t.Object({ data: schema })

export const OkSchema = t.Object({ ok: t.Literal(true) })

export const ErrorSchema = t.Object({
  error: t.Object({ code: t.String(), message: t.String(), details: t.Optional(t.Any()) }),
})
