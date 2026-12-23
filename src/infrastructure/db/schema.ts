import { sql } from 'drizzle-orm'
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { MemberSettings, PointsPause } from '../../modules/members/domain/member'
import type { OutletProfile } from '../../modules/settings/domain/outlet-profile'
import type { PaymentSettings } from '../../modules/settings/domain/payment-settings'
import type { BillLine } from '../../modules/bills/domain/bill'
import type { ReceiptSettings } from '../../modules/settings/domain/receipt-settings'

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })
const createdAt = () => ts('created_at').notNull().defaultNow()
const updatedAt = () => ts('updated_at').notNull().defaultNow()

// ---------- Tenant dan akun ----------

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  /** Hari bisnis berakhir pada menit ke-N setelah tengah malam (240 = 04.00). */
  businessDayCutoffMinutes: integer('business_day_cutoff_minutes').notNull().default(240),
  /** Diisi saat pemilik menyelesaikan onboarding (PIN pemilik sudah dibuat). Null = tampilkan onboarding. */
  onboardedAt: ts('onboarded_at'),
  createdAt: createdAt(),
})

/** Satu outlet per tenant di v1; kolom outlet disiapkan untuk multi cabang. */
export const outlets = pgTable('outlets', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

/** Pemilik/manajer yang masuk dashboard dengan email + password. */
export const owners = pgTable(
  'owners',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('owners_email_uq').on(sql`lower(${t.email})`)],
)

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    ownerId: uuid('owner_id').notNull().references(() => owners.id),
    tokenHash: text('token_hash').notNull(),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash)],
)

/**
 * Undangan akun kafe. Pendaftaran publik ditutup: admin platform (env PLATFORM_ADMIN_EMAILS)
 * menambahkan email, penerima membuka tautan /undangan/<token> lalu membuat akun pemiliknya.
 * Token hanya disimpan sebagai hash sha256.
 */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey(),
    email: text('email').notNull(),
    /** Usulan nama kafe, boleh diubah penerima saat menerima undangan. */
    cafeName: text('cafe_name'),
    tokenHash: text('token_hash').notNull(),
    invitedByOwnerId: uuid('invited_by_owner_id').references(() => owners.id),
    expiresAt: ts('expires_at').notNull(),
    acceptedAt: ts('accepted_at'),
    acceptedTenantId: uuid('accepted_tenant_id').references(() => tenants.id),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('invitations_token_hash_uq').on(t.tokenHash),
    index('invitations_email_idx').on(sql`lower(${t.email})`),
  ],
)

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    outletId: uuid('outlet_id').notNull().references(() => outlets.id),
    name: text('name').notNull(),
    code: text('code').notNull(),
    tokenHash: text('token_hash').notNull(),
    lastSyncAt: ts('last_sync_at'),
    revokedAt: ts('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('devices_tenant_code_uq').on(t.tenantId, t.code),
    uniqueIndex('devices_token_hash_uq').on(t.tokenHash),
  ],
)

