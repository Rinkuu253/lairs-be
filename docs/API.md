# Kontrak API Laris v1

Status: FINAL, disepakati thread frontend dan backend. Salinan kerja ada di folder project `api/api-contract.md`; keduanya dijaga sama.

## Umum

- Base URL: `/api/v1`. JSON, `camelCase`.
- Uang: bilangan bulat rupiah. ID: UUIDv7 dibuat di perangkat. Waktu: ISO 8601 dengan offset.
- Sukses: `{ "data": ... }`. Gagal: `{ "error": { "code": "STRING", "message": "teks", "details"?: any } }` dengan status HTTP yang sesuai (400 validasi, 401 token, 403, 404, 409, 422).
- Token pemilik: `Authorization: Bearer <accessToken>`.
- Token perangkat kasir: `Authorization: Device <deviceToken>`.
- CORS: izinkan `http://localhost:5173` dan domain produksi frontend.

## Auth pemilik (tenant)

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| POST | `/auth/register` | `{ cafeName, ownerName, email, password }` | `AuthSession` |
| POST | `/auth/login` | `{ email, password }` | `AuthSession` |
| POST | `/auth/refresh` | `{ refreshToken }` | `{ accessToken, refreshToken }` |
| POST | `/auth/logout` | `{ refreshToken }` | `{ ok: true }` |
| GET | `/auth/me` | | `{ tenant, owner }` |

`AuthSession = { accessToken, refreshToken, tenant: { id, name, onboardedAt }, owner: { id, name, email } }`

`tenant.onboardedAt`: ISO string atau `null`. Null = akun baru yang belum menyelesaikan onboarding (lihat bagian Onboarding pemilik). Juga dikirim di `/auth/me`.

## Perangkat

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| POST | `/devices` (token pemilik) | `{ name, code }` | `{ device: { id, name, code }, deviceToken }` |
| GET | `/devices` | | `Device[]` |
| DELETE | `/devices/:id` | | `{ ok: true }` (mencabut deviceToken, mengakhiri sesi karyawan di perangkat itu) |

Maksimal 5 perangkat aktif per akun (2026-12-17). Lihat bagian Dua lapis sesi.

`code` 2 sampai 6 huruf/angka kapital, unik per tenant (contoh `KSR1`). Dipakai di nomor struk `KSR1-20261129-0043`.

## Sinkronisasi (token perangkat)

### `GET /sync/pull?since=<cursor>`

```json
{
  "data": {
    "cursor": "opaque-string",
    "serverTime": "2026-11-29T21:10:00+07:00",
    "tenant": { "id": "...", "name": "Kopi Mat" },
    "categories": [{ "id": "...", "name": "Kopi", "sort": 1, "deleted": false }],
    "menuItems": [{ "id": "...", "categoryId": "...", "name": "Kopi Susu Gula Aren", "price": 22000, "available": true, "deleted": false,
                    "addons": [{ "id": "...", "name": "Extra shot", "price": 5000 }] }],
    "employees": [{ "id": "...", "name": "Rina", "role": "kasir", "pinHash": "hex", "pinSalt": "hex", "active": true }],
    "receiptSettings": { "...": "lihat ReceiptSettings" },
    "outletProfile": { "...": "lihat OutletProfile" },
    "addons": [], "discounts": []
  }
}
```

`since` kosong = tarik semua. Baris yang dihapus dikirim dengan `deleted: true`.

PIN diverifikasi lokal di perangkat (offline). `pinHash = hex(PBKDF2-SHA256(pin, hexToBytes(pinSalt), 100000 iterasi, 32 byte))`. `role`: `kasir | supervisor | pemilik`.

### `POST /sync/push`

```json
{ "entries": [{ "id": "uuidv7", "type": "order.paid", "entityId": "uuidv7", "payload": {}, "createdAt": "..." }] }
```

Respons: `{ "data": { "results": [{ "id": "uuidv7", "status": "ok|duplicate|conflict|rejected", "reason"?: "teks" }] } }`.
Idempoten berdasarkan `entries[].id`. Transaksi `order.paid` tidak pernah ditolak karena konflik, hanya ditandai (`conflict`). `rejected` hanya untuk data tidak valid; entri yang ditolak belum tersimpan dan boleh dikirim ulang dengan `id` yang sama (diproses lagi, bukan dijawab `duplicate`).

Tipe entri: `order.paid`, `order.voided`, `order.refunded`, `shift.opened`, `shift.closed`.

Payload `order.paid`:

```json
{
  "order": { "id": "...", "number": "KSR1-20261129-0043", "deviceId": "...", "shiftId": "...", "employeeId": "...",
             "orderType": "dine_in|take_away|online", "table": null,
             "subtotal": 76000, "serviceCharge": 3800, "tax": 7980, "rounding": 20, "total": 87800,
             "createdAt": "...", "paidAt": "..." },
  "items": [{ "id": "...", "menuItemId": null, "isCustom": true, "name": "Teh tarik less sugar",
              "unitPrice": 18000, "menuPrice": null, "priceChanged": false, "qty": 1, "note": null,
              "addons": [{ "addonId": null, "name": "Extra keju", "price": 5000, "isCustom": true }],
              "lineTotal": 23000 }],
  "payments": [{ "id": "...", "method": "cash|qris|edc", "amount": 87800, "received": 100000, "change": 12200, "reference": null }]
}
```

Payload `shift.opened`: `{ id, employeeId, deviceId, openedAt, openingCash }`.
Payload `shift.closed`: `{ id, closedAt, closingCash, expectedCash, difference }`.
Payload `order.voided` / `order.refunded`: `{ id, orderId, amount, reason, approvedBy (employeeId supervisor), createdAt }`.

## Dashboard dan admin (token pemilik)

| Method | Path | Keterangan |
|---|---|---|
| GET | `/dashboard/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` | `DashboardSummary` |
| GET | `/orders?from&to&page&limit` | daftar transaksi |
| GET/POST | `/categories` | |
| PATCH/DELETE | `/categories/:id` | |
| GET/POST | `/menu-items` | body `{ categoryId, name, price, available, addons[], addonIds[], addonGroupIds[] }` |
| PATCH/DELETE | `/menu-items/:id` | |
| GET/POST | `/employees` | POST `{ name, role, pin }` (pin polos 4 digit; server menyimpan hash) |
| PATCH | `/employees/:id` | `{ name?, role?, pin?, active? }` |
| GET/PUT | `/settings/receipt` | `ReceiptSettings` |
| GET/PUT | `/settings/outlet` | `OutletProfile` (lihat bagian Profil outlet) |

`DashboardSummary`:

```json
{ "omzet": 3845000, "trxCount": 112, "avgTicket": 34300, "customAmount": 186000, "customShare": 0.048,
  "deltaPct": 0.12,
  "daily": [{ "date": "2026-11-29", "omzet": 3845000 }],
  "topItems": [{ "name": "Kopi Susu Gula Aren", "qty": 48, "omzet": 1056000, "isCustom": false }],
  "heatmap": [{ "dow": 6, "hour": 19, "count": 14.5 }],
  "payments": [{ "method": "qris", "amount": 2000000, "count": 58 }],
  "review": { "customCount": 6, "customAmount": 186000, "priceChangedCount": 2, "priceChangedDiff": -7000, "voidCount": 1, "voidAmount": 48000 },
  "unsyncedDevices": [{ "code": "KSR2", "lastSyncAt": "..." }] }
```

`ReceiptSettings` (sejak 2026-12-02 identitas outlet pindah ke `OutletProfile`):

```json
{ "printLogo": true, "header": "Buka setiap hari 08.00-23.00",
  "footer": "Terima kasih sudah mampir!", "serviceOn": true, "servicePct": 5,
  "taxOn": true, "taxType": "PB1|PPN", "taxPct": 10, "priceIncludesTax": false, "roundTo100": true,
  "showCashier": true, "showOrderType": true, "showAddons": true }
```

