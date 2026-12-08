# TensiKu — Spesifikasi & Prompt untuk Agent VS Code

> Taruh file ini di root repo (misal `docs/SPEC.md`). Beri tahu agent: *"Baca `docs/SPEC.md` sebelum mengerjakan apa pun, dan kerjakan HANYA satu fase per permintaan."*

---

## 1. Konteks

**TensiKu** adalah aplikasi Android (APK) pendamping harian penderita hipertensi: mencatat tekanan darah, mengingatkan minum obat, menampilkan grafik, dan membuat laporan ringkas untuk dokter/apoteker. Tujuan utama klinisnya adalah **meningkatkan kepatuhan minum obat**.

Pengguna utama: penderita hipertensi dewasa, lansia, dan keluarga pendamping. Karena itu UI harus **sederhana, huruf besar, tombol besar**.

Aplikasi **tidak mendiagnosis** dan **tidak menyarankan perubahan dosis**.

## 2. Stack (sudah diputuskan, jangan diganti)

| Lapisan | Pilihan |
|---|---|
| Backend | Nest.js (TypeScript, strict mode) |
| Database | PostgreSQL |
| ORM | Prisma |
| Auth | JWT (access + refresh token), password di-hash dengan argon2 atau bcrypt |
| Frontend | React + TypeScript + Vite + Tailwind CSS |
| Jadi APK | Capacitor (Android) |
| Alarm obat | `@capacitor/local-notifications` |
| Dev | Docker Compose untuk PostgreSQL |

Struktur repo (monorepo sederhana):

```
tensiku/
├─ backend/      # Nest.js
├─ mobile/       # React + Vite + Capacitor
├─ docs/SPEC.md
└─ docker-compose.yml
```

## 3. Aturan kerja untuk agent

1. Kerjakan **satu fase per permintaan**. Setelah selesai, berhenti dan ringkas apa yang dibuat.
2. TypeScript strict. Tidak ada `any` kecuali benar-benar terpaksa (beri komentar alasannya).
3. Semua input backend divalidasi (`class-validator` + `ValidationPipe` dengan `whitelist: true`).
4. Tidak ada secret di kode. Semua lewat `.env`, sediakan `.env.example`.
5. Tiap fase harus bisa dijalankan dan lolos build sebelum dianggap selesai.
6. Tulis test untuk logika penting (klasifikasi tensi, kepatuhan obat, auth).
7. Jangan menambah fitur di luar fase yang diminta. Jika ada ide tambahan, tulis di akhir ringkasan, jangan dikerjakan.
8. Pesan error dan teks UI memakai **Bahasa Indonesia yang sederhana dan ramah**.
9. Jangan pernah menulis log yang berisi data kesehatan, password, atau token.

## 4. Fitur

### MVP (wajib)
- Daftar, login, logout, hapus akun
- Nomor WhatsApp wajib saat daftar; email tetap menjadi ID login dan akun lama tetap dapat masuk
- Catat tekanan darah (sistolik, diastolik, nadi opsional, tanggal/jam, catatan/kondisi saat mengukur)
- Kategori tekanan darah muncul otomatis setelah simpan
- Peringatan bahaya (merah) bila tensi sangat tinggi atau ada gejala berat
- Daftar obat pribadi + jadwal jam minum
- Pengingat obat (alarm harian) dan tombol **Sudah minum / Terlewat**
- Indikator kepatuhan (persentase 7 hari terakhir)
- Riwayat dan grafik garis (7 hari, 30 hari, 3 bulan)
- Riwayat kunjungan berobat: tanggal, fasilitas/dokter, tekanan darah, catatan, obat+dosis, dan perubahan obat
- Edukasi hipertensi (pengertian, penyebab/proses, gejala, risiko, pencegahan, penanganan) dan info obat antihipertensi
- Beranda ringkasan hari ini

### Tambahan (hanya jika diminta, fase terakhir)
- Laporan ringkas untuk dokter/apoteker (PDF atau gambar)
- Peringatan interaksi sederhana (NSAID, dekongestan)
- Tips harian
- Mode keluarga (notifikasi bila obat terlewat)
- Kuesioner kepatuhan (MMAS-8 punya aturan izin penggunaan, **jangan dimasukkan tanpa konfirmasi**)

