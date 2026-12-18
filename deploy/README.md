# Deploy ke VPS (satu server)

Isi: Postgres 16 alpine, API Laris (dibangun dari Dockerfile di root repo), Caddy sebagai reverse proxy dengan HTTPS otomatis, dan backup database harian.

Database dan API tidak dibuka ke internet. Hanya Caddy yang membuka port 80 dan 443.

## Pertama kali

Contoh untuk VPS Ubuntu (Biznet Gio NEO Lite atau sejenisnya), masuk sebagai root atau user dengan sudo.

```bash
# 1. Pasang Docker
curl -fsSL https://get.docker.com | sh

# 2. Ambil kode
git clone https://github.com/Rinkuu253/lairs-be.git /opt/laris
cd /opt/laris/deploy

# 3. Isi konfigurasi
cp .env.example .env
nano .env        # isi POSTGRES_PASSWORD, JWT_SECRET, API_DOMAIN, PUBLIC_BASE_URL, CORS_ORIGINS

# 4. Jalankan
docker compose up -d --build
docker compose ps
curl http://localhost/health      # {"ok":true}
```

Untuk mengisi password dan secret acak: `openssl rand -base64 32`.

Repo masih privat? Pakai deploy key atau personal access token saat `git clone`.

## Domain dan HTTPS

1. Arahkan DNS A record domain API (mis. `api.kopimat.id`) ke IP VPS.
2. Di `.env` isi `API_DOMAIN=api.kopimat.id` dan `PUBLIC_BASE_URL=https://api.kopimat.id`.
3. `docker compose up -d`. Caddy mengambil sertifikat Let's Encrypt sendiri.

Tanpa domain, kosongkan `API_DOMAIN`: API dilayani HTTP biasa di `http://<IP VPS>`. Cocok untuk uji coba saja, karena PWA butuh HTTPS.

Pastikan firewall VPS (dan firewall di panel Biznet) membuka port 22, 80, dan 443.

## Update ke versi terbaru

```bash
cd /opt/laris/deploy && ./update.sh
```

Migrasi database jalan otomatis setiap API start.

## Perintah berguna

| Perintah | Fungsi |
|---|---|
| `docker compose logs -f api` | Log API |
| `docker compose exec db psql -U laris` | Masuk database |
| `docker compose restart api` | Restart API |
| `ls backups/` | Daftar backup (harian, 14 terakhir) |

Pulihkan backup:

```bash
docker compose exec -T db pg_restore -U laris -d laris --clean --if-exists < backups/laris-YYYYMMDD-HHMM.dump
```

Salin folder `backups/` ke luar VPS secara berkala (mis. `scp` ke laptop), karena backup di server yang sama tidak menolong kalau VPS-nya rusak.

## Sementara: Vercel + Supabase (untuk testing)

Selama VPS Biznet belum siap, backend jalan sebagai fungsi serverless di Vercel
(project `lairs-be`, team satuinti) dengan Postgres di Supabase (project `laris`, ap-southeast-1).

- Entrypoint serverless: `src/index.ts` (export default app, tanpa `.listen()`); `vercel.json` memilih preset Elysia + runtime Bun.
- `DATABASE_URL` memakai pooler Supabase mode **session** (port 5432) dengan role `laris_app`.
  Jangan pakai mode transaksi (6543): query paralel postgres-js (mis. /sync/pull) macet di sana.
  `DATABASE_IDLE_TIMEOUT=10` menutup koneksi menganggur.
- Env lain: `JWT_SECRET`, `CORS_ORIGINS` (domain frontend Vercel), `PUBLIC_BASE_URL`, `UPLOAD_DIR=/tmp/uploads`, `DATABASE_POOL_MAX=3`, `DATABASE_IDLE_TIMEOUT=10`, `ALLOW_REGISTER` (bawaan `false`: akun kafe baru hanya lewat undangan; isi `true` untuk membuka daftar publik), `PLATFORM_ADMIN_EMAILS` (email akun yang boleh mengundang), `APP_URL` (alamat frontend untuk tautan undangan), opsional `RESEND_API_KEY` + `MAIL_FROM` untuk mengirim email undangan.
- Upload logo tidak awet (filesystem fungsi sementara). Abaikan dulu untuk testing.
- Migrasi: `DATABASE_URL=<url pooler port 5432 atau direct> bun run db:migrate` dari mesin yang bisa menjangkau Supabase,
  atau jalankan isi `drizzle/*.sql` lewat SQL editor Supabase dengan `SET ROLE laris_app;` lalu catat hash-nya di `drizzle.__drizzle_migrations`.

## Docker Compose (root repo, mis. Coolify)

File: `docker-compose.yaml` di root repo (API saja; database lewat `DATABASE_URL`).

- Lokal/VPS: isi `.env` di root (`DATABASE_URL`, `JWT_SECRET`, ...), lalu `docker compose up -d --build`.
- Coolify: Build Pack **Docker Compose** (lokasi bawaan `/docker-compose.yaml`), isi env `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `PUBLIC_BASE_URL`, `PLATFORM_ADMIN_EMAILS`, `APP_URL`, lalu isi domain di service `api` (port 3000).
- Database di `DATABASE_URL` dibuat (bila belum ada) dan dimigrasi otomatis saat API start.
- Postgres di Coolify: pakai URL internal-nya (host nama container, port 5432) dan nyalakan "Connect To Predefined Network" di resource API.
