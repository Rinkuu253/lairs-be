export interface ReceiptSettings {
  logoUrl: string | null
  printLogo: boolean
  name: string
  address: string
  contact: string
  npwp: string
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

export const defaultReceiptSettings = (name: string): ReceiptSettings => ({
  logoUrl: null,
  printLogo: true,
  name,
  address: '',
  contact: '',
  npwp: '',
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