## 5. Aturan klasifikasi tensi

Letakkan SEMUA ambang batas dalam **satu file konfigurasi** (`backend/src/blood-pressure/bp-classification.ts`) agar mudah diganti, dan buat fungsi murni yang bisa dites.

> ⚠️ **Perlu konfirmasi pedoman.** Dokumen konsep menyatakan semua angka harus merujuk pedoman resmi, tetapi belum menentukan pedoman mana. Ambang di bawah mengikuti pola dokumen (hipertensi mulai 140/90, bahaya mulai 180/120) dan pembagian umum gaya ESH. **Tandai dengan komentar `TODO: konfirmasi pedoman` dan jangan anggap final sebelum pedoman dipastikan.**

| Kategori | Sistolik | Diastolik | Warna |
|---|---|---|---|
| Normal | < 130 | < 85 | hijau |
| Normal tinggi | 130–139 | 85–89 | hijau/kuning muda |
| Hipertensi | ≥ 140 | ≥ 90 | kuning/oranye |
| **Bahaya** | ≥ 180 | ≥ 120 | merah |

Aturan:
- Jika sistolik dan diastolik jatuh di kategori berbeda, **pakai kategori yang lebih tinggi**.
- Status **Bahaya** muncul bila sistolik ≥ 180 **atau** diastolik ≥ 120 **atau** pengguna mencentang **gejala berat** (nyeri dada, sesak napas, lemah/lumpuh satu sisi, bicara pelo, sakit kepala hebat mendadak, pandangan kabur mendadak). Pesan: *"Tekanan darah sangat tinggi atau ada gejala berat. Segera ke IGD atau hubungi layanan darurat."*
- Pesan per kategori mengikuti diagram alur dokumen: Normal → saran gaya hidup sehat; Hipertensi → patuhi obat dan konsultasi; Bahaya → ke IGD.
- Validasi rentang input (misal sistolik 50–300, diastolik 30–200, nadi 30–250) dan tolak diastolik ≥ sistolik.

## 6. Skema database (Prisma)

```prisma
model User {
  id          String   @id @default(uuid())
  email       String   @unique
  passwordHash String
  name        String
  birthYear   Int?
  gender      String?
  consentedAt DateTime          // persetujuan pengguna atas pengolahan data kesehatan
  createdAt   DateTime @default(now())
  records     BloodPressureRecord[]
  medications Medication[]
}

model BloodPressureRecord {
  id         String   @id @default(uuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  measuredAt DateTime
  systolic   Int
  diastolic  Int
  pulse      Int?
  note       String?          // mis. "habis olahraga"
  hasSevereSymptoms Boolean @default(false)
  category   String           // hasil klasifikasi saat disimpan
  createdAt  DateTime @default(now())
  @@index([userId, measuredAt])
}

model Medication {
  id        String   @id @default(uuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  name      String
  strength  String            // mis. "5 mg"
  times     String[]          // jam minum, format "HH:mm", contoh ["07:00","20:00"]
  active    Boolean  @default(true)
  createdAt DateTime @default(now())
  logs      MedicationLog[]
}

model MedicationLog {
  id           String   @id @default(uuid())
  medicationId String
  medication   Medication @relation(fields: [medicationId], references: [id], onDelete: Cascade)
  scheduledAt  DateTime        // jadwal yang dimaksud (tanggal + jam)
  status       String          // "TAKEN" | "MISSED"
  loggedAt     DateTime @default(now())
  @@unique([medicationId, scheduledAt])
}
```

Catatan: tabel ini sedikit lebih rinci dari "3 tabel" di dokumen konsep (jadwal obat dipecah menjadi `Medication` dan `MedicationLog`) supaya riwayat kepatuhan bisa dihitung. Itu perlu dijelaskan saat presentasi.

## 7. Endpoint API (prefix `/api/v1`)

