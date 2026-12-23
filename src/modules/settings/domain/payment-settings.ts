import type { OrderChannel } from '../../../shared/domain/types'

/**
 * Metode bayar yang tampil di kasir. Tunai selalu aktif. QRIS hanya statis dan EDC dicatat manual
 * (belum payment gateway). Pengaturan ini hanya mengatur tampilan kasir; server tetap menerima
 * transaksi offline yang dibuat sebelum pengaturan berubah.
 */
export interface PaymentSettings {
  qrisOn: boolean
  /** Nama merchant QRIS statis, tampil di layar bayar. */
  qrisLabel: string
  edcOn: boolean
  /** Daftar mesin/bank EDC, dipilih kasir dan dicatat di reference pembayaran. */
  edcBanks: string[]
  /** Pesanan ojol (tipe online + metode bayar "ojol"). */
  ojolOn: boolean
  channels: Record<OrderChannel, boolean>
  /** Open bill (bayar di akhir). Bawaannya mati. Mematikan tidak menghapus bill yang belum dibayar. */
  openBillOn: boolean
}

/** `openBillOn` boleh tidak dikirim klien lama: nilai yang tersimpan dipertahankan. */
export type PaymentSettingsInput = Omit<PaymentSettings, 'openBillOn'> & { openBillOn?: boolean }

export const defaultPaymentSettings = (): PaymentSettings => ({
  qrisOn: true,
  qrisLabel: '',
  edcOn: true,
  edcBanks: [],
  ojolOn: true,
  channels: { gofood: true, grabfood: true, shopeefood: true },
  openBillOn: false,
})

/** Bank EDC dirapikan: spasi dibuang, kosong dibuang, duplikat (tanpa beda huruf besar) dibuang. */
export const normalizePaymentSettings = (s: PaymentSettings): PaymentSettings => {
  const seen = new Set<string>()
  const edcBanks = s.edcBanks
    .map((b) => b.trim())
    .filter((b) => b && !seen.has(b.toLowerCase()) && seen.add(b.toLowerCase()))
  return { ...s, qrisLabel: s.qrisLabel.trim(), edcBanks }
}