Urutan hitung: subtotal, service dari subtotal, pajak dari (subtotal + service), lalu pembulatan ke Rp100 terdekat bila aktif.

## Tambahan backend

Semua tambahan di bawah bersifat opsional atau menambah field, jadi klien yang mengikuti bagian di atas tetap jalan. Implementasi: repo `lairs-be`, dokumentasi interaktif OpenAPI di `GET /docs` (JSON di `/docs/json`).

### Rumus hitung (wajib identik di frontend)

Semua bilangan bulat rupiah. `round` = `Math.round` (setengah ke atas).

```
addonSum   = jumlah addons[].price
lineTotal  = (unitPrice + addonSum) * qty - (item.discount ?? 0)
subtotal   = jumlah lineTotal - (order.discount ?? 0)
service    = serviceOn ? round(subtotal * servicePct / 100) : 0
base       = subtotal + service
tax        = !taxOn ? 0
           : priceIncludesTax ? round(base * taxPct / (100 + taxPct))   // bagian pajak di dalam harga
           : round(base * taxPct / 100)
sebelumBulat = priceIncludesTax ? base : base + tax
total      = roundTo100 ? round(sebelumBulat / 100) * 100 : sebelumBulat
rounding   = total - sebelumBulat   // bisa negatif
```

Contoh: subtotal 76000, service 5% = 3800, PB1 10% dari 79800 = 7980, sebelum bulat 87780, total 87800, rounding 20.

Implementasi acuan: `src/shared/domain/pricing.ts` (`calculateTotals`), dengan tes di `tests/pricing.test.ts`.

### Field opsional di payload `order.paid`

- `order.discount` (default 0): diskon per nota, dikurangkan dari subtotal.
- `order.taxIncluded` (default false): isi `true` bila `priceIncludesTax` aktif. Server lalu mengecek `total = subtotal + serviceCharge + rounding` (pajak tidak ditambahkan lagi).
- `items[].discount` (default 0): diskon per item.
- `items[].categoryName`: salinan nama kategori untuk laporan. Item custom otomatis "Custom".

### Cek server pada `order.paid`

Ditolak (`rejected`, alasan di `reason`) bila:
- `entityId` tidak sama dengan `order.id`, atau `order.deviceId` bukan perangkat pengirim.
- `order.number` tidak diawali `<kode perangkat>-`.
- `lineTotal`, `subtotal`, atau `total` tidak sesuai rumus di atas.
- Jumlah `payments[].amount` tidak sama dengan `total`, atau untuk tunai `change != received - amount`.
- Item custom punya `menuItemId`, item menu tanpa `menuItemId`, atau `priceChanged=true` tanpa `menuPrice` (harga asli).
- Payload tidak sesuai skema. Satu entri rusak hanya membuat entri itu `rejected`, entri lain tetap diproses.

Diterima tetapi ditandai (`conflict`, dengan `flags: string[]`):
- `menu_item_missing`: menu sudah dihapus di dashboard.
- `clock_skew`: `createdAt` lebih dari 10 menit di depan jam server.
- `unknown_employee`: `employeeId` tidak dikenal.
- `receipt_number_conflict`: nomor struk sudah dipakai order lain. Server menyimpan nomor pengganti berakhiran (`KSR1-20261129-0001-2`) dan mengirimnya di `results[].number`.
- `points_frozen`, `points_insufficient`: lihat Tukar poin.
- `approver_not_supervisor` (pada void/refund): `approvedBy` kosong atau berperan kasir.

`order.voided` memakai sisa nominal yang belum direfund (field `amount` diabaikan); void kedua untuk order yang sama dijawab `duplicate`. Total refund tidak boleh melebihi total bayar. `shift.closed` ditolak bila `difference != closingCash - expectedCash` atau shift belum pernah dibuka. Maksimal 100 entri per push.

### Tambahan respons

- `GET /sync/pull` juga mengirim `device: { id, code, name }`. `categories[]` dan `menuItems[]` membawa `updatedAt`. Pakai `cursor` dari respons sebagai `since` berikutnya (cursor sengaja mundur 5 detik, jadi upsert berdasarkan `id`).
- `Device` = `{ id, name, code, lastSyncAt, createdAt }`.
- `GET /employees` tidak pernah mengirim `pinHash`/`pinSalt`; itu hanya ada di `/sync/pull`. PIN wajib 6 digit (keputusan Mat 2026-12-17; sebelumnya 4 sampai 6).
- `DashboardSummary` tambahan: `orderTypes: [{ orderType, amount, count }]`; `review` juga berisi `refundCount`, `refundAmount`, `discountTotal`, `flaggedCount`; `unsyncedDevices[]` berisi `{ code, name, lastSyncAt }` untuk perangkat yang tidak sinkron lebih dari 15 menit. `deltaPct` bernilai `null` bila periode pembanding kosong. `heatmap.dow`: 0 = Minggu sampai 6 = Sabtu, `hour` jam lokal outlet. Omzet = total order lunas yang tidak dibatalkan, dikurangi refund, termasuk service tetapi **tidak termasuk pajak** (`total - tax`; keputusan Mat 2026-11-30). Berlaku juga untuk `daily[].omzet`, `avgTicket`, `deltaPct`, `customShare`. Rentang maksimal 366 hari.
- ~~Satu perangkat kasir per outlet~~ diganti 2026-12-17: maksimal 5 perangkat aktif per akun (lihat Dua lapis sesi). QRIS hanya statis, tanpa QRIS dinamis.
- Hari bisnis: zona `Asia/Jakarta`, berakhir 04.00. Penjualan 01.30 masuk hari sebelumnya.

### Endpoint tambahan (token pemilik)

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/orders?from&to&page&limit` | | `{ items: OrderRow[], page, limit, total }` |
| GET | `/orders/:id` | | `{ order, items, payments, events }` |
| POST | `/orders/:id/void` | `{ reason }` | detail order |
| POST | `/orders/:id/refund` | `{ amount, reason }` | detail order |
| POST | `/settings/outlet/logo` | multipart, field `file` (PNG/JPEG/WebP, maks 512 KB) | `{ logoUrl }` (dulu `/settings/receipt/logo`) |

`OrderRow = { id, number, deviceCode, employeeName, orderType, table, total, status: paid|voided|refunded, flags, paidAt }`.

### Kode error

`VALIDATION_ERROR` (400, `details: [{ path, message }]`), `INVALID_BODY` (400), `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `NOT_FOUND` (404), `EMAIL_TAKEN` (409), `DEVICE_CODE_TAKEN` (409), `DEVICE_LIMIT_REACHED` (409, sudah 5 perangkat aktif di akun; `details.devices` berisi daftarnya, cabut dulu lewat `DELETE /devices/:id`), `REGISTRATION_CLOSED` (403), `EMPLOYEE_LIMIT_REACHED` (409), `EMPLOYEE_SESSION_ACTIVE` (409, `details.session`), `EMPLOYEE_INACTIVE` (403), `ALREADY_VOIDED` (409), `CATEGORY_NOT_FOUND`, `INVALID_AMOUNT`, `INVALID_RANGE`, `INVALID_FILE_TYPE`, `FILE_TOO_LARGE` (422), `INTERNAL_ERROR` (500).

## Pesanan ojol (keputusan Mat 2026-11-30)

API GoFood/GrabFood/ShopeeFood tidak terbuka untuk umum, jadi pesanan ojol diinput manual oleh kasir.

