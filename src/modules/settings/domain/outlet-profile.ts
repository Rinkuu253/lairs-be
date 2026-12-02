/** Identitas outlet. Dipisah dari pengaturan struk; struk membaca nama, alamat, kontak, NPWP, dan logo dari sini. */
export interface OutletProfile {
  name: string
  address: string
  phone: string
  /** Media sosial atau situs, mis. "IG @kopimat". */
  social: string
  email: string
  npwp: string
  logoUrl: string | null
}

export const defaultOutletProfile = (name: string): OutletProfile => ({
  name,
  address: '',
  phone: '',
  social: '',
  email: '',
  npwp: '',
  logoUrl: null,
})

export const normalizeOutletProfile = (p: OutletProfile): OutletProfile => ({
  name: p.name.trim(),
  address: p.address.trim(),
  phone: p.phone.trim(),
  social: p.social.trim(),
  email: p.email.trim().toLowerCase(),
  npwp: p.npwp.trim(),
  logoUrl: p.logoUrl,
})
