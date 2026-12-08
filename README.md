# TensiKu

Monorepo MVP:

- `backend/`: NestJS API, Prisma, PostgreSQL (Neon)
- `mobile/`: React, TypeScript, Vite, Tailwind CSS, Capacitor Android

## Database dan backend

Dari folder `backend/`:

```powershell
npm install
Copy-Item .env.example .env
```

Isi `DATABASE_URL` dengan connection string Neon dan ganti `JWT_ACCESS_SECRET`
serta `JWT_REFRESH_SECRET` dengan dua nilai acak berbeda, masing-masing minimal
32 karakter. Untuk migrasi, gunakan koneksi direct/non-pooled dari Neon.
Jangan commit file `.env`.

Lalu buat Prisma Client, terapkan migrasi, dan jalankan API:

```powershell
npm run db:generate
npm run db:deploy
npm run start:dev
```

API tersedia di `http://localhost:3000/api/v1`. Migrasi awal sudah disiapkan,
tetapi perlu diterapkan ke Neon setelah `DATABASE_URL` valid.
Jika port 3000 atau 3001 sudah dipakai aplikasi lain, ubah `PORT=3002` di
`backend/.env`, lalu tambahkan `VITE_API_BASE_URL=http://localhost:3002`
di `mobile/.env.local` dan jalankan ulang kedua server.

## Menjalankan mobile di browser

Dari folder `mobile/`, di terminal terpisah:

```powershell
npm install
npm run dev
```

Buka alamat Vite yang ditampilkan (biasanya `http://localhost:5173`). Secara
default mobile mengakses backend di `http://localhost:3000`; untuk URL lain,
atur `VITE_API_BASE_URL` sebelum menjalankan Vite atau build.

## APK Android

Android Studio, Android SDK 36, dan JDK 21 diperlukan untuk membuat APK:

```powershell
cd mobile
npm run build
npx cap sync android
npx cap open android
```

Di Android Studio pilih **Build > Build APK(s)**. Platform Android sudah
disiapkan; bila dibuat ulang, jalankan `npx cap add android` satu kali sebelum
`npx cap sync android`.

Alarm meminta izin `POST_NOTIFICATIONS` pada Android 13+ dan
`SCHEDULE_EXACT_ALARM` pada Android 12+; plugin juga mengatur penerimaan alarm
setelah perangkat dinyalakan ulang. Uji alarm pada perangkat sungguhan.
Untuk APK di perangkat sungguhan, arahkan `VITE_API_BASE_URL` ke backend yang
dapat dijangkau melalui HTTPS; `localhost` di perangkat bukan alamat komputer
pengembang.

Tidak ada `docker-compose.yml`; PostgreSQL disediakan melalui Neon.

## Deploy ke Cloudflare Pages dan Workers

### API Worker

Backend Worker memakai PostgreSQL Neon melalui Hyperdrive. Buat konfigurasi
Hyperdrive di Cloudflare Dashboard menggunakan connection string direct Neon
(non-pooled), lalu ganti `REPLACE_WITH_HYPERDRIVE_ID` pada
`backend/wrangler.jsonc` dengan ID konfigurasi tersebut. Jangan masukkan
connection string atau secret ke file konfigurasi.

Sebelum deploy pertama, jalankan migrasi dari folder `backend/` dengan
`DATABASE_URL` Neon direct yang disimpan lokal di `.env`:

```powershell
npm run db:deploy
```

Untuk pembaruan yang menambahkan WhatsApp dan riwayat kunjungan, jalankan
`npm run db:deploy` dari folder `backend/` sebelum Worker memakai rilis baru.
Migrasi menambahkan kolom WhatsApp yang nullable untuk mempertahankan akun
lama; pendaftaran baru tetap mewajibkan nomor WhatsApp.

Hubungkan repo ke **Workers Builds** dengan root directory `backend`, atur
Build command ke `npm run build`, dan Deploy command ke
`npm run worker:deploy`. Build ini mengompilasi entry Worker dengan metadata
decorator NestJS. Pilih Node.js 22 pada build settings. Di pengaturan Worker,
tambahkan secrets `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET` (masing-masing
minimal 32 karakter dan berbeda), serta variable `CORS_ORIGINS` berisi origin
Pages yang persis, misalnya `https://nama-aplikasi.pages.dev`.

### Frontend Pages

Buat aplikasi Pages dari repo yang sama dengan root directory `mobile`, build
command `npm run build`, dan output directory `dist`. Atur variable build
`VITE_API_BASE_URL` ke URL Worker API, misalnya
`https://tensiku-api.<subdomain>.workers.dev` (tanpa `/api/v1`), dan pilih
Node.js 22 pada build settings.

Setelah Pages pertama kali ter-deploy, pastikan origin Pages yang sebenarnya
sudah terdaftar pada variable Worker `CORS_ORIGINS`, lalu deploy ulang Worker.