| Method | Path | Keterangan |
|---|---|---|
| POST | `/auth/register` | Email, password, nama, WhatsApp, `consent: true` wajib |
| POST | `/auth/login` | Mengembalikan access + refresh token |
| POST | `/auth/refresh` | Tukar refresh token |
| GET/PATCH | `/me` | Profil |
| DELETE | `/me` | Hapus akun beserta seluruh datanya |
| POST | `/bp-records` | Simpan; respons memuat `category` dan pesan |
| GET | `/bp-records?from=&to=` | Riwayat |
| GET | `/bp-records/summary?range=7d\|30d\|3m` | Rata-rata + titik grafik |
| GET/POST | `/treatment-visits` | Daftar dan catat kunjungan berobat |
| DELETE | `/treatment-visits/:id` | Hapus catatan kunjungan milik pengguna |
| POST/GET/PATCH/DELETE | `/medications` | CRUD obat dan jadwal jam |
| POST | `/medication-logs` | Tandai Sudah minum / Terlewat |
| GET | `/medication-logs/adherence?range=7d` | Persentase kepatuhan |
| GET | `/home` | Data Beranda sekaligus (tensi terakhir, obat hari ini, kepatuhan, tips) |

Semua endpoint selain `register`/`login`/`refresh` wajib auth, dan **setiap query harus dibatasi ke `userId` milik token** (jangan pernah ambil data user lain).

## 8. Layar (mobile)

Navigasi bawah tetap sama di semua layar: **Beranda · Catat · Obat · Info**. Profil dan Riwayat/Grafik dibuka dari Beranda.

1. **Login / Daftar** — termasuk checkbox persetujuan data dan teks disclaimer singkat.
2. **Beranda** — kartu tensi terakhir + badge kategori, status obat hari ini ("2 dari 3 sudah diminum" + progress bar), tombol besar **+ Catat Tensi**, tips harian.
3. **Catat Tekanan Darah** — dua kolom angka besar (sistolik, diastolik), nadi opsional, pilihan kondisi (Istirahat / Habis olahraga / lainnya), centang gejala berat, tombol **Simpan**. Kategori langsung muncul setelah simpan. **Maksimal 3 sentuhan** untuk alur normal.
4. **Pengingat Obat** — daftar obat per jam dengan tombol **Sudah minum / Terlewat**, tombol **+ Tambah obat**, kartu kepatuhan 7 hari.
5. **Riwayat & Grafik** — grafik garis (7 hari / 30 hari / 3 bulan), rata-rata, tabel riwayat.
6. **Info Obat** — kartu per golongan: fungsi, efek samping umum, tips minum, kapan ke dokter.
7. **Profil** — data dasar, pengaturan huruf besar, hapus akun, keluar.

Catatan desain:
- Warna utama biru/hijau; **merah hanya untuk peringatan**.
- Ukuran huruf minimal 16 (setara 16sp), kontras tinggi, area sentuh minimal 48×48 dp.
- Sediakan opsi "huruf lebih besar" di Profil.
- Footer layar Obat: *"Angka dan nama obat hanya contoh tampilan, bukan anjuran terapi."* Tambahkan disclaimer yang sama di tempat yang relevan.

**Konten Info Obat** disimpan di file JSON statis (`mobile/src/content/drug-info.json`), **bukan dikarang oleh agent**. Agent hanya membuat strukturnya dengan data placeholder bertanda `TODO: isi dari sumber resmi`. Isi medis harus diverifikasi dan diberi rujukan oleh manusia.

## 9. Notifikasi / alarm

- Gunakan Capacitor Local Notifications. Jadwal dibuat ulang setiap kali: login, daftar obat berubah, aplikasi dibuka, dan HP restart.
- Android 13+ butuh izin `POST_NOTIFICATIONS`; minta izin dengan penjelasan ramah.
- Alarm tepat waktu mungkin butuh izin *exact alarm* di Android 12+. Uji di perangkat sungguhan, bukan hanya emulator.
- Ketuk notifikasi membuka layar Obat. Pengguna lalu menekan Sudah minum / Terlewat.

## 10. Keamanan, privasi, etika