/** Karyawan yang masuk kasir dengan PIN (diverifikasi lokal di perangkat). */
export const employees = pgTable(
  'employees',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    role: text('role').notNull(), // kasir | supervisor | pemilik
    pinHash: text('pin_hash').notNull(),
    pinSalt: text('pin_salt').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('employees_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

/**
 * Sesi karyawan (masuk lewat PIN) di satu perangkat. Satu karyawan hanya boleh punya satu sesi
 * aktif (ended_at null) di seluruh perangkat akun: dijaga indeks unik parsial.
 */
export const employeeSessions = pgTable(
  'employee_sessions',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    employeeId: uuid('employee_id').notNull().references(() => employees.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    startedAt: ts('started_at').notNull(),
    lastSeenAt: ts('last_seen_at').notNull(),
    endedAt: ts('ended_at'),
    /** logout | taken_over | ended_by_owner | device_revoked | employee_disabled | expired */
    endReason: text('end_reason'),
    endedByDeviceId: uuid('ended_by_device_id').references(() => devices.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('employee_sessions_active_uq').on(t.employeeId).where(sql`${t.endedAt} is null`),
    index('employee_sessions_tenant_active_idx').on(t.tenantId, t.endedAt),
    index('employee_sessions_device_idx').on(t.deviceId),
  ],
)

// ---------- Menu ----------

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    sort: integer('sort').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('categories_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

export interface MenuAddon {
  id: string
  name: string
  price: number
}

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    categoryId: uuid('category_id').references(() => categories.id),
    name: text('name').notNull(),
    price: integer('price').notNull(),
    /** Harga khusus pesanan ojol (GoFood/GrabFood/ShopeeFood); null = sama dengan price. */
    onlinePrice: integer('online_price'),
    available: boolean('available').notNull().default(true),
    /** Add-on khusus menu ini (tidak dipakai menu lain). */
    addons: jsonb('addons').$type<MenuAddon[]>().notNull().default([]),
    /** Add-on bersama (tabel addons) yang tampil untuk menu ini. */
    addonIds: jsonb('addon_ids').$type<string[]>().notNull().default([]),
    /** Kategori add-on (tabel addon_groups) yang tampil untuk menu ini. */
    addonGroupIds: jsonb('addon_group_ids').$type<string[]>().notNull().default([]),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('menu_items_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

/** Add-on bersama: satu daftar, dipakai banyak menu lewat menu_items.addon_ids. */
export const addons = pgTable(
  'addons',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    price: integer('price').notNull(),
    available: boolean('available').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('addons_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

export interface AddonGroupOption {
  id: string
  name: string
  price: number
  available: boolean
}

/** Kategori add-on: sekelompok pilihan dengan aturan wajib/opsional dan pilih satu/lebih dari satu. */
export const addonGroups = pgTable(
  'addon_groups',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    required: boolean('required').notNull().default(false),
    multiple: boolean('multiple').notNull().default(false),
    /** Batas pilihan untuk multiple; null = tanpa batas. */
    maxSelect: integer('max_select'),
    options: jsonb('options').$type<AddonGroupOption[]>().notNull().default([]),
    sort: integer('sort').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('addon_groups_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

// ---------- Diskon ----------

/** Diskon/promo yang bisa dipilih kasir. Nilai disalin ke order saat dipakai. */
export const discounts = pgTable(
  'discounts',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    kind: text('kind').notNull(), // percent | amount
    value: integer('value').notNull(),
    scope: text('scope').notNull(), // order | item
    /** Batas potongan untuk diskon persen; null = tanpa batas. */
    maxAmount: integer('max_amount'),
    /** Hanya bisa dipakai bila transaksi punya member. */
    membersOnly: boolean('members_only').notNull().default(false),
    active: boolean('active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('discounts_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

// ---------- Member ----------

/**
 * Member pelanggan (opsional di setiap transaksi). Statistik (poin, kunjungan, total belanja)
 * dihitung dari orders, tidak disimpan di sini. Id boleh dibuat perangkat (daftar offline di kasir).
 * No HP tidak dibuat unik di database karena dua daftar offline bisa bentrok; dashboard yang menolak.
 */
export const members = pgTable(
  'members',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    /** Dinormalisasi: angka saja, diawali 0 (mis. 081234567890). */
    phone: text('phone').notNull(),
    email: text('email'),
    /** YYYY-MM-DD */
    birthDate: text('birth_date'),
    note: text('note'),
    joinedAt: ts('joined_at').notNull().defaultNow(),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('members_tenant_updated_idx').on(t.tenantId, t.updatedAt),
    index('members_tenant_phone_idx').on(t.tenantId, t.phone),
  ],
)

export const memberSettings = pgTable('member_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id),
  data: jsonb('data').$type<MemberSettings>().notNull(),
  /** Rentang waktu poin dimatikan; order yang dibayar di dalamnya tidak menambah poin. */
  pointsPauses: jsonb('points_pauses').$type<PointsPause[]>().notNull().default([]),
  updatedAt: updatedAt(),
})

// ---------- Meja ----------

/** Meja dine-in. Hapus = soft delete agar sampai ke perangkat lewat /sync/pull. */
export const diningTables = pgTable(
  'dining_tables',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    /** Area opsional, mis. Indoor, Outdoor, Lantai 2. */
    area: text('area'),
    sort: integer('sort').notNull().default(0),
    active: boolean('active').notNull().default(true),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('dining_tables_tenant_updated_idx').on(t.tenantId, t.updatedAt),
    uniqueIndex('dining_tables_tenant_name_uq').on(t.tenantId, sql`lower(${t.name})`).where(sql`deleted = false`),
  ],
)

// ---------- Pengaturan pembayaran ----------

export const paymentSettings = pgTable('payment_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id),
  data: jsonb('data').$type<PaymentSettings>().notNull(),
  updatedAt: updatedAt(),
})

// ---------- Profil outlet ----------

/** Identitas outlet (nama, alamat, kontak, NPWP, logo). Dipakai struk dan dashboard. */
export const outletProfiles = pgTable('outlet_profiles', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id),
  data: jsonb('data').$type<OutletProfile>().notNull(),
  updatedAt: updatedAt(),
})

// ---------- Pengaturan struk ----------

export const receiptSettings = pgTable('receipt_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id),
  data: jsonb('data').$type<ReceiptSettings>().notNull(),
  updatedAt: updatedAt(),
})

// ---------- Transaksi ----------

export const shifts = pgTable('shifts', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  deviceId: uuid('device_id').notNull().references(() => devices.id),
  employeeId: uuid('employee_id').notNull(),
  openedAt: ts('opened_at').notNull(),
  openingCash: integer('opening_cash').notNull(),
  closedAt: ts('closed_at'),
  closingCash: integer('closing_cash'),
  expectedCash: integer('expected_cash'),
  difference: integer('difference'),
  receivedAt: ts('received_at').notNull().defaultNow(),
})

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    outletId: uuid('outlet_id').notNull().references(() => outlets.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    shiftId: uuid('shift_id'),
    employeeId: uuid('employee_id'),
    number: text('number').notNull(),
    orderType: text('order_type').notNull(),
    /** Kanal ojol: gofood | grabfood | shopeefood; null untuk pesanan langsung. */
    channel: text('channel'),
    tableName: text('table_name'),
    subtotal: integer('subtotal').notNull(),
    discount: integer('discount').notNull().default(0),
    /** Nama diskon transaksi saat dipakai (disalin), mis. "Member 10%". */
    discountName: text('discount_name'),
    /** Diskon master yang dipakai; null untuk diskon manual. */
    discountId: uuid('discount_id'),
    /** Member transaksi (opsional). Nama disalin agar riwayat tetap terbaca bila member dihapus. */
    memberId: uuid('member_id'),
    memberName: text('member_name'),
    pointsEarned: integer('points_earned').notNull().default(0),
    /** Poin yang ditukar di order ini dan potongannya dalam rupiah (terpisah dari `discount`). */
    pointsRedeemed: integer('points_redeemed').notNull().default(0),
    pointsDiscount: integer('points_discount').notNull().default(0),
    /** Pesanan tersimpan yang dibayar lewat order ini; dipakai menandai pesanan tersimpan yang terbayar dua kali. */
    savedOrderId: uuid('saved_order_id'),
    /** Open bill yang dibayar lewat order ini. */
    billId: uuid('bill_id'),
    serviceCharge: integer('service_charge').notNull(),
    tax: integer('tax').notNull(),
    taxIncluded: boolean('tax_included').notNull().default(false),
    rounding: integer('rounding').notNull(),
    total: integer('total').notNull(),
    /** Selalu 'paid'. Batal/refund dicatat di order_events, order tidak diubah. */
    status: text('status').notNull().default('paid'),
    /** Penanda untuk ditinjau pemilik, mis. clock_skew, menu_item_missing. */
    flags: text('flags').array().notNull().default(sql`'{}'::text[]`),
    createdAt: ts('created_at').notNull(),
    paidAt: ts('paid_at').notNull(),
    receivedAt: ts('received_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('orders_tenant_number_uq').on(t.tenantId, t.number),
    index('orders_tenant_paid_idx').on(t.tenantId, t.paidAt),
    index('orders_tenant_member_idx').on(t.tenantId, t.memberId),
    index('orders_tenant_saved_order_idx').on(t.tenantId, t.savedOrderId),
  ],
)

export interface OrderItemAddon {
  addonId: string | null
  name: string
  price: number
  isCustom: boolean
}

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    tenantId: uuid('tenant_id').notNull(),
    menuItemId: uuid('menu_item_id'),
    isCustom: boolean('is_custom').notNull(),
    name: text('name').notNull(),
    categoryName: text('category_name'),
    unitPrice: integer('unit_price').notNull(),
    /** Harga master saat transaksi, terisi jika kasir mengubah harga. */
    menuPrice: integer('menu_price'),
    priceChanged: boolean('price_changed').notNull().default(false),
    qty: integer('qty').notNull(),
    discount: integer('discount').notNull().default(0),
    discountName: text('discount_name'),
    discountId: uuid('discount_id'),
    note: text('note'),
    addons: jsonb('addons').$type<OrderItemAddon[]>().notNull().default([]),
    lineTotal: integer('line_total').notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
)

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    tenantId: uuid('tenant_id').notNull(),
    method: text('method').notNull(), // cash | qris | edc | ojol (dicatat manual)
    amount: integer('amount').notNull(),
    received: integer('received'),
    change: integer('change'),
    reference: text('reference'),
  },
  (t) => [index('payments_order_idx').on(t.orderId)],
)