- `order.orderType = "online"` wajib disertai `order.channel`: `"gofood" | "grabfood" | "shopeefood"`. Untuk tipe lain `channel = null` (field opsional, default null).
- Metode bayar baru `payments[].method = "ojol"`: `amount = total`, `received = null`, `change = null`, `reference` opsional (ID pesanan dari aplikasi ojol). Ditolak bila `method = "ojol"` tetapi `orderType != "online"`.
- Harga ojol: `menuItems[].onlinePrice` (rupiah, nullable). Bila terisi, item menu di pesanan online memakai harga itu dan `menuPrice` diisi `onlinePrice` (jadi `priceChanged=false`). Bila null, pakai `price`. CRUD `/menu-items` menerima `onlinePrice`.
- Service charge tidak dikenakan untuk `orderType = "online"` (service = 0); pajak tetap mengikuti pengaturan. Rumus lain tidak berubah.
- `DashboardSummary.channels: [{ channel, amount, count }]` (amount = omzet tanpa pajak). `payments[]` bisa berisi `ojol`.
- Server menolak (`rejected`): `orderType=online` tanpa `channel`, `channel` pada tipe selain online, `serviceCharge != 0` pada pesanan online, dan metode `ojol` pada tipe selain online. (Sudah diterapkan backend 2026-11-30.)

## Master data lanjutan (2026-12-01)

Semua endpoint di bawah memakai token pemilik. Teks error dalam Bahasa Indonesia; frontend menerjemahkan lewat `code`.

### Meja

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/tables` | | `DiningTable[]` (yang belum dihapus, urut `sort`, lalu `name`) |
| POST | `/tables` | `{ name, area?, sort?, active? }` | `DiningTable` (201) |
| PATCH | `/tables/:id` | `{ name?, area?, sort?, active? }` | `DiningTable` |
| DELETE | `/tables/:id` | | `{ ok: true }` (soft delete) |

`DiningTable = { id, name, area: string | null, sort, active, deleted, updatedAt }`.

- `name` 1 sampai 20 karakter, unik per tenant tanpa beda huruf besar di antara meja yang belum dihapus (`409 TABLE_NAME_TAKEN`). `area` opsional maks 30 karakter (mis. Indoor, Teras); string kosong disimpan `null`.
- `sort` kosong saat tambah = paling akhir.
- `active=false`: meja tidak muncul di pilihan kasir tetapi tetap ada di dashboard.
- Kasir memilih meja saat pesanan "Makan di sini"; nama meja disalin ke `order.table` (string, tidak berubah walau meja diganti nama). Bila belum ada meja, kasir boleh mengetik nomor meja bebas.

### Pengaturan pembayaran

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/settings/payment` | | `PaymentSettings` |
| PUT | `/settings/payment` | `PaymentSettings` | `PaymentSettings` (sudah dirapikan) |

```json
{ "qrisOn": true, "qrisLabel": "Kopi Mat", "edcOn": true, "edcBanks": ["BCA", "Mandiri"],
  "ojolOn": true, "channels": { "gofood": true, "grabfood": false, "shopeefood": true }, "openBillOn": false }
```

- Tunai selalu aktif. Belum pernah disimpan = nilai bawaan: semua metode dan kanal aktif, `qrisLabel` kosong, `edcBanks` kosong.
- `qrisLabel` maks 60 karakter (nama merchant QRIS statis). `edcBanks` maks 10, tiap nama maks 30; server membuang spasi, nama kosong, dan duplikat.
- `ojolOn=false` atau semua kanal mati: tipe pesanan "Ojek online" disembunyikan di kasir.
- Kasir yang memilih bank EDC mengisi `payments[].reference` dengan `"<bank> <kode approval>"` (maks 40 karakter).
- Pengaturan ini hanya mengatur tampilan kasir. `/sync/push` tidak menolak order dengan metode atau kanal yang kini dimatikan, karena order offline bisa dibuat sebelum pengaturan berubah.

### Tambahan `/sync/pull`

- `tables: DiningTable[]`, perubahan sejak `since` (yang dihapus dikirim dengan `deleted: true`).
- `paymentSettings: PaymentSettings`, selalu dikirim penuh.

### Perubahan perilaku

- `DELETE /categories/:id` ditolak `409 CATEGORY_IN_USE` bila kategori masih punya menu yang belum dihapus.
- Kode error baru: `TABLE_NAME_TAKEN` (409), `CATEGORY_IN_USE` (409).
- Karyawan tidak dihapus, hanya dinonaktifkan (`PATCH /employees/:id { active: false }`), supaya riwayat transaksi tetap menunjuk ke orangnya. Nama dan peran bisa diubah lewat endpoint yang sama.
- Perangkat: `GET /devices` dan `DELETE /devices/:id` dipakai halaman Perangkat di dashboard.

## Profil outlet, add-on bersama, diskon (2026-12-02)

Semua endpoint di bawah memakai token pemilik. Migrasi backend `0003_outlet_addons_discounts`.

### Profil outlet

Identitas outlet dipisah dari pengaturan struk. `ReceiptSettings` **tidak lagi** berisi `logoUrl`, `name`, `address`, `contact`, `npwp`; migrasi memindahkan nilai lama ke profil outlet (`contact` lama menjadi `social`).

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/settings/outlet` | | `OutletProfile` (belum pernah disimpan = nama tenant, sisanya kosong) |
| PUT | `/settings/outlet` | `OutletProfile` | `OutletProfile` (dirapikan: spasi dibuang, email huruf kecil) |
| POST | `/settings/outlet/logo` | multipart, field `file` (PNG/JPEG/WebP, maks 512 KB) | `{ logoUrl }` (menggantikan `/settings/receipt/logo`) |

```json
{ "name": "Kopi Mat", "address": "Jl. Contoh No. 12, Bandung", "phone": "0812-0000-0000",
  "social": "IG @kopimat", "email": "", "npwp": "", "logoUrl": null }
```

- `name` 1 sampai 60 karakter (frontend membatasi 32 agar muat satu baris struk), wajib (`422 NAME_REQUIRED` bila kosong). Menyimpan profil juga mengganti nama tenant dan outlet (v1: satu outlet per tenant).
- Struk mencetak: nama, alamat, `phone · social`, `NPWP <npwp>`, lalu `ReceiptSettings.header`. `email` tidak dicetak.

`ReceiptSettings` sekarang:

```json
{ "printLogo": true, "header": "Buka setiap hari 08.00-23.00", "footer": "Terima kasih sudah mampir!",
  "serviceOn": true, "servicePct": 5, "taxOn": true, "taxType": "PB1|PPN", "taxPct": 10,
  "priceIncludesTax": false, "roundTo100": true, "showCashier": true, "showOrderType": true, "showAddons": true }
```

`GET /settings/receipt` yang belum pernah disimpan mengembalikan nilai bawaan (bukan 404).

### Add-on bersama

Satu daftar add-on dipakai banyak menu. Add-on per menu (`menuItems[].addons`) tetap ada untuk add-on khusus satu menu.

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/addons` | | `SharedAddon[]` (belum dihapus, urut `sort`, lalu `name`) |
| POST | `/addons` | `{ name, price, available?, sort? }` | `SharedAddon` (201) |
| PATCH | `/addons/:id` | `{ name?, price?, available?, sort? }` | `SharedAddon` |
| DELETE | `/addons/:id` | | `{ ok: true }` (soft delete) |

`SharedAddon = { id, name, price, available, sort, deleted, updatedAt }`. `name` 1 sampai 60, `price` rupiah >= 0, `sort` kosong saat tambah = paling akhir.

- `menuItems[].addonIds: string[]` (default `[]`) menunjuk add-on bersama. POST/PATCH `/menu-items` menerima `addonIds` (maks 50). Server membuang id kembar dan menolak id yang tidak ada atau sudah dihapus (`422 ADDON_NOT_FOUND`).
- Kasir menawarkan add-on bersama yang `available && !deleted` (urut `sort`), lalu add-on khusus menu. Id yang sudah dihapus diabaikan.
- Di order, add-on bersama dicatat seperti add-on biasa: `{ addonId: <id add-on bersama>, name, price, isCustom: false }` (nama dan harga disalin).

### Kategori add-on (2026-12-22)