- HTTPS di produksi, CORS dibatasi, `helmet`, rate limiting di endpoint auth.
- Password di-hash; refresh token disimpan aman di perangkat (jangan di `localStorage` jika ada alternatif lebih baik, mis. plugin penyimpanan aman Capacitor).
- Ini **data kesehatan (data pribadi spesifik)**. Wajib ada persetujuan eksplisit saat daftar, kebijakan privasi singkat, dan fitur hapus akun yang benar-benar menghapus data.
- Disclaimer yang terlihat: aplikasi tidak mendiagnosis dan tidak menggantikan dokter/apoteker; aplikasi hanya mengingatkan jadwal yang ditetapkan dokter dan tidak menyarankan perubahan dosis.
- Backup database dan pembatasan akses server dibahas di fase deploy.

---

## 11. Fase pengerjaan + prompt siap tempel

Tempel satu prompt per sesi agent. Jalankan berurutan.

### Fase 0 — Setup repo
```
Baca docs/SPEC.md. Kerjakan HANYA Fase 0: buat monorepo (backend/ dengan Nest.js, mobile/ dengan Vite + React + TypeScript + Tailwind), docker-compose.yml untuk PostgreSQL, .env.example untuk backend, .gitignore, dan README singkat cara menjalankan. Pastikan backend dan mobile bisa dijalankan dengan satu perintah masing-masing. Jangan buat fitur apa pun. Di akhir, ringkas apa yang dibuat dan cara menjalankannya.
```

### Fase 1 — Database + Auth backend
```
Baca docs/SPEC.md. Kerjakan HANYA Fase 1: pasang Prisma, buat skema persis seperti bagian 6 SPEC, jalankan migrasi pertama. Bangun modul Auth (register dengan consent wajib, login, refresh, guard JWT), endpoint GET/PATCH/DELETE /me. Hash password, validasi input, rate limiting di endpoint auth. Tulis test untuk register, login, dan akses tanpa token. Berhenti setelah selesai dan ringkas.
```

### Fase 2 — Tekanan darah
```
Baca docs/SPEC.md bagian 5 dan 7. Kerjakan HANYA Fase 2: buat fungsi murni klasifikasi tensi di bp-classification.ts (semua ambang di satu tempat, beri komentar "TODO: konfirmasi pedoman"), unit test lengkap (termasuk kategori campuran, batas 140/90 dan 180/120, gejala berat), lalu endpoint POST/GET /bp-records dan GET /bp-records/summary. Validasi rentang input. Data hanya milik user yang login.
```

### Fase 3 — Obat dan kepatuhan
```
Baca docs/SPEC.md. Kerjakan HANYA Fase 3: CRUD /medications (dengan array jam "HH:mm"), POST /medication-logs (TAKEN/MISSED, unik per obat+jadwal), GET /medication-logs/adherence, dan GET /home yang menggabungkan data Beranda. Tulis test untuk perhitungan kepatuhan (termasuk jadwal yang belum ada log-nya). Jangan menyentuh frontend.
```

### Fase 4 — Frontend: fondasi dan auth
```
Baca docs/SPEC.md bagian 8 dan catatan desain. Kerjakan HANYA Fase 4: di mobile/, siapkan routing, klien API (dengan refresh token otomatis), state auth, layout dengan navigasi bawah 4 tombol (Beranda, Catat, Obat, Info), tema Tailwind (huruf minimal 16, kontras tinggi, tombol besar), dan layar Login/Daftar dengan checkbox persetujuan. Layar lain cukup placeholder. Rancang mobile-first untuk lebar sekitar 360px.
```

### Fase 5 — Layar inti
```
Baca docs/SPEC.md bagian 5 dan 8. Kerjakan HANYA Fase 5: layar Beranda, Catat Tekanan Darah (dengan badge kategori, peringatan merah bahaya, centang gejala berat, maksimal 3 sentuhan), dan Pengingat Obat (daftar, tambah obat, Sudah minum/Terlewat, kartu kepatuhan). Hubungkan ke API. Tangani state loading, kosong, dan error dengan pesan ramah berbahasa Indonesia.
```

### Fase 6 — Riwayat, Info Obat, Profil
```
Baca docs/SPEC.md bagian 8. Kerjakan HANYA Fase 6: layar Riwayat & Grafik (garis, rentang 7 hari/30 hari/3 bulan, rata-rata, tabel), layar Info Obat membaca drug-info.json (isi placeholder bertanda TODO, JANGAN mengarang isi medis), dan layar Profil (data dasar, opsi huruf besar, hapus akun, keluar).
```