/** Catatan batal (void) dan refund. Menunjuk ke order asal. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    type: text('type').notNull(), // void | refund
    amount: integer('amount').notNull(),
    reason: text('reason').notNull(),
    approvedBy: uuid('approved_by'),
    source: text('source').notNull(), // device | dashboard
    flags: text('flags').array().notNull().default(sql`'{}'::text[]`),
    createdAt: ts('created_at').notNull(),
    receivedAt: ts('received_at').notNull().defaultNow(),
  },
  (t) => [
    index('order_events_order_idx').on(t.orderId),
    index('order_events_tenant_received_idx').on(t.tenantId, t.receivedAt),
    // satu void per order, juga saat dua perangkat mengirim bersamaan
    uniqueIndex('order_events_one_void_uq').on(t.orderId).where(sql`type = 'void'`),
  ],
)

/** Log entri outbox yang sudah diterima, kunci idempotensi /sync/push. */
export const syncEntries = pgTable('sync_entries', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  deviceId: uuid('device_id').notNull(),
  type: text('type').notNull(),
  entityId: uuid('entity_id').notNull(),
  status: text('status').notNull(),
  reason: text('reason'),
  receivedAt: ts('received_at').notNull().defaultNow(),
})

// ---------- Pajak per produk (2026-12-17) ----------

