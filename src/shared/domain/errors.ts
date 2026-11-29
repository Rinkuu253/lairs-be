/**
 * Error domain/aplikasi. Lapisan presentasi memetakan ini ke status HTTP
 * dan envelope { error: { code, message, details? } }.
 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const unauthorized = (message = 'Token tidak valid atau kedaluwarsa') =>
  new AppError('UNAUTHORIZED', message, 401)

export const forbidden = (message = 'Tidak punya akses') => new AppError('FORBIDDEN', message, 403)

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} tidak ditemukan`, 404)

export const conflict = (code: string, message: string) => new AppError(code, message, 409)

export const unprocessable = (code: string, message: string, details?: unknown) =>
  new AppError(code, message, 422, details)