Migrasi backend `0010_addon_groups`. Kategori berisi pilihan sendiri (nama, harga, tersedia) dan aturan pilih. Terpisah dari add-on bersama di atas, yang selalu opsional.

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/addon-groups` | | `AddonGroup[]` (belum dihapus, urut `sort`, lalu `name`) |
| POST | `/addon-groups` | `{ name, required?, multiple?, maxSelect?, options[], sort? }` | `AddonGroup` (201) |
| PATCH | `/addon-groups/:id` | sebagian field di atas | `AddonGroup` |
| DELETE | `/addon-groups/:id` | | `{ ok: true }` (soft delete) |

`AddonGroup = { id, name, required, multiple, maxSelect: number|null, options: { id, name, price, available }[], sort, deleted, updatedAt }`.

- `required`: kasir wajib memilih minimal satu. `multiple=false`: pilih satu. `multiple=true`: boleh lebih dari satu, `maxSelect` opsional (2 sampai 50, `null` = tanpa batas). Untuk `multiple=false` server selalu menyimpan `maxSelect: null`.
- `options` 1 sampai 50, `price` rupiah >= 0 (0 = gratis). PATCH `options` mengganti seluruh daftar; sertakan `id` pilihan lama supaya tetap sama.
- `menuItems[].addonGroupIds: string[]` (default `[]`, maks 50). Id yang tidak ada atau sudah dihapus ditolak `422 ADDON_GROUP_NOT_FOUND`.
- `/sync/pull` mengirim `addonGroups: AddonGroup[]`, perubahan sejak `since` (yang dihapus dikirim `deleted: true`).
- Kasir menampilkan pilihan yang `available`. Kategori yang semua pilihannya habis tidak ditampilkan dan tidak menahan pesanan.
- Aturan wajib dan batas dijaga di layar kasir. Server tidak menolak order yang melanggarnya, supaya order offline tetap masuk saat aturan baru berubah.
- Di order, pilihan dicatat seperti add-on biasa: `{ addonId: <id pilihan>, name, price, isCustom: false }`.

### Diskon

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/discounts` | | `Discount[]` (belum dihapus, urut `sort`, lalu `name`) |
| POST | `/discounts` | `{ name, kind, value, scope, maxAmount?, active?, sort? }` | `Discount` (201) |
| PATCH | `/discounts/:id` | sebagian field di atas | `Discount` |
| DELETE | `/discounts/:id` | | `{ ok: true }` (soft delete) |

`Discount = { id, name, kind: "percent"|"amount", value, scope: "order"|"item", maxAmount: number|null, active, sort, deleted, updatedAt }`.

- `name` 1 sampai 40 (tercetak di struk). `percent`: `value` 1 sampai 100. `amount`: `value` rupiah >= 1. Di luar itu `422 INVALID_DISCOUNT`.
- `maxAmount` hanya untuk `percent` (batas potongan); untuk `amount` server selalu menyimpan `null`.
- `scope=item`: dipilih per baris pesanan. `scope=order`: dipilih untuk seluruh pesanan. `active=false`: tidak tampil di kasir.

Rumus potongan (identik FE `src/domain/entities/discount.ts` dan BE `src/modules/discounts/domain/discount.ts`):

```
potongan(d, base) = base <= 0 ? 0 : min(base, min(kind=percent ? round(base * value / 100) : value, maxAmount ?? ∞))
item.discount  = potongan(diskon item, (unitPrice + addonSum) * qty)
order.discount = potongan(diskon pesanan, jumlah lineTotal)   // setelah diskon item
```

Lalu rumus hitung biasa: `subtotal = jumlah lineTotal - order.discount`, service dari subtotal, pajak dari subtotal + service.

Payload `order.paid` (field opsional baru):
- `order.discountName`, `order.discountId`: nama diskon pesanan (disalin) dan id master; `discountId = null` untuk diskon manual kasir.
- `items[].discountName`, `items[].discountId`: sama, untuk diskon item.

Server menolak (`rejected`) bila: `items[].discount` melebihi `(unitPrice + addonSum) * qty`, `order.discount` melebihi jumlah `lineTotal`, atau diskon > 0 tanpa `discountName`.

Siapa boleh: semua kasir boleh memakai diskon master dan diskon manual, tanpa PIN (default, sama seperti ubah harga). Potongan tercatat di order dan `DashboardSummary.review.discountTotal` (diskon item + pesanan).

Struk: diskon item dicetak di bawah barisnya (`Diskon <nama>  -5.000`), lalu `Subtotal` (sebelum diskon pesanan), `Diskon <nama>  -X`, service, pajak, pembulatan, total.

### Tambahan `/sync/pull`

- `outletProfile: OutletProfile`, selalu dikirim penuh.
- `addons: SharedAddon[]` dan `discounts: Discount[]`, perubahan sejak `since` (yang dihapus dikirim `deleted: true`).
- `receiptSettings` selalu terisi (nilai bawaan bila belum pernah disimpan).

Kode error baru: `NAME_REQUIRED`, `ADDON_NOT_FOUND`, `INVALID_DISCOUNT` (422).

## Member pelanggan (2026-12-02)

Opsional: transaksi tetap sah tanpa member. Migrasi backend `drizzle/0004_members.sql`.

### Member (token pemilik)

| Method | Path | Body / query | Respons `data` |
|---|---|---|---|
| GET | `/members?q=` | `q` opsional: cari nama atau no HP (minimal 3 angka) | `Member[]` (belum dihapus, urut nama) |
| GET | `/members/:id` | | `{ member: Member, orders: MemberOrder[] }` (50 transaksi terakhir) |
| POST | `/members` | `{ name, phone, email?, birthDate?, note? }` | `Member` (201) |
| PATCH | `/members/:id` | sebagian field di atas | `Member` |
| DELETE | `/members/:id` | | `{ ok: true }` (soft delete) |
| GET | `/settings/member` | | `MemberSettings` |
| PUT | `/settings/member` | `MemberSettings` | `MemberSettings` |

`Member = { id, name, phone, email|null, birthDate: "YYYY-MM-DD"|null, note|null, points, visitCount, totalSpent, lastVisitAt|null, joinedAt, deleted, updatedAt }`

`MemberOrder = { id, number, paidAt, total, pointsEarned, pointsRedeemed, itemCount, voided, refunded }`

`MemberSettings = { pointsOn: boolean, earnMode: "amount"|"item", pointsPerAmount: integer >= 100, earnPoints: integer 1-1000, redeemOn: boolean, pointValue: integer >= 1 }`, bawaan `{ pointsOn: true, earnMode: "amount", pointsPerAmount: 100, earnPoints: 1, redeemOn: false, pointValue: 1 }` (belanja Rp100 = 1 poin, 1 poin = Rp1). Di body PUT, `earnMode`, `earnPoints`, `redeemOn`, dan `pointValue` opsional (tidak dikirim = nilai tersimpan dipertahankan).

- `phone` dinormalisasi: angka saja, `+62`/`62` jadi `0`, awalan `8` jadi `08`, harus 9 sampai 15 digit (`422 INVALID_PHONE`). Unik per tenant di antara member yang belum dihapus (`409 MEMBER_PHONE_TAKEN`).
- Statistik tidak disimpan, dihitung dari `orders` dengan `member_id` yang tidak dibatalkan: `points = jumlah pointsEarned - jumlah pointsRedeemed`, `visitCount = jumlah order`, `totalSpent` = rumus omzet dashboard (total tanpa pajak, dikurangi refund proporsional), `lastVisitAt = paidAt terakhir`. Batal order otomatis menarik poin yang didapat dan mengembalikan poin yang ditukar. Refund sebagian tidak mengubah poin.
- Hapus member: tidak bisa dipilih lagi, poinnya hilang dari daftar; order lama tetap menyimpan `memberName`.

Rumus poin (identik FE `src/domain/entities/member.ts` dan BE `src/modules/members/domain/member.ts`):

