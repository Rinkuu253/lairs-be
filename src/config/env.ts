/**
 * Konfigurasi aplikasi dari environment variable.
 * Satu-satunya tempat yang membaca process.env.
 */
const required = (key: string, fallback?: string): string => {
  const value = process.env[key] ?? fallback
  if (value === undefined || value === '') {
    throw new Error(`Environment variable ${key} wajib diisi`)
  }
  return value
}

export interface AppConfig {
  port: number
  databaseUrl: string
  jwtSecret: string
  accessTokenTtlSeconds: number
  refreshTokenTtlDays: number
  corsOrigins: string[]
  uploadDir: string
  publicBaseUrl: string
  /**
   * ALLOW_REGISTER: boleh mendaftarkan akun kafe baru lewat `POST /auth/register`.
   * Bawaan false: akun baru hanya lewat undangan dari admin platform.
   */
  allowRegister: boolean
  /** PLATFORM_ADMIN_EMAILS: email akun pemilik (dipisah koma) yang boleh mengundang akun kafe baru. */
  platformAdminEmails: string[]
  /** APP_URL: alamat frontend untuk tautan undangan. Bawaan: origin CORS pertama. */
  appUrl: string
  /** INVITATION_TTL_DAYS: masa berlaku tautan undangan (hari). */
  invitationTtlDays: number
  /** RESEND_API_KEY + MAIL_FROM: kirim email undangan lewat Resend. Kosong = tautan disalin manual. */
  resendApiKey: string
  mailFrom: string
}

/** "false", "0", "no", "off" (huruf besar/kecil bebas) = mati; kosong = pakai bawaan. */
const flag = (key: string, fallback: boolean) => {
  const v = process.env[key]?.trim().toLowerCase()
  if (!v) return fallback
  return !['false', '0', 'no', 'off'].includes(v)
}

const list = (key: string) =>
  (process.env[key] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

export const loadConfig = (): AppConfig => ({
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL', 'postgres://laris:laris@localhost:5432/laris'),
  jwtSecret: required(
    'JWT_SECRET',
    process.env.NODE_ENV === 'production' ? undefined : 'dev-secret-ganti-di-produksi',
  ),
  accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 3600),
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 30),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
  allowRegister: flag('ALLOW_REGISTER', false),
  platformAdminEmails: list('PLATFORM_ADMIN_EMAILS').map((e) => e.toLowerCase()),
  appUrl: (process.env.APP_URL?.trim() || list('CORS_ORIGINS')[0] || 'http://localhost:5173').replace(/\/+$/, ''),
  invitationTtlDays: Number(process.env.INVITATION_TTL_DAYS ?? 7),
  resendApiKey: process.env.RESEND_API_KEY?.trim() ?? '',
  mailFrom: process.env.MAIL_FROM?.trim() || 'Laris <onboarding@resend.dev>',
})