### Fase 7 — Alarm dan APK
```
Baca docs/SPEC.md bagian 9. Kerjakan HANYA Fase 7: pasang Capacitor Android, integrasikan Local Notifications untuk jadwal obat (jadwal ulang saat login/perubahan obat/aplikasi dibuka), minta izin notifikasi dengan penjelasan ramah, buka layar Obat saat notifikasi diketuk. Tulis langkah build APK debug dan cara menguji di HP asli. Catat setiap izin Android yang perlu ditambahkan.
```

### Fase 8 — Tambahan (opsional) dan polesan
```
Baca docs/SPEC.md bagian 4 (Tambahan). Saya akan menyebut fitur mana yang dikerjakan: [isi: laporan PDF / peringatan interaksi / tips harian / mode keluarga]. Kerjakan HANYA yang saya sebut. Lalu audit cepat: keamanan (cek semua query terbatas ke userId), aksesibilitas (ukuran huruf dan area sentuh), dan pastikan disclaimer tampil di tempat yang tepat.
```

---

## 12. Cara build APK (ringkas)

```
cd mobile
npm run build
npx cap add android      # sekali saja
npx cap sync android
npx cap open android     # buka Android Studio → Build → Build APK(s)
```
APK debug cukup untuk demo. Untuk dibagikan luas, buat keystore dan build release (agent bisa menjelaskan langkahnya di Fase 7).

> Android Studio cukup berat. Alternatif: build lewat command line `./gradlew assembleDebug` di folder `mobile/android` dengan JDK + Android SDK terpasang.

## 13. Hal yang masih terbuka (perlu keputusan manusia)

1. **Pedoman hipertensi** yang menjadi acuan (ambang batas kategori dan isi Info Obat).
2. **Hosting backend**: untuk demo bisa jalan lokal (HP dan laptop satu Wi-Fi, atau tunnel), untuk pemakaian nyata perlu server dengan HTTPS.
3. Apakah **Mode Keluarga** dikerjakan (butuh relasi antar-akun dan push notification, ini kompleks).
4. Apakah perlu **uji coba ke 5–10 pengguna** dan laporan hasilnya (sesuai tahapan di dokumen konsep).
5. Aplikasi ini butuh internet untuk sinkron data. Mode offline penuh tidak termasuk MVP.


---

## 14. Desain UI (WAJIB diikuti)

Desain interaktif beranimasi: https://claude.ai/artifact/DL82mdKWdNBNXR6MedZpc2 (9 layar). Jika folder `docs/design/` berisi PNG tiap layar, **gambar itu adalah acuan visual utama**; bagian ini adalah angka persisnya. Jika gambar dan teks berbeda, ikuti gambar lalu laporkan perbedaannya.

Urutan nama file PNG yang diharapkan: `01-beranda`, `02-catat`, `03-obat`, `04-peringatan`, `05-riwayat`, `06-info-obat`, `07-profil`, `08-masuk`, `09-tambah-obat`.

### 14.1 Token

**Warna**

| Nama | Hex | Pemakaian |
|---|---|---|
| bg | `#F2F2F0` | latar layar |
| ink | `#111111` | teks utama, tombol gelap, menu aktif |
| muted | `#4B5057` | teks sekunder, label |
| surface | `#FFFFFF` | kartu putih, input, tombol bulat |
| mint | `#CDE9B8` (teks `#14532D` / `#2F4A22`) | status normal, kartu tensi, Diastolik |
| sky | `#BFE3F0` (teks `#1F4A5A`) | kartu obat hari ini, Sistolik, tertinggi |
| butter | `#F9EBA3` (teks `#5A4500`) | kepatuhan, kategori "Normal tinggi" |
| primary | `#1D4ED8` | tombol utama, aksen, garis Sistolik |
| primary-soft | `#DCE6FF` (teks `#1D3FA8`) | chip "Berikutnya" |
| green-line | `#15803D` | garis Diastolik |
| danger | `#C62828` (teks `#8A1C1C`, latar layar `#FDECEC`) | **hanya** peringatan bahaya dan hapus akun |
| segmented-bg | `#E4E4E0` | latar kontrol segmen |
| dashed | `#6B7077` | garis putus-putus (tambah obat/jam, batas 140) |