/**
 * Aturan pajak dan biaya layanan per produk (Produk -> Pajak di dashboard).
 * Semua aturan aktif dihitung paralel dari harga produk kena pajak setelah diskon.
 * Pesanan ojol bebas pajak dan service (harga ojol sudah final).
 */
export const taxRules = pgTable(
  'tax_rules',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: text('name').notNull(),
    /** Persen, boleh desimal (mis. 11 atau 12.5). */
    pct: numeric('pct', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    /** exclusive = ditambahkan di atas harga; inclusive = sudah termasuk harga produk. */
    nature: text('nature').notNull().default('exclusive'),
    /** Biaya layanan (service charge), bukan pajak. */
    isService: boolean('is_service').notNull().default(false),
    /** Berlaku untuk semua menu, termasuk menu yang dibuat nanti. */
    appliesToAllItems: boolean('applies_to_all_items').notNull().default(false),
    /** Berlaku untuk item custom / tagihan tambahan di kasir ("manual" di frontend). */
    appliesToCustom: boolean('applies_to_custom').notNull().default(false),
    active: boolean('active').notNull().default(true),
    sort: integer('sort').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('tax_rules_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

/** Menu yang kena aturan pajak tertentu (bila applies_to_all_items = false). */
export const taxRuleItems = pgTable(
  'tax_rule_items',
  {
    taxRuleId: uuid('tax_rule_id').notNull().references(() => taxRules.id, { onDelete: 'cascade' }),
    menuItemId: uuid('menu_item_id').notNull().references(() => menuItems.id, { onDelete: 'cascade' }),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  },
  (t) => [primaryKey({ columns: [t.taxRuleId, t.menuItemId] }), index('tax_rule_items_menu_idx').on(t.menuItemId)],
)

/** Rincian pajak/service yang benar-benar diterapkan di satu order (taxBreakdown). */
export const orderTaxes = pgTable(
  'order_taxes',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull().references(() => orders.id),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    /** Aturan sumber; null bila perangkat memakai aturan yang tidak dikenal server. */
    taxRuleId: uuid('tax_rule_id'),
    name: text('name').notNull(),
    pct: numeric('pct', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    included: boolean('included').notNull(),
    isService: boolean('is_service').notNull(),
    amount: integer('amount').notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('order_taxes_order_idx').on(t.orderId), index('order_taxes_tenant_rule_idx').on(t.tenantId, t.taxRuleId)],
)

// ---------- Absensi, rekap kas, pesanan tersimpan (2026-12-17) ----------

/** Absen masuk/pulang karyawan dari perangkat kasir. Satu baris = satu sesi kerja. */
export const attendances = pgTable(
  'attendances',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    outletId: uuid('outlet_id').notNull().references(() => outlets.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    employeeId: uuid('employee_id').notNull().references(() => employees.id),
    /** Hari bisnis (zona outlet, berakhir 04.00) dari clock_in_at. */
    businessDate: date('business_date', { mode: 'string' }).notNull(),
    clockInAt: ts('clock_in_at').notNull(),
    clockOutAt: ts('clock_out_at'),
    receivedAt: ts('received_at').notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('attendances_tenant_date_idx').on(t.tenantId, t.businessDate),
    index('attendances_employee_idx').on(t.employeeId, t.clockInAt),
  ],
)

/** Kas masuk/keluar operasional selama shift (beli es batu, tambah uang kembalian). */
export const cashMovements = pgTable(
  'cash_movements',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    shiftId: uuid('shift_id').notNull().references(() => shifts.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    employeeId: uuid('employee_id'),
    /** in | out */
    type: text('type').notNull(),
    amount: integer('amount').notNull(),
    note: text('note').notNull(),
    createdAt: ts('created_at').notNull(),
    /** Dihapus kasir; baris tetap disimpan untuk jejak. */
    removedAt: ts('removed_at'),
    receivedAt: ts('received_at').notNull().defaultNow(),
  },
  (t) => [index('cash_movements_shift_idx').on(t.shiftId)],
)

/** Riwayat perubahan modal kas awal (diubah dari halaman Rekap Kas setelah shift dibuka). */
export const shiftOpeningCashChanges = pgTable(
  'shift_opening_cash_changes',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    shiftId: uuid('shift_id').notNull().references(() => shifts.id),
    employeeId: uuid('employee_id'),
    previousAmount: integer('previous_amount').notNull(),
    newAmount: integer('new_amount').notNull(),
    reason: text('reason'),
    changedAt: ts('changed_at').notNull(),
    receivedAt: ts('received_at').notNull().defaultNow(),
  },
  (t) => [index('shift_opening_cash_changes_shift_idx').on(t.shiftId)],
)

/**
 * Pesanan tersimpan: keranjang yang ditahan sementara di kasir (BUKAN open bill;
 * tetap bayar di depan). Isi keranjang disimpan apa adanya sebagai jsonb.
 */
export const savedOrders = pgTable(
  'saved_orders',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    outletId: uuid('outlet_id').notNull().references(() => outlets.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    employeeId: uuid('employee_id'),
    customerName: text('customer_name').notNull(),
    memberId: uuid('member_id'),
    orderType: text('order_type').notNull(),
    channel: text('channel'),
    tableName: text('table_name'),
    /** OrderLine[] dari frontend. */
    lines: jsonb('lines').$type<unknown[]>().notNull(),
    /** AppliedDiscount | null */
    orderDiscount: jsonb('order_discount').$type<unknown>(),
    /** OrderMember | null */
    member: jsonb('member').$type<unknown>(),
    itemCount: integer('item_count').notNull(),
    savedAt: ts('saved_at').notNull(),
    /** open | loaded (dibuka lagi ke keranjang) | deleted */
    status: text('status').notNull().default('open'),
    closedAt: ts('closed_at'),
    receivedAt: ts('received_at').notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [index('saved_orders_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)

/** Open bill: dibuka dulu, bisa ditambah dari perangkat mana pun, dibayar di akhir. Opsional per kafe. */
export const bills = pgTable(
  'bills',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    outletId: uuid('outlet_id').notNull().references(() => outlets.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    employeeId: uuid('employee_id'),
    customerName: text('customer_name').notNull(),
    orderType: text('order_type').notNull(),
    tableName: text('table_name'),
    /** Semua baris yang pernah ada beserta statusnya (open | paid | removed | cancelled). */
    lines: jsonb('lines').$type<BillLine[]>().notNull(),
    /** AppliedDiscount | null */
    orderDiscount: jsonb('order_discount').$type<unknown>(),
    /** BillMember | null */
    member: jsonb('member').$type<unknown>(),
    /** open | paid | cancelled */
    status: text('status').notNull().default('open'),
    openedAt: ts('opened_at').notNull(),
    closedAt: ts('closed_at'),
    cancelReason: text('cancel_reason'),
    cancelledBy: uuid('cancelled_by'),
    receivedAt: ts('received_at').notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [index('bills_tenant_updated_idx').on(t.tenantId, t.updatedAt)],
)
