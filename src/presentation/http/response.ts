import { t, type TSchema } from 'elysia'

/** Envelope sukses: { data }. */
export const ok = <T>(data: T) => ({ data })

export const Envelope = <T extends TSchema>(schema: T, description?: string) =>
  t.Object({ data: schema }, description ? { description } : {})

export const OkSchema = t.Object({ ok: t.Literal(true) })

export const ErrorSchema = t.Object(
  {
    error: t.Object({
      code: t.String({ description: 'Kode mesin, mis. VALIDATION_ERROR, NOT_FOUND', examples: ['NOT_FOUND'] }),
      message: t.String({ description: 'Pesan untuk manusia (Bahasa Indonesia)', examples: ['Data tidak ditemukan'] }),
      details: t.Optional(t.Any({ description: 'Untuk VALIDATION_ERROR: [{ path, message }]' })),
    }),
  },
  { title: 'Error' },
)

const ERROR_TEXT: Record<number, string> = {
  400: 'Isian tidak valid: `VALIDATION_ERROR` (details berisi path dan pesan) atau `INVALID_BODY`.',
  401: 'Token tidak ada, salah, atau kedaluwarsa: `UNAUTHORIZED` / `INVALID_CREDENTIALS`.',
  403: 'Token valid tetapi tidak berhak: `FORBIDDEN`.',
  404: 'Data tidak ditemukan atau milik tenant lain: `NOT_FOUND`.',
  409: 'Bentrok dengan data yang ada (nama/kode kembar, sudah dibatalkan, batas perangkat).',
  410: 'Sudah tidak berlaku (mis. undangan dibatalkan/kedaluwarsa).',
  422: 'Isian sah tetapi melanggar aturan bisnis (mis. rentang tanggal, menu tidak dikenal).',
}

/** Respons error untuk dokumentasi OpenAPI: `...Errors(400, 401, 404)` di `response`. */
export const Errors = (...codes: (keyof typeof ERROR_TEXT)[]) =>
  Object.fromEntries(codes.map((c) => [c, t.Object(ErrorSchema.properties, { description: ERROR_TEXT[c] })])) as Record<
    number,
    typeof ErrorSchema
  >
