# Customer-managed deployment (Docker)

This package runs the ERP web application and API in a hardened container. It connects to a separate Supabase project selected by the customer. It does not install or operate PostgreSQL, Supabase Auth, Storage, or the Supabase API gateway; on-premise customers must provide a supported Supabase endpoint reachable from both user browsers and the application container.

## Requirements

- Docker Engine with Docker Compose v2 on a VPS or on-premise Linux host.
- A Supabase API endpoint and database controlled by the customer or their hosting provider.
- Applied and verified database migrations before enabling any `SUPABASE_*_RUNTIME_ENABLED` feature flag.
- The Document Digital workflow requires `20270117000000_document_center_core.sql` and a reviewed private Storage bucket before setting `SUPABASE_DOCUMENT_RUNTIME_ENABLED=true`.
- Document attachments are PDF-only and limited to 25 MiB; OCR and digital-signature workflows are not included in this runtime slice.
- A TLS reverse proxy and a DNS name for production access. Docker Compose binds the application to `127.0.0.1` by default; point a host reverse proxy to `http://127.0.0.1:3000` and do not expose that port publicly.

### Kepercayaan reverse proxy

Server tidak mempercayai header IP terusan dari klien secara bawaan pada instalasi mandiri. Docker Compose memakai `TRUST_PROXY_HOPS=0`; biarkan 0 jika koneksi mencapai aplikasi langsung. Jika satu reverse proxy yang dikelola operator (misalnya Nginx) meneruskan koneksi, set nilai `1`; gunakan jumlah yang tepat untuk rantai proxy yang benar-benar dipercaya. Jangan memakai nilai `true` atau mempercayai proxy yang tidak dikelola operator.

Pada Cloud Run, aplikasi memakai satu hop secara otomatis saat `TRUST_PROXY_HOPS` tidak diisi dan `K_SERVICE` tersedia. Operator dapat mengatur `TRUST_PROXY_HOPS` secara eksplisit bila topologi mereka berbeda. Nilai harus berupa bilangan bulat 0–10; nilai invalid menghentikan startup agar pembatasan IP tidak diam-diam memakai konfigurasi yang keliru.

## Configure

Create an ignored `.env` file in the repository root (it is excluded from the Docker build context) with these values:

```dotenv
VITE_SUPABASE_URL=https://supabase.example.org
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_replace_me
SUPABASE_URL=https://supabase.example.org
SUPABASE_SECRET_KEY=sb_secret_replace_me
ERP4_HTTP_PORT=3000
# Server-side PII keys: generate independent random values before enabling workflows that require them.
# PII_FINGERPRINT_KEY is also required for durable server-side Finance/PPDB abuse limits.
PII_ENCRYPTION_KEY=
PII_FINGERPRINT_KEY=
# Optional; required only when outbound WhatsApp via OpenWA is enabled.
WA_GATEWAY_API_KEY=

# Feature gates stay off until the matching database and tenant checks are complete.
SUPABASE_MASTER_DATA_RUNTIME_ENABLED=false
VITE_SUPABASE_MASTER_DATA_RUNTIME_ENABLED=false
SUPABASE_TAHFIDZ_RUNTIME_ENABLED=false
VITE_SUPABASE_TAHFIDZ_RUNTIME_ENABLED=false
VITE_SUPABASE_ACCOUNTING_RUNTIME_ENABLED=false
SUPABASE_ACCOUNTING_RUNTIME_ENABLED=false
SUPABASE_FINANCE_RUNTIME_ENABLED=false
SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED=false
SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED=false
```

### Modul belum tersedia

Jika flag runtime suatu modul belum aktif, API tetap menolak permintaan (fail-closed) dan aplikasi menampilkan pesan umum: “Layanan ini belum tersedia saat ini. Silakan hubungi administrator pesantren.” Detail flag dan konfigurasi tetap menjadi panduan operator, bukan pesan untuk pengguna. Periksa pasangan flag modul di file environment dan dokumentasi modul terkait; jangan mengaktifkan runtime sebelum migrasi, akses tenant/role, dan alur modul lolos di staging.

Untuk membuka modul Master Data pada environment staging, set kedua flag berikut ke `true`, lalu mulai ulang layanan:

```dotenv
SUPABASE_MASTER_DATA_RUNTIME_ENABLED=true
VITE_SUPABASE_MASTER_DATA_RUNTIME_ENABLED=true
```