```
// subtotal = setelah diskon dan tukar poin, sebelum service dan pajak
pointsEarned = 0                                      bila !pointsOn, tanpa member, atau subtotal <= 0
             = floor(order.subtotal / pointsPerAmount) * earnPoints bila earnMode "amount" (tiap Rp X dapat Y poin)
             = jumlah items[].qty                      bila earnMode "item" (1 poin per item, add-on tidak dihitung)
```

### Tukar poin dan poin dibekukan (2026-12-23)

Migrasi backend `0011_member_points_redeem` (kolom `orders.points_redeemed`, `orders.points_discount`, `member_settings.points_pauses`).

Rumus tukar poin (kasir, identik untuk semua perangkat):

```
dasar          = jumlah lineTotal - order.discount
maksPoin       = min(saldo poin member, floor(dasar / pointValue))
pointsDiscount = pointsRedeemed * pointValue
order.subtotal = dasar - pointsDiscount        // service, pajak, dan poin baru dihitung dari sini
```

- Hanya tersedia bila `pointsOn` dan `redeemOn` menyala, pesanan punya member, dan bukan pesanan ojol.
- `order.paid` menerima `order.pointsRedeemed` dan `order.pointsDiscount` (opsional, bawaan 0). Ditolak bila tanpa `memberId`, hanya salah satu yang terisi, atau potongan melebihi dasar.
- Potongan poin terpisah dari `order.discount`, tetapi ikut `review.discountTotal` di dashboard.
- `pointsOn: false` = poin **dibekukan**: tidak bertambah, tidak bisa ditukar, saldo tidak hilang, dan aktif lagi saat dinyalakan. Tidak ada kedaluwarsa poin.
- Server mencatat rentang waktu poin mati. Order dengan `paidAt` di dalamnya disimpan dengan `pointsEarned = 0`, juga bila baru dikirim setelah poin dinyalakan lagi.
- Ditandai (`conflict`, tetap disimpan): `points_frozen` (poin ditukar saat dibekukan, perangkat offline belum tahu), `points_insufficient` (poin yang ditukar melebihi saldo, mis. ditukar di dua perangkat offline; saldo jadi minus sampai member mengumpulkan lagi).

### Payload `order.paid` (field opsional baru)

- `order.memberId: uuid|null`, `order.memberName: string|null` (disalin, wajib bila ada `memberId`), `order.pointsEarned: integer >= 0` (dihitung perangkat).
- Ditolak (`rejected`): `memberId` tanpa `memberName`, `pointsEarned > 0` tanpa `memberId`, `pointsEarned` melebihi batas wajar (10 x subtotal, atau jumlah item).
- Ditandai (`conflict`, flag `unknown_member`): `memberId` tidak dikenal server (tetap disimpan).
- Setiap order/batal/refund untuk member menyentuh `members.updated_at`, jadi statistik baru ikut `/sync/pull` berikutnya.

### Entri sinkron baru `member.created`

Kasir boleh mendaftarkan member (bisa offline). Id dibuat perangkat. Entri dikirim lewat outbox sebelum `order.paid` yang memakainya (urutan UUIDv7).

```
{ id, type: "member.created", entityId: <member id>, createdAt,
  payload: { id, name (1-60), phone, email?, birthDate?, note?, createdAt } }
```

- `entityId` harus sama dengan `payload.id`. Id sudah ada: `duplicate`. No HP tidak valid: `rejected`.
- No HP sudah dipakai member lain: tetap disimpan, status `conflict` flag `member_phone_taken` (pemilik merapikan di dashboard).

### Diskon khusus member

`Discount.membersOnly: boolean` (bawaan `false`), juga di body POST/PATCH `/discounts`. Kasir hanya menampilkan diskon ini bila pesanan punya member, dan melepasnya saat member dilepas. Server tidak menolak order yang memakainya tanpa member (pengaturan bisa berubah saat perangkat offline).

### Tambahan `/sync/pull`

- `members: Member[]`, perubahan sejak `since` (dihapus dikirim `deleted: true`), lengkap dengan statistik.
- `memberSettings: MemberSettings`, selalu dikirim.

Perangkat menambahkan sendiri order yang belum terkirim ke statistik member dari server, supaya poin tidak "mundur" sebelum antrean terkirim.

### Lain-lain

- `GET /orders` baris punya `memberName`. `GET /orders/:id` membawa `memberId`, `memberName`, `pointsEarned`, `pointsRedeemed`, `pointsDiscount`.
- Struk: bila ada member, dicetak `Tukar N poin -Rp` di rincian total, `Member <nama>`, `Poin didapat +N`, dan `Total poin` (perkiraan perangkat).
- Kode error baru: `INVALID_PHONE` (422), `MEMBER_PHONE_TAKEN` (409), `INVALID_MEMBER_SETTINGS` (422).

## Pajak per produk, absensi, rekap kas, pesanan tersimpan (2026-12-17)

Backend kini menjadi sumber kebenaran untuk data yang sebelumnya hanya ada di perangkat (localStorage/IndexedDB). Migrasi: `drizzle/0005_taxes_attendance_cash_saved.sql` (jalankan `bun run db:migrate` saat deploy). Dokumentasi interaktif lengkap di `GET /docs` (Scalar, tema ElysiaJS), JSON di `/docs/json`. ERD: https://claude.ai/artifact/FptN8qtgMR2Lk73oVabwiq

### Pajak per produk (token pemilik)

| Method | Path | Keterangan |
|---|---|---|
| GET | `/tax-rules` | `TaxRule[]` hidup, urut sort |
| POST | `/tax-rules` | `{ name, pct, nature?, isService?, active?, appliesToAllItems?, appliesToCustom?, menuItemIds? \| productIds?, sort? }` |
| PATCH | `/tax-rules/:id` | sebagian field; `menuItemIds`/`productIds` mengganti seluruh daftar menu |
| DELETE | `/tax-rules/:id` | soft delete |
| GET | `/reports/taxes?from&to` | `{ rows: [{ name, pct, included, isService, orderCount, amount }], totalTax, totalService }` dari rincian pajak order; order batal tidak dihitung |

`TaxRule = { id, name, pct (0-100, 2 desimal), nature: "exclusive"|"inclusive", isService, active, appliesToAllItems, appliesToCustom, menuItemIds[], productIds[], sort, deleted, updatedAt }`.
`productIds` sama dengan format frontend: id menu yang kena pajak (sudah diperluas bila `appliesToAllItems`) ditambah `"manual"` bila berlaku untuk item custom. Body boleh mengirim `productIds` format ini sebagai ganti `menuItemIds` + `appliesToCustom`. `isService` bawaan: nama berisi "service"/"layanan".

Bawaan tenant baru dan tenant lama (lewat migrasi): PB1 (Pajak Restoran) 10% dan Service 5%, di luar harga, semua menu + item custom, aktif; PPN 11% nonaktif. Menu tidak dikenal: `422 MENU_ITEM_NOT_FOUND`.

Rumus (identik frontend `calculateTotalsWithTaxes`, backend `src/shared/domain/pricing.ts`): semua aturan aktif dihitung paralel dari baris yang kena aturan × rasio diskon pesanan; di luar harga `round(dasar × pct / 100)`, termasuk harga `round(dasar × pct / (100 + pct))`; `serviceCharge` = aturan service di luar harga; `tax` = jumlah pajak di luar harga bukan service, atau jumlah yang termasuk harga bila tidak ada; `taxIncluded` true hanya bila semua pajak termasuk harga. Pesanan ojol (`online`) bebas pajak dan service (harga ojol sudah final). Pembulatan Rp100 setelah pajak. Pengaturan pajak/service di `/settings/receipt` tidak dipakai lagi untuk hitungan.

### `order.paid`: `taxBreakdown` (opsional)

```
taxBreakdown: [{ taxId, name, pct, amount, included, isService }]   // TaxLineBreakdown frontend
```

