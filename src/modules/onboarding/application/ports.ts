/** Hal yang sudah disiapkan tenant, untuk melanjutkan onboarding di langkah yang tepat. */
export interface OnboardingProgress {
  /** Ada karyawan aktif berperan pemilik (punya PIN untuk masuk kasir). */
  ownerPin: boolean
  /** Profil outlet punya alamat atau nomor telepon. */
  outletProfile: boolean
  /** Ada perangkat kasir yang belum dicabut. */
  device: boolean
  /** Ada menu yang belum dihapus. */
  menu: boolean
  /** Ada karyawan aktif selain pemilik. */
  employees: boolean
}

export interface OnboardingRepository {
  onboardedAt(tenantId: string): Promise<Date | null>
  markOnboarded(tenantId: string, at: Date): Promise<Date>
  progress(tenantId: string): Promise<OnboardingProgress>
}