Flag tanpa awalan `VITE_` mengendalikan endpoint server; flag `VITE_` mengendalikan fitur yang diumumkan ke browser melalui `/runtime-config.json`. Berkas `.env.example` mencantumkan flag semua modul dan pasangan browser yang tersedia; nilai bawaan tetap `false`. Salin konfigurasi itu ke `.env` yang diabaikan Git dan aktifkan modul satu per satu hanya setelah migration, akses tenant/role, dan alur modul terkait lolos di staging. Jangan mengaktifkan flag Production sebelum persetujuan rilis dan UAT.

`VITE_SUPABASE_URL` must be reachable from each user's browser. `SUPABASE_URL` must be reachable from the container and may use a private address. The browser bootstrap fetches an allowlisted `/runtime-config.json` before loading the application. The Supabase URL, publishable key, and public feature flags are read when the container starts, not baked into the image. The publishable key is public by design; the secret key is passed only to the server container. Never put a secret key in a `VITE_` variable or commit `.env`. The optional `WA_GATEWAY_API_KEY` is also passed only to the server container; configure the OpenWA endpoint in the tenant's supported settings.

## Provision the first tenant and Admin

For a fresh database, apply and verify the reviewed migrations first. Migration `20270121000000_tenant_admin_bootstrap.sql` adds a server-only RPC; it does not import Firestore records, create sample operational data, or enable runtime flags.

The trusted operator needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the ignored `.env` file or the host's secret manager. Configure Supabase Auth email delivery and allowlist the application's invite redirect URL before sending an invitation. Set the Auth server's minimum password length to 12 or greater in every environment; the application validates this for registration, invitation activation, password recovery, and Admin-created credentials, while the Auth setting also protects direct Auth API requests. Optionally enable leaked-password protection when the Auth plan supports it; Supabase Cloud documents this feature for Pro and higher plans. Optionally set `SUPABASE_AUTH_REDIRECT_URL`, `BOOTSTRAP_TENANT_TYPE`, and `BOOTSTRAP_TENANT_TIME_ZONE` in that operator environment. The default time zone is `Asia/Jakarta`.

Run once from the repository root:

```sh
npm run provision:tenant-admin -- pesantren-digital "Pesantren Digital" admin@example.org "Nama Admin"
```

The script first checks the tenant slug, status, settings, and profile count so it does not send an invitation for an occupied or suspended tenant. It then invites the Admin through Supabase Auth and atomically creates the tenant and its first `profiles` row. It never accepts or stores a password. The Admin sets a password through the Auth invitation. Repeating the same command is a no-op after it verifies the existing active tenant/Admin profile. The bootstrap RPC is denied to `anon` and `authenticated`; it is not a public tenant-signup endpoint.

After the Admin can sign in, create synthetic operational records manually in Master Data. Application writes must use the tenant UUID from the authenticated profile and database relationships must refer to records within that same tenant. Wali access is provisioned through the tenant's verified guardian invitation flow; do not create a Wali-to-Santri link from browser-supplied IDs.

If the database transaction fails after Auth sends the invitation, the script attempts to remove that pending Auth user. If Auth cleanup also fails, stop and reconcile that account before retrying. Do not enable module flags just because tenant bootstrap succeeded; each module still needs its own migration, RLS, and workflow verification.

The Compose file passes an explicit allowlist of browser settings and server runtime flags when the container starts; all feature and import gates default to `false`. The same image can be configured for different customer environments by changing `.env` and recreating the service; no image rebuild is needed for a Supabase endpoint, publishable key, or feature-flag change. Enable both sides of a module only after its migrations, tenant setup, Auth/profile setup, RLS, and any Storage policies are verified in that deployment. Keep every import/apply flag off during normal operation; use it only for a reviewed, time-bounded maintenance procedure. This installation does not import Firestore data; create synthetic or operational records through the application after the tenant and Admin are provisioned. Public PPDB is an externally reachable intake route and requires its own abuse, privacy, and tenant configuration review before activation.

### Konfigurasi pendaftaran Wali dan PPDB publik

Compose meneruskan pengaturan ini hanya ke proses server. Nilai tenant harus berupa ID tenant aktif yang sudah disiapkan; jangan mengirimkannya dari browser sebagai sumber otoritas.