Bila dikirim, server menyimpan ke tabel `order_taxes` dan mengecek: jumlah service di luar harga = `serviceCharge`; pajak (aturan di atas) = `tax`; `taxIncluded` cocok; pesanan online wajib kosong. Tidak cocok: `rejected`. `taxId` yang bukan UUID (id lokal lama seperti `tax-pb1`) diterima dan disimpan `null`. `GET /orders/:id` membawa `taxBreakdown`.

### Entri sinkron baru

Semua: `entityId` harus sama dengan `payload.id`; id yang sudah diterima dijawab `duplicate`.

| type | payload | catatan |
|---|---|---|
| `shift.opening_cash_changed` | `{ id, shiftId, employeeId?, openingCash, reason?, changedAt }` | modal awal diubah di Rekap Kas. Server menyimpan nilai lama + baru dan memperbarui `shifts.opening_cash`. Shift belum ada / milik perangkat lain / sudah ditutup: `rejected` |
| `cash.recorded` | `{ id, shiftId, employeeId?, type: "in"\|"out", amount (≥1), note (1-120), createdAt }` | kas masuk/keluar operasional |
| `cash.removed` | `{ id, removedAt }` | catatan kas dihapus kasir (tetap disimpan dengan `removedAt`) |
| `attendance.clock_in` | `{ id, employeeId, clockInAt }` | karyawan tidak dikenal atau masih punya sesi terbuka: `rejected` |
| `attendance.clock_out` | `{ id (sesi), employeeId, clockOutAt }` | sesi tidak ada / sudah pulang dengan waktu lain / sebelum masuk: `rejected` |
| `saved_order.saved` | `{ id, customerName, savedAt, orderType, channel, table, lines[] (OrderLine, ≥1), orderDiscount?, member?, employeeId? }` | "Simpan pesanan" = tahan keranjang, BUKAN open bill; tetap bayar di depan |
| `saved_order.closed` | `{ id, closedAt, reason: "loaded"\|"deleted" }` | dibuka lagi ke keranjang atau dihapus |

Urutan outbox: `shift.opened` sebelum `shift.opening_cash_changed`/`cash.*`; `attendance.clock_in` sebelum `clock_out`; `saved_order.saved` sebelum `closed`.

### Tambahan `/sync/pull`

- `taxRules: TaxRule[]`, selalu daftar lengkap (bukan perubahan saja): ganti seluruh aturan pajak di perangkat.
- `savedOrders: SavedOrder[]`: tanpa `since` hanya yang `open`; dengan `since` yang berubah (status `loaded`/`deleted` = hapus dari perangkat). `SavedOrder` = bentuk frontend `{ id, customerName, isMember, savedAt, lines, orderType, channel, table, orderDiscount, member }` + `{ employeeId, deviceId, itemCount, status, closedAt, updatedAt }`.

### Endpoint baru (token pemilik)

| Method | Path | Keterangan |
|---|---|---|
| GET | `/shifts?from&to` | ringkasan per shift: modal awal, `cashSales`, `cashIn`, `cashOut`, `orderCount`, `omzet` (total − pajak), `closingCash`, `expectedCash`, `difference`, dan `serverExpectedCash` = modal + tunai + kas masuk − kas keluar |
| GET | `/shifts/:id` | `{ shift, cashMovements[], openingCashChanges[], payments[] }` |
| GET | `/attendances?from&to&employeeId?` | `{ items: [{ employeeName, role, deviceCode, businessDate, clockInAt, clockOutAt, durationSec }], summary: [{ employeeId, days, sessions, totalSec, open }] }` |
| GET | `/saved-orders?status?` | maksimal 500 terbaru |

Tanggal = hari bisnis zona outlet, berakhir 04.00. Kode error baru: `MENU_ITEM_NOT_FOUND` (422).

## Onboarding pemilik (2026-12-17)

Setelah `POST /auth/register`, tenant belum punya karyawan sehingga belum ada yang bisa masuk kasir dengan PIN. Frontend menampilkan onboarding selama `tenant.onboardedAt` null. Migrasi `0006_onboarding` menambah kolom `tenants.onboarded_at`; tenant lama yang sudah punya karyawan otomatis dianggap selesai.

| Method | Path (token pemilik) | Body | Respons `data` |
|---|---|---|---|
| GET | `/onboarding` | | `{ onboardedAt, ownerEmployee: Employee \| null, progress }` |
| PUT | `/onboarding/owner` | `{ name, pin }` | `Employee` (peran `pemilik`) |
| POST | `/onboarding/complete` | | `{ onboardedAt }` |

- `progress = { ownerPin, outletProfile, device, menu, employees }` (boolean): PIN pemilik ada, profil outlet punya alamat atau telepon, ada perangkat aktif, ada menu, ada karyawan aktif selain pemilik. Dipakai untuk melanjutkan onboarding.
- `PUT /onboarding/owner` idempoten: membuat karyawan `pemilik` bila belum ada, selain itu mengganti nama dan PIN-nya. PIN 6 digit. Ikut ke perangkat lewat `/sync/pull`.
- `POST /onboarding/complete` ditolak `422 OWNER_PIN_REQUIRED` bila belum ada PIN pemilik. Memanggil ulang mengembalikan waktu yang sama.
- Langkah lain memakai endpoint biasa: profil outlet `PUT /settings/outlet`, perangkat `POST /devices`, menu `/categories` + `/menu-items`, karyawan `POST /employees`, metode bayar `PUT /settings/payment`.
- Frontend: ganti akun kafe (tenant lain atau mode lain) mengosongkan data kerja lokal di perangkat (menu, karyawan, transaksi, antrean, keranjang, pajak lokal, absensi, rekap kas). Pengaturan printer, bahasa, dan tema tetap.

## PIN 6 digit (2026-12-17)

Semua PIN karyawan (`POST/PATCH /employees`, `PUT /onboarding/owner`) wajib tepat 6 digit angka; 4 digit ditolak `400`. Frontend juga menolak PIN mudah ditebak (semua angka sama, atau berurutan seperti 123456/654321). PIN lama 4 digit di server tidak ada (belum ada karyawan saat perubahan); di mode lokal, akun demo memakai PIN contoh 6 digit yang baru.

## Dua lapis sesi dan pendaftaran akun (2026-12-17)

Keputusan Mat 2026-12-17. Menggantikan aturan lama "1 perangkat kasir per outlet". Migrasi `0007_employee_sessions` (tabel `employee_sessions`).

### Konfigurasi publik dan pendaftaran

| Method | Path | Respons `data` |
|---|---|---|
| GET | `/config` (tanpa token) | `{ allowRegister, limits: { devices: 5, employees: 5, employeeSessionStaleMinutes: 720 } }` |

- Env backend `ALLOW_REGISTER` (bawaan `false` sejak 2026-12-18, lihat Undangan; `true` = daftar publik dibuka). Saat mati, `POST /auth/register` ditolak `403 REGISTRATION_CLOSED` walau frontend dipaksa; login akun lama tetap jalan.
- Frontend membaca `/config` di halaman masuk dan menyembunyikan "Daftarkan kafe" bila `allowRegister` false (atau bila `/config` tidak bisa dibaca). Mode lokal tanpa server tidak terpengaruh.

### Lapis 1: sesi akun kafe = perangkat terdaftar

- Pemilik masuk dengan email + kata sandi lalu mendaftarkan perangkat (`POST /devices`). Perangkat aktif = sesi akun di perangkat itu.
- Maksimal **5 perangkat aktif per akun**. Perangkat keenam: `409 DEVICE_LIMIT_REACHED`, `details = { limit, devices: Device[] }` supaya frontend bisa langsung menawarkan cabut salah satu (`DELETE /devices/:id`, token pemilik dari login barusan).
- Mencabut perangkat juga mengakhiri sesi karyawan di perangkat itu (`device_revoked`).

### Lapis 2: sesi user/karyawan (PIN)