Merah HANYA untuk bahaya. Notifikasi dan aksen biasa memakai biru.

**Tipografi**: DM Sans (400, 500, 700) dari Google Fonts, cadangan `sans-serif`.
- H1 layar: 28 bold. Angka tensi besar: 60 bold, `letter-spacing: -2px`. Angka kartu kecil: 26 sampai 30 bold.
- Teks isi dan label: 16 (minimum). Judul kartu: 18 sampai 22 bold. Label menu bawah: 14.
- Tombol utama: 20 bold. Tombol sekunder dan chip: 16 sampai 18 bold.

**Bentuk dan ukuran**
- Kanvas acuan 390 × 844, padding layar 20, jarak antar blok 14.
- Kartu: radius 28, padding 18. Tombol utama: tinggi 64, radius 32, lebar penuh. Tombol sekunder: tinggi 52 sampai 56, radius 26 sampai 28.
- Chip: tinggi 36, radius 18. Pill pilihan: tinggi 48, radius 24. Tombol bulat: 52 × 52.
- Kontrol segmen: kontainer radius 28 padding 4; item tinggi 44 radius 24; item aktif latar ink, teks putih.
- Input: tinggi 56, radius 20, tanpa border, latar putih, huruf 18, label 16 di atasnya.
- Saklar: 64 × 36, knob 28 putih.
- Menu bawah: tinggi 72, radius 36, padding 8, latar putih; item aktif latar ink teks putih lebar 1,4×; item tidak aktif teks muted. Ikon 22, garis 2, ujung membulat. Beri `aria-current="page"` pada yang aktif.
- Area sentuh minimal 44 × 44.

Konfigurasi Tailwind (`tailwind.config`):
```js
theme: { extend: {
  colors: { bg:'#F2F2F0', ink:'#111111', muted:'#4B5057', mint:'#CDE9B8', sky:'#BFE3F0',
            butter:'#F9EBA3', primary:'#1D4ED8', danger:'#C62828' },
  borderRadius: { card:'28px', btn:'32px', pill:'24px' },
  fontFamily: { sans: ['"DM Sans"','sans-serif'] } } }
```

### 14.2 Layar (10)

1. **Beranda**: sapaan + tanggal + tombol lonceng; kartu **mint** tensi terakhir (angka 60, chip "Normal", garis detak EKG di bawah, ikon jantung berdenyut); dua kartu: **sky** "Obat hari ini" (ring 50%, "1 dari 2") dan **butter** "Kepatuhan" (ring 86%); tombol biru "+ Catat Tensi"; kartu putih "Tips hari ini"; menu bawah (Beranda aktif).
2. **Catat Tekanan Darah**: dua kartu berdampingan **sky** Sistolik (atas) dan **mint** Diastolik (bawah), angka 60 + tombol bulat − dan +; kartu putih "Denyut nadi (opsional)"; pill kondisi (Istirahat terpilih, Habis olahraga, Lainnya); checkbox gejala berat; kartu **mint** "Kategori muncul otomatis" dengan chip kategori; tombol "Simpan"; menu bawah (Catat aktif).
3. **Pengingat Obat**: kartu **butter** ring kepatuhan 86% + "Bagus, pertahankan!"; kartu jadwal (jam 28 bold, nama obat) dengan chip "Sudah minum" (mint, centang tergambar); kartu jadwal berikutnya berbingkai biru 2px dengan chip "Berikutnya" dan tombol "Sudah minum" (ink) + "Terlewat" (garis ink); tombol putus-putus "+ Tambah obat"; disclaimer; menu (Obat aktif).
4. **Peringatan Bahaya**: latar `#FDECEC`, **tanpa menu bawah**; ikon peringatan merah dengan gelombang berdenyut, angka tensi, chip "Bahaya"; kartu putih berbingkai merah "Segera ke IGD" + gejala yang dicatat; tombol merah "Hubungi 112"; tombol garis "Cari IGD terdekat"; tautan "Kembali ke Beranda"; disclaimer.
5. **Riwayat Kesehatan**: tab Tekanan darah (grafik dan catatan) serta Kunjungan berobat (tanggal, klinik/dokter, tensi, catatan, obat, dosis, dan perubahan resep).
6. **Edukasi & Cek Interaksi**: tab Hipertensi (pengertian, penyebab/proses, gejala, risiko, pencegahan, penanganan), Golongan obat (kegunaan, cara kerja, efek samping, tips, sumber), dan Interaksi.
7. **Profil**: avatar + nama + e-mail; data dasar dan nomor WhatsApp; saklar "Alarm pengingat obat"; tombol garis merah "Hapus akun dan semua data"; tombol ink "Keluar".
8. **Masuk / Daftar**: logo jantung biru berdenyut + "TensiKu"; segmen Masuk/Daftar; input Nama, WhatsApp, E-mail, Kata sandi; checkbox persetujuan data + tautan kebijakan privasi; tombol "Daftar"; disclaimer.
9. **Tambah Obat**: tombol kembali; input Nama obat dan Kekuatan (jumlah dengan pilihan satuan mg/ml); pill Frekuensi; pill Jam minum (dengan ×) + "+ Jam"; saklar "Bunyikan alarm"; disclaimer tentang dosis; tombol "Simpan Obat"; menu (Obat aktif).
10. **Catat Kunjungan**: tanggal/waktu; fasilitas dan tenaga kesehatan opsional; tekanan darah opsional; catatan pemeriksaan; daftar obat+dosis dengan pilihan tetap, ditambah, diganti, dosis dinaikkan/dikurangi, atau dihentikan.

