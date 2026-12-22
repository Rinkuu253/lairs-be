# Laris API (lairs-be)

Backend aplikasi kasir Laris untuk kafe/restoran: multi tenant, PIN karyawan, menu, transaksi bayar di depan, item dan add-on custom, pengaturan struk, sinkronisasi offline first, dan dashboard penjualan.

**Stack:** [Bun](https://bun.sh) · [ElysiaJS](https://elysiajs.com) · PostgreSQL · [Drizzle ORM](https://orm.drizzle.team) · validasi skema bawaan Elysia (`t`, TypeBox) · OpenAPI di `/docs`.

Kontrak API: [docs/API.md](docs/API.md). Dokumentasi interaktif (Scalar, tema ElysiaJS): `GET /docs`, spesifikasi OpenAPI di `/docs/json`. ERD dan alur aplikasi: https://claude.ai/artifact/FptN8qtgMR2Lk73oVabwiq. Deploy ke VPS: [deploy/README.md](deploy/README.md).

Modul: auth, devices, employees, menu, discounts, taxes (pajak per produk), tables, members, settings, sync, orders, dashboard, cash (rekap kas dan modal awal), attendance (absensi), saved-orders (pesanan tersimpan), reports (laporan produk dan karyawan).

## Menjalankan

```bash
bun install
cp .env.example .env          # sesuaikan DATABASE_URL dan JWT_SECRET
bun run db:migrate            # buat tabel
bun run dev                   # http://localhost:3000, dokumentasi di /docs
```

Butuh PostgreSQL 14+. Contoh cepat dengan Docker:

```bash
docker run -d --name laris-pg -e POSTGRES_USER=laris -e POSTGRES_PASSWORD=laris -e POSTGRES_DB=laris -p 5432:5432 postgres:16
```

| Perintah | Fungsi |
|---|---|
| `bun run dev` | Server dengan auto reload |
| `bun run start` | Server produksi |
| `bun run db:generate` | Buat file migrasi baru dari `schema.ts` |
| `bun run db:migrate` | Jalankan migrasi |
| `bun run typecheck` | Cek tipe TypeScript |
| `bun test` | Tes unit dan integrasi (butuh database `laris_test`, atur lewat `TEST_DATABASE_URL`) |

## Arsitektur

Clean architecture, dipotong per fitur (modul). Dependensi selalu mengarah ke dalam: presentasi → aplikasi → domain. Infrastruktur mengimplementasikan port milik aplikasi.

```
src/
  main.ts                 titik masuk: baca config, buka DB, listen
  index.ts                titik masuk serverless Vercel: export default app (tanpa listen)
  create-app.ts           rakit Elysia: CORS, OpenAPI, error handler, semua route di /api/v1
  container.ts            composition root: satu-satunya tempat implementasi konkret dirangkai
  config/env.ts           baca environment variable
  shared/
    domain/               error, tipe, rumus hitung struk (pricing.ts)
    application/ports.ts  port lintas modul: IdGenerator, Clock, hasher, token, FileStorage
    infrastructure/       helper SQL hari bisnis
  infrastructure/         implementasi port: Drizzle/Postgres, argon2, PBKDF2, JWT (jose), file lokal
  presentation/http/      plugin auth (Bearer pemilik, Device perangkat), error handler, envelope
  modules/<fitur>/
    domain/               entitas dan aturan murni, tanpa I/O
    application/          use case (service) dan port repository
    infrastructure/       repository Drizzle yang mengimplementasikan port
    presentation/         route Elysia dan skema validasi `t`
```

Modul: `auth`, `devices`, `employees`, `menu`, `tables` (meja), `settings` (struk dan pembayaran), `sync`, `orders`, `dashboard`.

Use case tidak tahu soal HTTP atau Drizzle, jadi bisa dites dengan repository palsu dan ganti database tanpa menyentuh aturan bisnis.

## Konsep penting

- **Offline first.** Perangkat kasir membuat ID sendiri (UUIDv7) dan menyimpan transaksi di IndexedDB. `POST /sync/push` idempoten per ID entri; kirim ulang tidak membuat data ganda.
- **Transaksi lunas tidak pernah diubah.** Batal dan refund dicatat di `order_events` yang menunjuk ke order asal.
- **Konflik tidak menolak uang.** Order lunas yang menyimpang (menu sudah dihapus, jam perangkat salah) tetap diterima dan ditandai untuk ditinjau di dashboard. Yang ditolak hanya data yang hitungannya salah.
- **Item dan add-on custom.** `isCustom: true`, tanpa `menuItemId`. Bila kasir mengubah harga item menu, harga asli disimpan di `menuPrice` dan `priceChanged: true`.
- **PIN karyawan** di-hash PBKDF2-SHA256 (100000 iterasi) dengan format yang sama dengan WebCrypto, sehingga perangkat bisa memverifikasi PIN tanpa internet.
- **Pembayaran** tunai, QRIS, dan EDC dicatat manual (tanpa payment gateway). Metode yang tampil di kasir, daftar bank EDC, dan kanal ojol diatur di `/settings/payment`.
- **Uang** selalu bilangan bulat rupiah.

## Catatan

- Logo struk disimpan di folder lokal `UPLOAD_DIR` dan disajikan di `/uploads/*`. Untuk produksi, ganti implementasi `FileStorage` ke S3/R2.
- Belum ada pembatasan laju (rate limit) untuk login; tambahkan sebelum produksi.
