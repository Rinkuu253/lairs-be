/**
 * Batas per akun kafe (tenant). Keputusan Mat 2026-12-17:
 * - sesi akun boleh multi perangkat, maksimal 5 perangkat aktif (menggantikan aturan lama 1 perangkat per outlet);
 * - maksimal 5 user/karyawan aktif (pemilik, supervisor, kasir) yang masuk lewat PIN.
 */
export const MAX_ACTIVE_DEVICES = 5
export const MAX_ACTIVE_EMPLOYEES = 5

/**
 * Sesi karyawan yang tidak mengirim heartbeat selama ini dianggap kedaluwarsa:
 * perangkat lain boleh memakai karyawan itu tanpa konfirmasi.
 */
export const EMPLOYEE_SESSION_STALE_MS = 12 * 60 * 60 * 1000