Catatan: data di desain (128/82, 190/125, Amlodipine, nama, tahun lahir) hanyalah contoh, ambil dari API. Cara membuka Riwayat dan Profil dari Beranda belum digambar: tambahkan ketukan pada kartu tensi terakhir menuju Riwayat dan tombol bulat 52 px di header menuju Profil (keputusan manusia, konfirmasi bila ragu).

### 14.3 Animasi

| Elemen | Efek |
|---|---|
| Semua blok | Masuk naik 18px sambil memudar, 0,6 detik, berurutan dengan jeda 0,1 detik |
| Ring progres | Terisi dari kosong, 1,4 detik, mulai setelah 0,4 detik |
| Garis EKG | Tergambar lalu terhapus, berulang tiap 3,2 detik |
| Ikon jantung | Berdenyut (skala 1 ke 1,18), berulang |
| Tombol utama | Cincin bayangan berdenyut, 1,8 detik |
| Lonceng | Bergoyang singkat tiap 3,5 detik |
| Chip kategori (Catat) | Muncul dengan efek pop, berulang |
| Centang | Tergambar dengan `stroke-dashoffset` |
| Grafik | Garis tergambar 1,6 detik, titik muncul setelahnya |
| Saklar | Knob bergeser masuk |
| Peringatan bahaya | Gelombang membesar + ikon bergetar + tombol merah berdenyut |

Aturan: wajib hormati `prefers-reduced-motion: reduce` (matikan semua animasi, tampilkan keadaan akhir). Ring: lingkaran `r=26` di `viewBox 64`, keliling 163,4; nilai akhir diatur lewat `stroke-dashoffset = 163.4 × (1 − persen/100)`. Garis dengan animasi gambar memakai `pathLength="100"`. Salin CSS berikut ke `index.css` sebagai titik awal:

