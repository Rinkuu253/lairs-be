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
  /** ALLOW_REGISTER: boleh mendaftarkan akun kafe baru lewat `POST /auth/register`. */
  allowRegister: boolean
}

/** "false", "0", "no", "off" (huruf besar/kecil bebas) = mati; kosong = pakai bawaan. */
const flag = (key: string, fallback: boolean) => {
  const v = process.env[key]?.trim().toLowerCase()
  if (!v) return fallback
  return !['false', '0', 'no', 'off'].includes(v)
}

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
  allowRegister: flag('ALLOW_REGISTER', true),
})