- Maksimal **5 karyawan aktif per akun** (pemilik, supervisor, kasir). `POST /employees`, `PATCH /employees/:id { active: true }` (mengaktifkan lagi), dan `PUT /onboarding/owner` (saat membuat) ditolak `409 EMPLOYEE_LIMIT_REACHED` (`details.limit`) bila sudah 5. Karyawan nonaktif tidak dihitung.
- **Satu karyawan hanya boleh aktif di satu perangkat** ("tidak boleh nabrak"). PIN tetap dicek di perangkat (offline); server mencatat klaim sesinya.

| Method | Path | Token | Body | Respons `data` |
|---|---|---|---|---|
| POST | `/employee-sessions` | perangkat | `{ employeeId, startedAt?, force? }` | `EmployeeSession` (201) |
| POST | `/employee-sessions/:id/heartbeat` | perangkat | | `EmployeeSession` |
| POST | `/employee-sessions/:id/end` | perangkat | | `{ ok: true }` (idempoten) |
| GET | `/employee-sessions` | pemilik | | `EmployeeSession[]` aktif |
| DELETE | `/employee-sessions/:id` | pemilik | | `{ ok: true }` (`ended_by_owner`) |

`EmployeeSession = { id, employeeId, employeeName, device: { id, name, code }, startedAt, lastSeenAt, active, endedAt, endReason, endedBy: { id, name, code } | null }`

`endReason`: `logout` (keluar/kunci, atau karyawan lain masuk di perangkat yang sama), `taken_over` (karyawan yang sama masuk di perangkat lain, lihat `endedBy`), `ended_by_owner`, `device_revoked`, `employee_disabled`, `expired` (tanpa heartbeat 12 jam).

Aturan `POST /employee-sessions`:
1. Karyawan tidak ada: `404`; nonaktif: `403 EMPLOYEE_INACTIVE`.
2. Karyawan masih aktif di **perangkat lain** dan heartbeat terakhirnya < 12 jam: `409 EMPLOYEE_SESSION_ACTIVE`, `details.session` = sesi di perangkat lain. Layar PIN menampilkan "Rina sedang masuk di Tablet depan (KSR1) sejak 10.12" dengan pilihan **Batal** atau **Keluarkan dari perangkat itu dan masuk di sini** (ulang dengan `force: true`). Karyawan itu baru saja membuktikan PIN-nya sendiri, jadi boleh mengambil alih sesinya.
3. Sesi lama di perangkat yang sama, atau yang kedaluwarsa (> 12 jam tanpa heartbeat), langsung diganti tanpa 409.
4. Karyawan lain yang masih aktif di perangkat ini diakhiri (`logout`): satu perangkat satu karyawan bertugas.
5. `startedAt` (opsional) = waktu PIN dimasukkan di perangkat; dipotong ke waktu server bila di masa depan.
6. Balapan dua perangkat di milidetik yang sama dijaga indeks unik parsial: yang kalah menerima `409 EMPLOYEE_SESSION_ACTIVE`.

Perilaku perangkat:
- **Online**: setelah PIN benar, klaim sesi dulu. Berhasil → masuk. 409 → konfirmasi ambil alih.
- **Heartbeat**: dikirim tiap siklus sinkron (±30 detik) selama karyawan masuk. `active: false` → layar dikunci ke halaman PIN dengan pesan sesuai `endReason` (mis. "Rina masuk di Tablet 2, jadi keluar dari perangkat ini"). Shift tetap terbuka.
- **Keluar / kunci layar**: `POST /employee-sessions/:id/end` (dicoba ulang di siklus sinkron bila gagal).
- **Offline** (offline first): PIN tetap bisa dipakai tanpa server. Perangkat menyimpan klaim tertunda dengan `startedAt` = waktu PIN. Saat online, klaim dikirim tanpa `force`. Bila 409: `details.session.startedAt` lebih baru dari `startedAt` lokal → perangkat lain login belakangan, perangkat ini mengunci layar; lebih lama → ulang dengan `force: true`. Intinya: **login terakhir menang**, dan selama offline bentrok tidak bisa dicegah, hanya diselesaikan saat tersambung lagi. Transaksi yang dibuat selama itu tetap sah dan tersinkron (tidak ada data yang dibuang).
- Mode lokal/demo (tanpa server): tidak ada sesi karyawan di server.

### Dampak ke sinkronisasi (multi perangkat)

Dengan sampai 5 perangkat menulis bersamaan, aturan yang sudah ada tetap menjaga data:
- Semua entri `/sync/push` idempoten per `entries[].id` (UUIDv7 dari perangkat); kiriman ganda atau balapan dijawab `duplicate`.
- Nomor struk memakai kode perangkat (`KSR1-...`, unik per akun), jadi dua perangkat aktif tidak bisa membuat nomor yang sama. Perangkat yang didaftarkan ulang dengan kode lama melanjutkan urutan dari `receiptSequences`. Shift dan rekap kas per perangkat.
- `saved_order.closed` pertama yang menang; penutupan kedua dari perangkat lain dijawab `duplicate`. Bila nanti pesanan tersimpan dibuka di dua perangkat dan sama-sama dibayar, order kedua ditandai `saved_order_paid_twice` dan bisa di-void dari area kelola (lihat Void transaksi).
- `member.created` dengan nomor HP yang sudah ada ditandai `conflict` (sudah berlaku).
- Master data (menu, pajak, karyawan) diubah dari dashboard lewat REST dan tiba di semua perangkat lewat `/sync/pull` (perubahan terakhir menang).
- Absensi per karyawan: karena satu karyawan hanya aktif di satu perangkat, absen masuk/pulang ganda dari dua perangkat jauh berkurang.


## Void transaksi dari area kelola (2026-12-17)

Keputusan Mat 2026-12-17: transaksi yang salah atau dobel dibatalkan (void) dari area kelola, bukan dicegah dengan penguncian. Migrasi `0008_order_saved_order` (kolom `orders.saved_order_id`, indeks).

| Method | Path (token pemilik) | Body | Respons `data` |
|---|---|---|---|
| GET | `/orders?from&to&page&limit` | | `{ items: OrderRow[], page, limit, total }` |
| GET | `/orders/:id` | | `{ order, items, payments, taxBreakdown, events }` |
| POST | `/orders/:id/void` | `{ reason, approvedBy? }` | detail order (status `voided`) |

- `approvedBy` = id karyawan yang masuk area kelola dengan PIN (pemilik/supervisor aktif). Kasir atau nonaktif: `403 APPROVER_NOT_ALLOWED`. Alasan wajib (1-200 huruf; frontend minimal 3). Void kedua: `409 ALREADY_VOIDED`.
- Tercatat di `order_events` (siapa `approvedBy`, kapan `createdAt`, alasan, `source: "dashboard"`). `events[]` di detail kini membawa `approvedByName`. Order asal tidak dihapus.
- Order batal tidak dihitung di omzet dashboard, laporan server, statistik dan poin member (sudah berlaku sebelumnya).
- `GET /sync/pull` menambah `voidedOrders: [{ orderId, voidedAt, reason }]` (batal sejak `since`; semua bila kosong). Perangkat menandai order lokal `voidedAt`, sehingga laporan, dashboard, dan rekap kas lokal juga tidak menghitungnya.
- `order.paid` menerima `order.savedOrderId` (opsional): pesanan tersimpan asal order. Bila pesanan tersimpan yang sama sudah dibayar lewat order lain yang belum batal, order baru tetap diterima tetapi berstatus `conflict` dengan flag `saved_order_paid_twice`. Area kelola > Transaksi dan void menampilkannya sebagai "Kemungkinan dobel" (filter "Perlu ditinjau").
- Catatan: pesanan tersimpan di frontend saat ini masih per perangkat (IndexedDB), jadi dobel lintas perangkat belum bisa terjadi; penanda ini berjaga untuk saat pesanan tersimpan disinkronkan lewat `/saved-orders`.

## Undangan akun kafe (2026-12-18)