```css
.r{animation:rise .6s cubic-bezier(.2,.8,.2,1) both}
.ring{animation:ring 1.4s .4s ease-out both;transform:rotate(-90deg);transform-box:fill-box;transform-origin:center}
.pulse{animation:pulse 1.8s infinite}
.wig{animation:wig 3.5s infinite;transform-origin:50% 0}
.pop{animation:pop 3.2s infinite}
.ecg{stroke-dasharray:100;animation:ecg 3.2s ease-in-out infinite}
.tick{stroke-dasharray:30;animation:tick 3.2s ease-out infinite}
.beat{animation:beat 1.2s infinite}
@keyframes rise { from { opacity: 0; transform: translateY(18px) } }
@keyframes ring { from { stroke-dashoffset: 163.4 } }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(29,78,216,.45) } 100% { box-shadow: 0 0 0 18px rgba(29,78,216,0) } }
@keyframes wig { 0%,88%,100% { transform: rotate(0) } 91% { transform: rotate(14deg) } 94% { transform: rotate(-12deg) } 97% { transform: rotate(8deg) } }
@keyframes pop { 0%,8% { transform: scale(.6); opacity: 0 } 18%,92% { transform: scale(1); opacity: 1 } 100% { opacity: 0 } }
@keyframes ecg { 0% { stroke-dashoffset: 100 } 60% { stroke-dashoffset: 0 } 100% { stroke-dashoffset: -100 } }
@keyframes tick { 0%,10% { stroke-dashoffset: 30 } 40%,100% { stroke-dashoffset: 0 } }
@keyframes beat { 0%,100% { transform: scale(1) } 15% { transform: scale(1.18) } 30% { transform: scale(1) } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important } }
.ripple{animation:ripple 2s infinite}
.shake{animation:shake 2.4s infinite}
.draw{stroke-dasharray:100;animation:draw 1.6s .3s ease-out both}
.pt{animation:pt .4s 1.6s both;transform-box:fill-box;transform-origin:center}
.knob{animation:knob .6s .5s ease-out both}
.pr{animation:pr 1.8s infinite}
@keyframes ripple { 0% { transform: scale(.8); opacity: .6 } 100% { transform: scale(1.8); opacity: 0 } }
@keyframes shake { 0%,70%,100% { transform: translateX(0) } 75% { transform: translateX(-4px) } 80% { transform: translateX(4px) } 85% { transform: translateX(-3px) } 90% { transform: translateX(3px) } }
@keyframes draw { from { stroke-dashoffset: 100 } }
@keyframes pt { from { opacity: 0; transform: scale(0) } }
@keyframes knob { from { transform: translateX(-28px) } }
@keyframes pr { 0% { box-shadow: 0 0 0 0 rgba(198,40,40,.5) } 100% { box-shadow: 0 0 0 18px rgba(198,40,40,0) } }
```

### 14.4 Aturan komponen untuk agent

- Buat komponen yang dipakai ulang: `Card`, `Chip`, `Button` (primary/secondary/danger), `Ring`, `NavBar`, `Segmented`, `Switch`, `ScreenHeader`, `BpChart`.
- Jangan pakai library UI lain (MUI, Ant Design, dan sejenisnya). Cukup React + Tailwind. Grafik boleh dibuat dengan SVG sendiri seperti di desain.
- Ukuran huruf minimal 16 (kecuali label menu 14). Ikon: SVG inline bergaya garis, bukan emoji.
- Opsi "Ukuran huruf" di Profil mengubah skala huruf seluruh aplikasi.
- Semua teks UI Bahasa Indonesia sederhana dan ramah.

---

## 15. Prompt tambahan untuk desain

### Fase 4B — Design system (kerjakan setelah Fase 4, sebelum Fase 5)
```
Baca docs/SPEC.md bagian 14 dan lihat gambar di docs/design/. Kerjakan HANYA Fase 4B: pasang font DM Sans, isi tailwind.config dengan token bagian 14.1, salin CSS animasi bagian 14.3 ke index.css, lalu buat komponen Card, Chip, Button, Ring, NavBar, Segmented, Switch, ScreenHeader sesuai bagian 14.1 dan 14.4. Buat satu halaman pratinjau sementara (/dev/ui) yang menampilkan semua komponen dan variannya. Jangan membuat layar aplikasi.
```

### Tambahan untuk prompt Fase 5, 6, dan 8
```
Ikuti bagian 14 SPEC.md dan tiru gambar layar yang bersangkutan di docs/design/ (Beranda 01, Catat 02, Obat 03, Peringatan 04, Riwayat 05, Info 06, Profil 07, Masuk 08, Tambah Obat 09). Pakai komponen dari Fase 4B, jangan menulis gaya baru. Setelah selesai, bandingkan hasilnya dengan gambar dan sebutkan perbedaannya.
```
