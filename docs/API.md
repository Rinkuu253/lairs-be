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

`AuthSession = { accessToken, refreshToken, tenant: { id, name }, owner: { id, name, email } }`

## Perangkat

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| POST | `/devices` (token pemilik) | `{ name, code }` | `{ device: { id, name, code }, deviceToken }` |
| GET | `/devices` | | `Device[]` |
| DELETE | `/devices/:id` | | `{ ok: true }` (mencabut deviceToken) |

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
    "receiptSettings": { "...": "lihat ReceiptSettings" }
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
Idempoten berdasarkan `entries[].id`. Transaksi `order.paid` tidak pernah ditolak karena konflik, hanya ditandai (`conflict`). `rejected` hanya untuk data tidak valid.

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
| GET/POST | `/menu-items` | body `{ categoryId, name, price, available, addons[] }` |
| PATCH/DELETE | `/menu-items/:id` | |
| GET/POST | `/employees` | POST `{ name, role, pin }` (pin polos 4 digit; server menyimpan hash) |
| PATCH | `/employees/:id` | `{ name?, role?, pin?, active? }` |
| GET/PUT | `/settings/receipt` | `ReceiptSettings` |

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

`ReceiptSettings`:

```json
{ "logoUrl": null, "printLogo": true, "name": "Kopi Mat", "address": "Jl. Contoh No. 12, Bandung",
  "contact": "IG @kopimat", "npwp": "", "header": "Buka setiap hari 08.00-23.00",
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
- `order.number` tidak diawali `<kode perangkat>-`, atau nomor sudah dipakai order lain.
- `lineTotal`, `subtotal`, atau `total` tidak sesuai rumus di atas.
- Jumlah `payments[].amount` tidak sama dengan `total`, atau untuk tunai `change != received - amount`.
- Item custom punya `menuItemId`, item menu tanpa `menuItemId`, atau `priceChanged=true` tanpa `menuPrice` (harga asli).
- Payload tidak sesuai skema. Satu entri rusak hanya membuat entri itu `rejected`, entri lain tetap diproses.

Diterima tetapi ditandai (`conflict`, dengan `flags: string[]`):
- `menu_item_missing`: menu sudah dihapus di dashboard.
- `clock_skew`: `createdAt` lebih dari 10 menit di depan jam server.
- `unknown_employee`: `employeeId` tidak dikenal.
- `approver_not_supervisor` (pada void/refund): `approvedBy` kosong atau berperan kasir.

`order.voided` memakai sisa nominal yang belum direfund (field `amount` diabaikan); void kedua untuk order yang sama dijawab `duplicate`. Total refund tidak boleh melebihi total bayar. `shift.closed` ditolak bila `difference != closingCash - expectedCash` atau shift belum pernah dibuka. Maksimal 100 entri per push.

### Tambahan respons

- `GET /sync/pull` juga mengirim `device: { id, code, name }`. `categories[]` dan `menuItems[]` membawa `updatedAt`. Pakai `cursor` dari respons sebagai `since` berikutnya (cursor sengaja mundur 5 detik, jadi upsert berdasarkan `id`).
- `Device` = `{ id, name, code, lastSyncAt, createdAt }`.
- `GET /employees` tidak pernah mengirim `pinHash`/`pinSalt`; itu hanya ada di `/sync/pull`. PIN boleh 4 sampai 6 digit.
- `DashboardSummary` tambahan: `orderTypes: [{ orderType, amount, count }]`; `review` juga berisi `refundCount`, `refundAmount`, `discountTotal`, `flaggedCount`; `unsyncedDevices[]` berisi `{ code, name, lastSyncAt }` untuk perangkat yang tidak sinkron lebih dari 15 menit. `deltaPct` bernilai `null` bila periode pembanding kosong. `heatmap.dow`: 0 = Minggu sampai 6 = Sabtu, `hour` jam lokal outlet. Omzet = total order lunas yang tidak dibatalkan, dikurangi refund, termasuk service tetapi **tidak termasuk pajak** (`total - tax`; keputusan Mat 2026-11-30). Berlaku juga untuk `daily[].omzet`, `avgTicket`, `deltaPct`, `customShare`. Rentang maksimal 90 hari.
- Satu perangkat kasir per outlet (keputusan Mat 2026-11-30); QRIS hanya statis, tanpa QRIS dinamis.
- Hari bisnis: zona `Asia/Jakarta`, berakhir 04.00. Penjualan 01.30 masuk hari sebelumnya.

### Endpoint tambahan (token pemilik)

| Method | Path | Body | Respons `data` |
|---|---|---|---|
| GET | `/orders?from&to&page&limit` | | `{ items: OrderRow[], page, limit, total }` |
| GET | `/orders/:id` | | `{ order, items, payments, events }` |
| POST | `/orders/:id/void` | `{ reason }` | detail order |
| POST | `/orders/:id/refund` | `{ amount, reason }` | detail order |
| POST | `/settings/receipt/logo` | multipart, field `file` (PNG/JPEG/WebP, maks 512 KB) | `{ logoUrl }` |

`OrderRow = { id, number, deviceCode, employeeName, orderType, table, total, status: paid|voided|refunded, flags, paidAt }`.

### Kode error

`VALIDATION_ERROR` (400, `details: [{ path, message }]`), `INVALID_BODY` (400), `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `NOT_FOUND` (404), `EMAIL_TAKEN` (409), `DEVICE_CODE_TAKEN` (409), `DEVICE_LIMIT_REACHED` (409, sudah ada 1 perangkat aktif di outlet; cabut dulu lewat `DELETE /devices/:id`), `ALREADY_VOIDED` (409), `CATEGORY_NOT_FOUND`, `INVALID_AMOUNT`, `INVALID_RANGE`, `INVALID_FILE_TYPE`, `FILE_TOO_LARGE` (422), `INTERNAL_ERROR` (500).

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
  "ojolOn": true, "channels": { "gofood": true, "grabfood": false, "shopeefood": true } }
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