Keputusan Mat: user tidak boleh mendaftar sendiri. Akun kafe baru hanya lewat undangan dari admin platform.

- Admin platform = akun pemilik yang emailnya ada di env `PLATFORM_ADMIN_EMAILS` (dipisah koma). Respons login/`/auth/me`/accept kini punya `owner.isPlatformAdmin: boolean`.
- `ALLOW_REGISTER` bawaan `false`: `POST /auth/register` ditolak `403 REGISTRATION_CLOSED`.
- Tautan: `<APP_URL>/undangan/<token>` (APP_URL bawaan origin CORS pertama). Token acak 32 byte, disimpan hash sha256, jadi tautan hanya tampil sekali (saat buat/terbit ulang). Berlaku `INVITATION_TTL_DAYS` (bawaan 7) hari. Satu undangan aktif per email.
- Email dikirim lewat Resend bila `RESEND_API_KEY` diisi (`MAIL_FROM`), selain itu `emailSent: false` + `emailError` dan admin membagikan tautan manual (salin/WhatsApp).

### Admin platform (token pemilik, selain admin `403 FORBIDDEN`)

| Method | Path | Body | Respons |
|---|---|---|---|
| GET | `/admin/invitations` | | `Invitation[]` terbaru dulu |
| POST | `/admin/invitations` | `{ email, cafeName?, sendEmail? = true }` | 201 `{ invitation, inviteUrl, emailSent, emailError }`; 409 `EMAIL_TAKEN` bila email sudah punya akun |
| POST | `/admin/invitations/:id/renew` | `{ sendEmail? }` | 200 sama seperti di atas; tautan lama mati; 409 `INVITATION_USED` |
| DELETE | `/admin/invitations/:id` | | 200 `Invitation` (status `revoked`); 409 `INVITATION_USED` |

`Invitation = { id, email, cafeName|null, status: 'pending'|'accepted'|'revoked'|'expired', expiresAt, acceptedAt|null, revokedAt|null, createdAt }`

### Penerima (tanpa login)

| Method | Path | Body | Respons |
|---|---|---|---|
| GET | `/invitations/:token` | | `{ email, cafeName|null, expiresAt }` |
| POST | `/invitations/:token/accept` | `{ cafeName, ownerName, password (min 8) }` | 201 `AuthSession` (sama seperti register; `tenant.onboardedAt` null -> onboarding) |

Error penerima: `404 INVITATION_INVALID` (token tidak dikenal), `409 INVITATION_USED`, `410 INVITATION_REVOKED`, `410 INVITATION_EXPIRED`.

Migrasi: `drizzle/0009_invitations.sql` (tabel `invitations`).

## Laporan semua perangkat dan absensi lintas perangkat (2026-12-22)

Tanpa migrasi. Semua angka laporan dari semua perangkat; order batal tidak dihitung.

| Method | Path (token pemilik) | Respons `data` |
|---|---|---|
| GET | `/reports/products?from&to` | `{ from, to, rows: [{ menuItemId|null, isManual, name, categoryId|null, categoryName|null, sold, gross, service, tax, sales }] }`. Semua item custom digabung jadi "Transaksi Manual". Laporan per kategori = jumlahkan per `categoryId`. |
| GET | `/reports/employees?from&to` | `{ from, to, rows: [{ employeeId|null, trxCount, totalSales }] }` |

- `GET /orders` menerima `employeeId` dan `excludeVoided=true`; tiap baris membawa `paymentMethod`.
- `GET /reports/taxes`: order tanpa rincian pajak dijumlahkan di baris `Pajak (tanpa rincian)`, `Pajak termasuk harga (tanpa rincian)`, `Service (tanpa rincian)` dengan `pct` 0.
- `DashboardSummary` tambah `itemsSold` dan `hourly: [{ hour, omzet, count }]`.
- `attendance.clock_in` saat karyawan masih punya sesi terbuka di hari bisnis yang sama dijawab `duplicate` (sebelumnya `rejected`). Sesi terbuka dari hari sebelumnya tidak menghalangi.
- `attendance.clock_out` dengan id sesi yang tidak dikenal menutup sesi terbuka karyawan itu di hari bisnis yang sama (absen pulang dari perangkat lain).
- `/sync/pull` tambah `attendances: [{ id, employeeId, employeeName, role, businessDate, clockInAt, clockOutAt }]`, selalu lengkap: hari bisnis ini + yang belum absen pulang, semua perangkat.

## Transaksi ditolak dan nomor struk (2026-12-23)

Tanpa migrasi.

- `duplicate` hanya berarti entri atau datanya memang sudah tersimpan. Entri yang pernah `rejected` diproses ulang saat dikirim lagi dengan `id` yang sama.
- `/sync/pull` tambah `rejectedEntries: [{ id, reason }]`: entri `order.*` dari perangkat ini yang ditolak dan belum tersimpan. Perangkat yang mencatatnya sebagai terkirim mengembalikannya ke antrean.
- `/sync/pull` tambah `receiptSequences: [{ date: "YYYY-MM-DD", seq }]`: urutan struk tertinggi per tanggal untuk kode perangkat ini, 3 hari terakhir. Perangkat menaikkan penghitung lokalnya bila lebih kecil.
- Nomor yang tetap bentrok tidak menolak transaksi: lihat `receipt_number_conflict` di "Cek server pada `order.paid`".

## Open bill (2026-12-23)

Permintaan Mat 2026-12-23: bayar di akhir sebagai opsi, menggantikan keputusan v1 "hanya bayar di depan". Bawaannya mati. Migrasi `0012_open_bills` (tabel `bills`, kolom `orders.bill_id`).

- Sakelar: `PaymentSettings.openBillOn` (`GET/PUT /settings/payment`, ikut `/sync/pull`). Boleh tidak dikirim di `PUT` (klien lama): nilai tersimpan dipertahankan.
- Mematikan sakelar tidak menghapus bill. Kasir tetap bisa membuka, menambah, membayar, atau membatalkan bill lama, hanya tidak bisa membuka yang baru. Server tetap menerima `bill.saved` dari perangkat yang offline saat pengaturan berubah.
- Pesanan ojol tidak bisa jadi open bill; tetap memakai pesanan tersimpan biasa.

| Entri `/sync/push` | Payload | Catatan |
|---|---|---|
| `bill.saved` | `{ id, customerName, openedAt, savedAt, orderType: "dine_in"\|"take_away", table, lines[], removedLineIds[], orderDiscount?, member?, employeeId? }` | Buka bill atau simpan perubahan. `lines` hanya baris baru/berubah, `removedLineIds` baris yang dihapus kasir |
| `bill.cancelled` | `{ id, cancelledAt, lineIds[], reason, employeeId? }` | Tutup tanpa bayar. `lineIds` = baris yang terlihat kasir |
| `order.paid` | tambahan `order.billId` dan `billLineIds[]` (sejajar `items`) | Bill ditutup dalam transaksi yang sama. `items[].id` harus id baru, bukan id baris bill |

- `/sync/pull` membawa `bills: Bill[]`: tanpa `since` hanya yang `open`, dengan `since` yang berubah (status `paid`/`cancelled` = hapus dari perangkat). `lines` hanya yang belum dibayar.
- Aturan gabung per baris: baris yang sudah dibayar, dihapus, atau dibatalkan tidak hidup lagi oleh perubahan yang terlambat datang. Baris baru yang datang setelah bill dibayar membuat bill terbuka lagi berisi sisa itu saja, tanpa `orderDiscount`.
- Tambahan jumlah pada baris lama dikirim frontend sebagai baris baru, supaya tambahan dari dua perangkat sama-sama terhitung. Baris berdiskon dikirim utuh.
- Bila baris yang sama sudah dibayar lewat order lain, order tetap diterima dengan status `conflict` dan flag `bill_paid_twice`.
- `GET /bills?status?` (token pemilik): maksimal 500 terbaru.
