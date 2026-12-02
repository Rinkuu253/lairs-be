/** Isi dan aturan struk. Identitas outlet (nama, alamat, kontak, logo) ada di OutletProfile. */
export interface ReceiptSettings {
  printLogo: boolean
  header: string
  footer: string
  serviceOn: boolean
  servicePct: number
  taxOn: boolean
  taxType: 'PB1' | 'PPN'
  taxPct: number
  priceIncludesTax: boolean
  roundTo100: boolean
  showCashier: boolean
  showOrderType: boolean
  showAddons: boolean
}

export const defaultReceiptSettings = (): ReceiptSettings => ({
  printLogo: true,
  header: '',
  footer: 'Terima kasih sudah mampir!',
  serviceOn: false,
  servicePct: 0,
  taxOn: false,
  taxType: 'PB1',
  taxPct: 10,
  priceIncludesTax: false,
  roundTo100: false,
  showCashier: true,
  showOrderType: true,
  showAddons: true,
})
