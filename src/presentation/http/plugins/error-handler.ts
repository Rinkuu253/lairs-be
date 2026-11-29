import { Elysia } from 'elysia'
import { AppError } from '../../../shared/domain/errors'

const body = (code: string, message: string, details?: unknown) => ({
  error: details === undefined ? { code, message } : { code, message, details },
})

/** Memetakan semua error ke envelope { error: { code, message, details? } }. */
export const errorHandler = new Elysia({ name: 'error-handler' }).onError(
  { as: 'global' },
  ({ code, error, set }) => {
    if (error instanceof AppError) {
      set.status = error.status
      return body(error.code, error.message, error.details)
    }
    switch (code) {
      case 'VALIDATION': {
        set.status = 400
        const details = error.all.map((e) => ({
          path: 'path' in e ? e.path : undefined,
          message: e.summary ?? e.message,
        }))
        return body('VALIDATION_ERROR', 'Data yang dikirim tidak valid', details)
      }
      case 'NOT_FOUND':
        set.status = 404
        return body('NOT_FOUND', 'Endpoint tidak ditemukan')
      case 'PARSE':
        set.status = 400
        return body('INVALID_BODY', 'Body tidak bisa dibaca')
      default:
        console.error(error)
        set.status = 500
        return body('INTERNAL_ERROR', 'Terjadi kesalahan di server')
    }
  },
)