- Pendaftaran mandiri Wali memakai `SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED=true` dan `PUBLIC_PPDB_TENANT_ID=<UUID tenant>`. Supabase Auth harus memakai konfirmasi email, dan `PUBLIC_APP_URL` harus ada pada daftar URL pengalihan Auth.
- Penerimaan calon santri publik memerlukan dua flag: `SUPABASE_PUBLIC_PPDB_RUNTIME_ENABLED=true` dan `PUBLIC_PPDB_ENABLED=true`, serta `PUBLIC_PPDB_TENANT_ID` yang sama.
- Mengaktifkan runtime Wali tidak otomatis membuka pendaftaran PPDB. Biarkan `PUBLIC_PPDB_ENABLED=false` bila formulir PPDB belum disetujui untuk dibuka.
- Pertahankan semua flag dalam keadaan `false` saat pemasangan awal. Uji tenant, alur verifikasi email, penyimpanan berkas privat, batas permintaan, dan pesan gagal pada environment nonproduksi sebelum mengaktifkannya. Variabel ini tidak memakai awalan `VITE_` dan tidak masuk ke konfigurasi browser.

Kunci PII dan sidik jari warisan hanya digunakan di server; jangan beri awalan `VITE_`.

Modul RKAT bergantung pada tabel Keuangan yang sama. Aktifkan `SUPABASE_FINANCE_RUNTIME_ENABLED` dan `SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED` hanya setelah migration `20270125000000_finance_budget_plans.sql`, uji RLS/tenant, dan persetujuan alur anggaran lolos di environment nonproduksi. Data anggaran tidak dibuat otomatis; Admin harus mengisi alokasi. Realisasi dihitung dari pengeluaran yang sudah disetujui dan tercatat di buku Keuangan.

Akuntansi membutuhkan kedua flag Keuangan tersebut serta `SUPABASE_ACCOUNTING_RUNTIME_ENABLED` dan `VITE_SUPABASE_ACCOUNTING_RUNTIME_ENABLED`. Keduanya nonaktif secara bawaan. Terapkan migrasi akuntansi setelah rekonsiliasi dan verifikasi cadangan, lalu aktifkan pada staging untuk pengujian. Pengaktifan produksi memerlukan persetujuan kebijakan dan rencana rilis.

Registri Manajemen Multi-Unit membutuhkan migration `20270126000000_tenant_enterprise_units.sql`. `SUPABASE_ENTERPRISE_UNITS_RUNTIME_ENABLED` tetap `false` hingga migration, hak Admin/permission, tenant scope, dan operasi buat/ubah/status diuji pada environment nonproduksi. Registri hanya mengelola unit organisasi; data operasional modul lain belum dipisahkan berdasarkan unit.

## Build and run

From the repository root:

```sh
docker build -t erp4-pesantren:local .
docker compose -f docker-compose.yml up -d
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs --tail=100 erp4-pesantren
```

To move the exact same image to another Docker host, export it on the build host and load it at the destination:

```sh
docker save erp4-pesantren:local | gzip > erp4-pesantren-image.tar.gz
# copy the archive through your approved channel, then on the destination host:
gunzip -c erp4-pesantren-image.tar.gz | docker load
docker compose -f docker-compose.yml up -d
```

Keep a separate ignored `.env` and secret store on every host. The image archive contains application code, not customer credentials or data.

The default published port is loopback-only (`127.0.0.1:${ERP4_HTTP_PORT:-3000}:3000`) so clients reach the application through the host's TLS reverse proxy. If the proxy runs in another container, place both services on an explicitly private Docker network and remove the host port mapping in a reviewed Compose override; do not change it to `0.0.0.0` as a shortcut.

Compose sets `NODE_ENV=production` and disables the legacy Firebase Admin and settings-cleanup gates. The container runs as the unprivileged `node` user, has a read-only root filesystem, and drops Linux capabilities. `/health/live` confirms the process is running; `/health/ready` confirms the Supabase profile store responds and is used by the container health check. Health responses disclose no credentials or database error details.

## Operations and release gates

- Back up the customer's Supabase database and Storage separately. This Compose file does not configure scheduled backups or prove a customer's recovery objectives.
- Apply migrations from the reviewed source revision using the agreed Supabase deployment process. Do not enable runtime flags until the migration history, tenant data, RLS, Auth profiles, and Storage policies have been checked in that customer's non-production environment.
- The user-directory migration builds ordinary GIN indexes on `profiles`; for a large existing profile table, estimate duration and disk use on a staging copy, then schedule a maintenance window because writes to `profiles` wait while each index is built.
- Put the service behind TLS and configure firewall rules. Do not expose the Supabase secret key, database password, or database port to browsers.
- To update, build the selected source revision and replace the container only after its CI run passes. Keep the prior image available for rollback.
- The current CI image smoke test proves container build/startup and that Firebase packages are absent from the production image. It does not prove authentication against a customer Supabase project, migrate customer data, or establish on-premise readiness for a complete Supabase stack.

The Supabase credentials previously shared in chat must be rotated before any real deployment. Store replacement values in the host's secret manager or an ignored local `.env` file.

