# Cara Kerja Sistem SipGaji — Dokumentasi Lengkap

Dokumen ini menjelaskan **bagaimana sistem payroll SipGaji bekerja di balik layar**: dari login,
absensi, perhitungan gaji, sampai cetak slip. Ditulis dengan bahasa sederhana supaya mudah
dipahami pembaca yang bukan programmer sekalipun, namun tetap akurat sesuai kode program.

> **Untuk pembaca skripsi:** setiap bagian diakhiri dengan rujukan singkat ke file kode
> (mis. `server/services/payrollService.ts`) dan nama fungsi, sehingga bisa dilacak langsung
> ke implementasinya.

---

## Daftar Isi

1. [Gambaran Besar Sistem](#1-gambaran-besar-sistem)
2. [Teknologi dan Struktur Proyek](#2-teknologi-dan-struktur-proyek)
3. [Tiga Peran Pengguna dan Hak Aksesnya](#3-tiga-peran-pengguna-dan-hak-aksesnya)
4. [Login, Sesi, dan Keamanan](#4-login-sesi-dan-keamanan)
5. [Dashboard](#5-dashboard)
6. [Master Data: Departemen, Jabatan, Karyawan](#6-master-data-departemen-jabatan-karyawan)
7. [Komponen Gaji](#7-komponen-gaji)
8. [Absensi](#8-absensi)
9. [Cuti dan Izin Online](#9-cuti-dan-izin-online)
10. [Kalender dan Hari Libur](#10-kalender-dan-hari-libur)
11. [Penggajian: dari Draft sampai Dibayar](#11-penggajian-dari-draft-sampai-dibayar)
12. [Rumus Perhitungan Gaji (Bagian Terpenting)](#12-rumus-perhitungan-gaji-bagian-terpenting)
13. [Progres Gaji Periode Berjalan](#13-progres-gaji-periode-berjalan)
14. [Slip Gaji dan PDF](#14-slip-gaji-dan-pdf)
15. [Laporan Bulanan dan Ekspor](#15-laporan-bulanan-dan-ekspor)
16. [Pengaturan: Semua Angka Bisa Diubah dari UI](#16-pengaturan-semua-angka-bisa-diubah-dari-ui)
17. [Manajemen User](#17-manajemen-user)
18. [Audit Log](#18-audit-log)
19. [Struktur Database (Tabel dan Hubungannya)](#19-struktur-database-tabel-dan-hubungannya)
20. [Alur Data Sehari-hari (Contoh Nyata)](#20-alur-data-sehari-hari-contoh-nyata)
21. [Daftar Rumus Lengkap](#21-daftar-rumus-lengkap)
22. [Batasan dan Asumsi Sistem](#22-batasan-dan-asumsi-sistem)

---

## 1. Gambaran Besar Sistem

SipGaji adalah aplikasi web untuk mengelola **penggajian karyawan** mulai dari data karyawan,
kehadiran, cuti, sampai slip gaji. Semua proses dilakukan lewat browser — tidak ada aplikasi
desktop yang perlu dipasang.

Ada dua bagian besar:

| Bagian | Tugas | Letak kode |
|---|---|---|
| **Frontend (tampilan)** | Apa yang dilihat dan diklik pengguna di browser | `client/` |
| **Backend (server)** | Menyimpan data, menghitung gaji, membuat PDF/Excel | `server/` |

Keduanya berbicara lewat **API** — alamat seperti `/api/employees` atau `/api/payrolls`.
Frontend mengirim permintaan (mis. "ambil daftar karyawan"), backend menjawab dengan data
berformat JSON. Semua yang tampil di layar hanyalah hasil dari data JSON itu.

**Cara data disimpan:** semua data disimpan di **database MySQL/MariaDB** dalam 17 tabel.
Tidak ada data gaji yang disimpan di browser atau di file biasa — semuanya di database.

**Alur besar penggajian** (ringkas):

```
Data Karyawan  ──┐
Data Absensi   ──┼──► Proses Hitung Gaji ──► Finalisasi ──► Tandai Dibayar ──► Slip Gaji
Data Cuti      ──┤        (draft)              (final)         (paid)         + PDF
Komponen Gaji  ──┤
Bonus + Lembur ──┘
```

---

## 2. Teknologi dan Struktur Proyek

### Teknologi yang dipakai

| Lapisan | Teknologi | Untuk apa |
|---|---|---|
| Tampilan | React 19 + TypeScript + Tailwind CSS | Membuat UI interaktif di browser |
| Server | Node.js + Express 5 + TypeScript | Menerima permintaan, menghitung, mengirim data |
| Database | MySQL 8 / MariaDB | Menyimpan semua data |
| Login | JWT (JSON Web Token) di cookie + bcrypt | Mengenali siapa yang sedang login |
| Excel | ExcelJS | Ekspor/import data ke `.xlsx` |
| PDF | PDFKit | Membuat slip gaji `.pdf` |
| Grafik | Recharts | Grafik di dashboard dan laporan |

### Struktur folder

```
server/                    ← kode backend
  app.ts                   ← daftar semua alamat API + middleware
  index.ts                 ← titik awal: nyalakan server, cek DB, seed
  config.ts                ← konfigurasi dari file .env
  db.ts                    ← koneksi & query ke MySQL
  auth.ts                  ← hash password, JWT, pengecekan role
  migrate.ts               ← membuat tabel dari schema.sql
  seed.ts                  ← mengisi data contoh kalau database kosong
  routes/                  ← satu file per fitur (alamat API)
  services/                ← logika inti (rumus gaji, pajak, PDF, dll.)
  sql/schema.sql           ← definisi 17 tabel database
  utils/date.ts            ← bantuan tanggal (format, hari kerja, dsb.)

client/src/                ← kode frontend
  pages/                   ← satu file per halaman (Absensi, Penggajian, ...)
  components/              ← komponen UI yang dipakai bersama
  lib/api.ts               ← pembungkus pemanggilan API
  context/AuthContext.tsx  ← menyimpan status login di browser
```

---

## 3. Tiga Peran Pengguna dan Hak Aksesnya

Setiap akun punya **role** (peran). Pemeriksaan akses dilakukan di **server** (bukan hanya
di tampilan), jadi tidak bisa diakali lewat browser.

| Role | Bisa melihat | Tidak bisa |
|---|---|---|
| **admin** | Semua data, Pengaturan, Manajemen User, Audit Log | — |
| **hrd** | Data karyawan, absensi, cuti, penggajian, slip, laporan | Manajemen User, Audit Log, mengubah Pengaturan |
| **karyawan** | Dashboard sendiri, absensi sendiri, cuti sendiri, slip sendiri, progres gaji sendiri, kalender sendiri | Semua data karyawan lain |

Pembatasan untuk karyawan diterapkan **per data** (bukan hanya per menu): daftar cuti, daftar
slip, progres gaji, dan kalender semuanya **difilter otomatis** ke data miliknya sendiri di
sisi server. Contohnya `server/routes/payslips.ts`:

```ts
if (user.role === 'karyawan' && row.employee_id !== user.employeeId) {
  throw forbidden('Anda tidak dapat melihat slip gaji karyawan lain');
}
```

Pemeriksaan akses dilakukan oleh dua fungsi di `server/auth.ts`:
- `requireAuth` — memastikan pengguna sudah login (kalau belum → error 401).
- `requireRole('admin', 'hrd')` — memastikan role termasuk yang diizinkan (kalau tidak → error 403).

Contoh pemakaian di `server/app.ts`:

```ts
const staff = requireRole('admin', 'hrd');
app.use('/api/employees', requireAuth, staff, employeesRouter());
app.use('/api/users', requireAuth, requireRole('admin'), usersRouter());
```

**Hal khusus untuk role karyawan:** setiap kali mengakses slip gaji atau pengajuan cuti,
server **mencocokkan** apakah data itu milik karyawan yang sedang login. Kalau bukan miliknya,
server menolak (`403`) walaupun ID-nya diubah di URL. Logika ini ada di
`server/routes/payslips.ts` (`loadPayslip`) dan `server/routes/leaves.ts`.

**Satu karyawan ↔ satu akun:** bila role karyawan, akun **wajib** dihubungkan ke satu data
karyawan (`users.employee_id`). Aturan ini dicek di `server/routes/users.ts`.

---

## 4. Login, Sesi, dan Keamanan

### 4.1 Cara kerja login

1. Pengguna mengisi email + password.
2. Server mencari akun berdasarkan email (`server/routes/auth.ts`).
3. Password yang dimasukkan **dicocokkan** dengan hash tersimpan memakai `bcrypt.compare`.
   Password asli **tidak pernah disimpan** — yang disimpan hanyalah hash-nya.
4. Kalau cocok, server membuat **token JWT** dan mengirimnya ke browser dalam **cookie
   `httpOnly`** bernama `sipgaji_token`.
5. Setiap kali pengguna membuka halaman, browser otomatis mengirim cookie itu. Server
   membaca cookie, memverifikasi token, lalu tahu siapa yang sedang login.

**Kenapa `httpOnly`?** Supaya token tidak bisa dibaca/diambil oleh skrip berbahaya di browser.
**Kenapa `sameSite=lax`?** Supaya cookie tidak ikut terkirim dari situs lain (mencegah CSRF).
**`secure=true`** (di produksi) berarti cookie hanya dikirim lewat HTTPS.

### 4.2 Isi token dan masa berlakunya

Token berisi dua hal penting: `sub` (ID pengguna) dan `role`. Masa berlakunya diatur
`JWT_EXPIRES_IN` (default **8 jam**).

Selain itu, pada setiap permintaan, server **memuat ulang** data pengguna dari database
(`requireAuth` di `server/auth.ts`) — bukan hanya percaya pada isi token. Tujuannya:

- kalau akun **dinonaktifkan** admin, akses langsung putus walaupun token belum kedaluwarsa;
- kalau **role** diubah, perubahan langsung berlaku.

### 4.3 Batas percobaan login (anti brute-force)

Karena aplikasi bisa diakses publik, login diberi pembatasan: maksimal **10 kali gagal per
15 menit** untuk kombinasi IP + email yang sama. Kalau melewati batas, server menjawab
`429 Terlalu banyak percobaan login`. Hitungan **direset** begitu login berhasil.
Angka ini bisa diubah lewat env `LOGIN_RATE_LIMIT_MAX` dan `LOGIN_RATE_LIMIT_WINDOW_MS`.
Implementasinya di `server/routes/auth.ts` (`createLoginRateLimiter`).

### 4.4 Ganti password sendiri

Setiap pengguna bisa mengganti password sendiri di `/api/auth/change-password`. Syaratnya:
password lama harus cocok, password baru minimal 6 karakter, dan tidak boleh sama dengan
password lama.

### 4.5 Yang ikut tercatat

Setiap login berhasil, login gagal, logout, dan ganti password dicatat ke **audit log**
(tabel `audit_logs`) lengkap dengan IP dan waktu.

---

## 5. Dashboard

Dashboard adalah halaman pertama setelah login. Isinya **berbeda menurut role**
(`server/routes/dashboard.ts`).

### Dashboard admin/HRD

- **Statistik**: jumlah karyawan (total & aktif), departemen, jabatan.
- **Kehadiran hari ini**: berapa hadir, terlambat, alpha, izin/sakit/cuti, dan berapa yang
  belum tercatat. Persentase kehadiran dihitung `hadir ÷ karyawan aktif × 100%` (jadi 0%
  pada hari Sabtu/Minggu).
- **Status payroll bulan ini**: sudah ada periode? masih draft, final, atau sudah dibayar?
  Total gaji bersih bulan ini berapa?
- **Tren gaji 6 bulan**: total gaji bersih per bulan dari 6 bulan terakhir (untuk grafik).
- **Komposisi departemen**: jumlah karyawan tiap departemen.
- **Cuti menunggu persetujuan**: daftar pengajuan berstatus `pending`.

### Dashboard karyawan

- Data singkat dirinya (jabatan, departemen, gaji pokok).
- **Slip gaji terakhir** miliknya.
- Kehadirannya bulan ini (hadir/terlambat/alpha).
- Sisa kuota cuti.
- Status pengajuan cutinya.

Semua data di dashboard karyawan **hanya** yang miliknya sendiri.

---

## 6. Master Data: Departemen, Jabatan, Karyawan

### 6.1 Departemen

Tabel `departments` — hanya berisi kode dan nama. Dipakai untuk mengelompokkan karyawan
(serta sebagai pengelompokan di laporan). Departemen yang masih punya karyawan **tidak bisa
dihapus** (aturan FK `ON DELETE RESTRICT`).

### 6.2 Jabatan

Tabel `positions` — nama jabatan + **gaji pokok** (`base_salary`). Gaji pokok inilah dasar
perhitungan gaji karyawan yang menjabat posisi tersebut. Jabatan juga **tidak bisa dihapus**
kalau masih dipakai karyawan.

### 6.3 Karyawan

Tabel `employees`. Data utama tiap karyawan:

| Kolom | Arti |
|---|---|
| `employee_code` | Kode karyawan, **otomatis** `EMP-001`, `EMP-002`, dst. |
| `full_name`, `email`, `phone`, `gender`, `birth_date`, `address` | Data pribadi |
| `department_id`, `position_id` | Departemen & jabatan (menentukan gaji pokok) |
| `join_date` | **Tanggal mulai kerja** — dipakai untuk hitung prorata gaji |
| `status` | `aktif` atau `nonaktif` |
| `ptkp_status` | Status pajak (TK/0 … K/3), dipakai untuk PPh 21 |

**Kode karyawan otomatis:** server mengambil angka terbesar dari kode yang ada, ditambah 1
(`generateEmployeeCode` di `server/routes/employees.ts`). Contoh: terakhir `EMP-018` →
berikutnya `EMP-019`.

**Yang diatur saat buat/ubah karyawan:**
- `componentIds` — daftar komponen gaji yang dipasang untuk karyawan ini. Kalau diisi,
  server **mengganti seluruh** komponen karyawan tersebut (hapus lama, tambah baru).

**Gaji pokok tidak disimpan di tabel karyawan** — nilainya diambil dari jabatannya
(`positions.base_salary`). Jadi kalau gaji pokok jabatan diubah, karyawan yang menjabat
jabatan itu ikut berubah (untuk perhitungan berikutnya).

**Import/Export Excel** (`server/routes/employeesExcel.ts`):
- **Template** Excel bisa diunduh untuk mengisi data secara massal.
- **Import** membaca file `.xlsx`, memeriksa isinya, lalu membuat data. Baris yang salah
  dilaporkan; status import dikembalikan dalam ringkasan.
- **Export** mengunduh seluruh data karyawan dalam bentuk `.xlsx`.

**Daftar riwayat slip per karyawan** juga ditampilkan di halaman detail karyawan
(slip yang sudah pernah diterbitkan beserta gaji bersihnya).

---

## 7. Komponen Gaji

Tabel `components` berisi **master** tunjangan dan potongan. Ada dua jenis:

| Jenis | Efek |
|---|---|
| `tunjangan` | **Menambah** penghasilan |
| `potongan` | **Mengurangi** penghasilan |

Dan dua cara menghitung nilainya (`calc_method`):

| Cara | Rumus | Contoh |
|---|---|---|
| `nominal` | Nilai tetap | Tunjangan Makan = Rp 750.000 |
| `persentase` | `persen ÷ 100 × gaji pokok` | BPJS Kesehatan 1% dari gaji pokok |

Komponen dipasang ke karyawan lewat tabel `employee_components`. Satu karyawan bisa
mempunyai banyak komponen, dan **tergantung** komponen mana yang dipilih (tidak semua
karyawan punya semua komponen).

**Komponen yang dinonaktifkan** (`is_active = 0`) tidak diperhitungkan saat gaji dihitung.

Perhitungan satu komponen ada di `server/services/attendanceRules.ts` (`calculateComponent`):

```ts
nilai = (calcMethod === 'nominal')
        ? amount
        : (amount / 100) * baseSalary
```

---

## 8. Absensi

Tabel `attendance` — satu baris = satu karyawan + satu tanggal.

### 8.1 Isi data absensi

| Kolom | Arti |
|---|---|
| `date` | Tanggal (YYYY-MM-DD) |
| `status` | `hadir`, `terlambat`, `izin`, `sakit`, `cuti`, `alpha` |
| `check_in`, `check_out` | Jam masuk/pulang (HH:MM) |
| `late_minutes` | Menit terlambat (hasil hitungan otomatis) |
| `overtime_minutes` | Menit lembur (hasil hitungan otomatis) |
| `notes` | Catatan |

### 8.2 Bagaimana terlambat dan lembur dihitung

Saat HRD/Admin mengisi oleh absensi dengan status `hadir` dan jam masuk, server langsung
menghitung dua hal (`deriveAttendance` di `server/services/attendanceRules.ts`):

```
Terlambat (menit) = maks(0,  jam_masuk − (jam_masuk_kerja + toleransi))
Lembur  (menit)   = maks(0,  jam_pulang − jam_pulang_kerja)
```

Kalau `Terlambat > 0`, statusnya otomatis menjadi **`terlambat`** (bukan `hadir`).

Contoh dengan jam kerja 08:00–17:00 dan toleransi 0:
- Masuk 07:50, pulang 17:10 → terlambat 0, lembur 10 menit → status **hadir**.
- Masuk 08:20, pulang 17:00 → terlambat 20 menit, lembur 0 → status **terlambat**.
- Masuk 08:20, pulang 18:30 → terlambat 20 menit, lembur 90 menit → status **terlambat**.

Tugas HRD cukup mengisi **jam masuk & jam pulang**; menit terlambat/lembur dihitung otomatis.

### 8.3 Validasi

- Untuk status `hadir`, **jam masuk wajib diisi**.
- Kalau jam pulang diisi, harus **lebih besar** dari jam masuk.
- Format jam dinormalisasi (`8:5` → `08:05`).

### 8.4 Daftar dan filter

Halaman absensi menampilkan data per periode (bulan/tahun) dengan filter **cari**
(nama/kode karyawan), **status**, **karyawan**, dan **tanggal** tertentu.

### 8.5 Auto-alpha (otomatis dihitung saat gaji)

Kalau ada hari kerja (Senin–Jumat, bukan hari libur) yang **sudah lewat** dan **tidak punya
catatan absensi sama sekali**, maka pada saat perhitungan gaji hari itu dihitung **alpha**
(otomatis). Aturannya (`findUnrecordedWorkdays` di `server/services/payrollService.ts`):

- hanya hari Senin–Jumat;
- bukan hari libur nasional / cuti bersama;
- hanya tanggal **sampai kemarin** (hari ini tidak dihitung);
- mulai dari `join_date` bila karyawan masuk di tengah periode;
- tanggal yang **sudah ada catatan** (status apa pun) tidak dihitung alpha.

Tujuan aturan ini: supaya karyawan tidak "lolos" dari potongan alpha hanya karena absensinya
kelupaan diinput.

---

## 9. Cuti dan Izin Online

Tabel `leave_requests` — karyawan mengajukan, HRD/admin menyetujui atau menolak.

### 9.1 Jenis pengajuan

| Jenis | Memakai kuota cuti? |
|---|---|
| `cuti` | **Ya** — kuota berkurang |
| `izin` | Tidak |
| `sakit` | Tidak |

### 9.2 Alur pengajuan

1. **Karyawan mengajukan** (tanggal mulai, tanggal selesai, alasan).
2. Server menghitung **jumlah hari kerja efektif** dalam rentang itu — hanya Senin–Jumat
   yang **bukan hari libur** (`getEffectiveWorkdays` di `server/services/holidays.ts`).
   Jadi cuti Sabtu–Senin dihitung **1 hari**, bukan 2.
3. **Validasi:** minimal ada 1 hari kerja; **tidak boleh bentrok** dengan pengajuan lain yang
   masih `pending`/`approved`; untuk jenis cuti, **sisa kuota harus cukup**.
4. Status awal → `pending`.
5. **HRD/admin menyetujui (approve)** atau **menolak (reject)**.
6. Kalau **approve**: dalam satu transaksi database, sistem
   - membuat catatan absensi **otomatis** untuk setiap tanggal cuti/izin (status mengikuti
     jenisnya: `cuti`, `izin`, `sakit`), dengan catatan `"Dari pengajuan #<id>: <alasan>"`;
   - untuk jenis **cuti**, menambah `used` (terpakai) di saldo cuti tahunan;
   - mengubah status pengajuan → `approved`.
   Kalau ada langkah yang gagal, semuanya dibatalkan (transaksi `withTransaction`).

7. **Karyawan bisa membatalkan** pengajuan selama statusnya masih `pending` (tidak bisa
   membatalkan milik orang lain).

### 9.3 Kuota cuti

Tabel `leave_balances` — satu baris per karyawan per tahun: `quota` (default 12 hari/tahun
dari Pengaturan) dan `used` (terpakai). Baris ini dibuat **otomatis** saat pertama kali
dibutuhkan. Sisa kuota = `quota − used`.

### 9.4 Dampak ke gaji

Absensi hasil approve akan **masuk perhitungan gaji** sebagai:
- `izin`/`sakit`/`cuti` → dihitung sebagai **hari berbayar** (tidak memotong gaji),
  masuk ke `paid_leave_days`.
- Hanya `alpha` yang memotong gaji (lihat bab 12).

---

## 10. Kalender dan Hari Libur

Tabel `holidays` — tanggal yang ditandai sebagai hari libur.

| Jenis | Contoh |
|---|---|
| `libur_nasional` | 17 Agustus, 1 Januari |
| `cuti_bersama` | Cuti bersama Lebaran |

**Kenapa penting:** hari libur **tidak dihitung** sebagai:
- hari kerja efektif (untuk cuti/izin);
- hari yang di-alpha otomatis;
- hari kerja untuk perhitungan prorata gaji.

Halaman kalender (`/api/calendar`) menampilkan gabungan dalam satu bulan: **hari libur +
weekend + catatan absensi**, sehingga HRD melihat gambaran bulan sekilas. HRD/admin bisa
memilih karyawan tertentu; **karyawan hanya melihat kalender absensinya sendiri**
(`server/routes/calendar.ts`).

Menambah hari libur bisa **satu tanggal** atau **satu rentang** (mis. cuti bersama 3 hari
sekaligus — tanggal yang sudah ditandai dilewati).

---

## 11. Penggajian: dari Draft sampai Dibayar

Tabel `payrolls` (satu baris per periode) dan `payroll_items` (satu baris per karyawan per
periode) plus `payroll_item_details` (rincian tiap baris).

### 11.1 Tiga status dan artinya

```
  DRAFT  ────(finalisasi)───►  FINAL  ────(tandai dibayar)───►  PAID
```

| Status | Artinya | Yang boleh dilakukan |
|---|---|---|
| `draft` | Masih dihitung ulang, belum resmi | Hitung ulang, tambah/hapus bonus |
| `final` | **Sudah dikunci** — slip terbit, nomor slip dibuat | Tidak bisa dihitung ulang lagi |
| `paid` | Sudah dibayarkan | Selesai |

**Perbedaan penting:** selama `draft`, angka masih bisa berubah. Begitu `final`, isinya
**tidak bisa diubah** — ini disebut **snapshot**: nama, jabatan, departemen, gaji pokok,
dan rincian gaji disimpan "apa adanya" pada saat final.

**Kenapa snapshot penting?** Supaya slip gaji lama tidak berubah kalau nanti master data
diubah (mis. gaji pokok jabatan dinaikkan). Perubahan master hanya memengaruhi periode/draft
berikutnya.

### 11.2 Langkah-langkah penggajian

**1) Buat periode** (`createPayroll` di `server/services/payrollService.ts`)
- Satu periode = satu bulan + satu tahun. **Tidak boleh dobel** untuk bulan/tahun yang sama.
- Status awal `draft`.
- Langsung dihitung otomatis (memanggil `recalculatePayroll`).

**2) Hitung ulang** (`recalculatePayroll`) — hanya untuk status `draft`
- Mengambil **semua karyawan aktif** yang `join_date ≤ akhir periode`.
- Menghapus item lama, lalu menghitung ulang semuanya dalam satu transaksi.
- Data yang dipakai: absensi periode itu, komponen gaji karyawan, bonus yang ditambahkan,
  pengaturan terbaru, dan daftar hari libur.

**3) Tambah/hapus bonus** (`addBonus` / `deleteBonus`)
- Bonus itu `nominal` per karyawan per periode (tabel `payroll_bonuses`), contoh: "Bonus
  kinerja", "THR".
- Setiap tambah/hapus bonus, gaji **otomatis dihitung ulang**.
- Hanya bisa saat `draft`.

**4) Finalisasi** (`finalizePayroll`)
- Memeriksa ada tidaknya item (kalau kosong → tidak bisa final).
- Memberi **nomor slip otomatis** untuk tiap item:
  `SLIP-<tahun><bulan>-<4 angka ID item>`, mis. `SLIP-202612-0213`.
- Status → `final`, mencatat siapa & kapan.

**5) Tandai dibayar** (`markPayrollPaid`)
- Hanya bisa dari status `final`. Status → `paid`, mencatat siapa & kapan.

### 11.3 Yang tampil di halaman detail periode

- Ringkasan total seluruh karyawan: total gaji pokok, tunjangan, bonus, lembur,
  bruto, potongan, dan **total gaji bersih**.
- Daftar per karyawan (bisa diurutkan/dicari).
- **Peringatan absensi belum tercatat**: sistem menampilkan tanggal kerja yang belum punya
  catatan absensi — supaya HRD lengkapi dulu sebelum finalisasi.

### 11.4 Rincian baris (details)

Setiap item gaji punya **rincian** (`payroll_item_details`) yang menjadi isi slip:

- kategori `gaji_pokok`
- kategori `tunjangan`
- kategori `potongan`
- kategori `bonus`
- kategori `lembur`
- kategori `alpha`
- kategori `terlambat`
- kategori `pph21`

Rincian ini yang ditampilkan di layar dan di PDF, sehingga angka tidak "numpuk" jadi satu.

---

## 12. Rumus Perhitungan Gaji (Bagian Terpenting)

Semua rumus di bawah ini dapat diubah dari menu **Pengaturan**, kecuali yang ditandai tetap.

### 12.1 Gaji pokok (dan prorata karyawan baru)

Gaji pokok diambil dari **jabatan** karyawan.

Ada aturan khusus untuk karyawan yang **baru masuk di tengah periode**
(`calculateProratedBaseSalary` di `server/services/payrollService.ts`):

```
jika join_date <= awal periode            → gaji pokok PENUH
jika join_date > akhir periode            → 0 (belum berhak)
selain itu (join di tengah periode):
   hari_kerja = jumlah hari kerja (Senin–Jumat, bukan libur)
                sejak join_date s.d. akhir periode
   jika hari_kerja >= pembagi (default 22)  → gaji pokok PENUH
   selain itu → gaji pokok × hari_kerja ÷ pembagi
```

**Contoh:** gaji pokok Rp 6.000.000, pembagi 22, masuk 23 Desember (periode 1–31 Des).
Hari kerja 23–31 Des = 7 hari → gaji pokok = 6.000.000 × 7 ÷ 22 = **Rp 1.909.091**.

> Pembagi "Hari Kerja per Bulan" default 22 — bisa diubah di Pengaturan.

### 12.2 Tunjangan dan potongan tetap

Untuk setiap komponen yang terpasang ke karyawan:

```
tunjangan  → dijumlahkan ke "total tunjangan tetap"
potongan   → dijumlahkan ke "total potongan tetap"
nilai = nominal  ATAU  persen ÷ 100 × gaji pokok
```

### 12.3 Bonus

Semua bonus karyawan pada periode tersebut dijumlahkan menjadi `bonus_total`.

### 12.4 Lembur

(`calculateOvertimePay` di `server/services/attendanceRules.ts`)

```
upah sejam = gaji pokok ÷ pembagi lembur (default 173)
```

Per hari lembur:

```
jam pertama (s.d. 60 menit pertama) × 1,5 × upah sejam
sisanya                              × 2,0 × upah sejam
```

**Contoh:** gaji pokok Rp 6.000.000, lembur 90 menit dalam sehari:
- upah sejam = 6.000.000 ÷ 173 = Rp 34.682
- 60 menit pertama: 60/60 × 34.682 × 1,5 = Rp 52.023
- sisa 30 menit: 30/60 × 34.682 × 2 = Rp 34.682
- Total hari itu = **Rp 86.705**

**Penting:** lembur dihitung dari **gaji pokok penuh**, bukan gaji pokok hasil prorata.
Dan pengali 1,5/2 serta batas 60 menit **bisa diubah** di Pengaturan.

### 12.5 Penghasilan bruto (gross)

```
bruto = gaji pokok (setelah prorata) + total tunjangan + bonus + upah lembur
```

### 12.6 Potongan Alpha

(`calculateAlphaDeduction`)

```
potongan alpha = (gaji pokok ÷ pembagi alpha) × jumlah hari alpha
```

- Pembagi alpha default **22**.
- Hari alpha = alpha yang dicatat **+** alpha otomatis (hari kerja terlewat tanpa catatan).
- Memakai **gaji pokok penuh** (bukan hasil prorata).
- Catatan alpha pada hari libur **diabaikan**.

**Contoh:** gaji pokok 6.000.000, 2 hari alpha → 6.000.000 ÷ 22 × 2 = **Rp 545.455**.

### 12.7 Denda keterlambatan

(`calculateLateDeduction`)

```
denda = jumlah hari terlambat × denda per hari (default Rp 10.000)
```

Denda dihitung **per hari** (bukan per menit). Status `terlambat` pada hari libur tidak
dihitung.

### 12.8 PPh 21 (pajak penghasilan)

(`calculatePph21` di `server/services/pph21.ts`) — metode **netto disetahunkan sederhana**:

```
1. Bruto setahun      = bruto sebulan × 12
2. Biaya jabatan      = min(bruto setahun × 5%, maks Rp 6.000.000/tahun)
3. Iuran karyawan     = total potongan tetap sebulan × 12    (mis. BPJS)
4. Penghasilan neto   = bruto setahun − biaya jabatan − iuran karyawan
5. PKP                = maks(0, neto − PTKP tahunan)   → dibulatkan ke bawah ribuan
6. Pajak setahun      = jumlah (PKP lapisan × tarif lapisan)
7. Pajak sebulan      = pajak setahun ÷ 12   → dibulatkan ke rupiah
```

**Tarif progresif (UU HPP, default):**

| Lapisan PKP tahunan | Tarif |
|---|---|
| s.d. Rp 60 juta | 5% |
| Rp 60 jt – 250 jt | 15% |
| Rp 250 jt – 500 jt | 25% |
| Rp 500 jt – 5 M | 30% |
| di atas Rp 5 M | 35% |

**PTKP tahunan (tetap di kode):**

| Kode | PTKP setahun | Keterangan |
|---|---|---|
| TK/0 | Rp 54.000.000 | Tidak kawin, 0 tanggungan |
| TK/1 | Rp 58.500.000 | |
| TK/2 | Rp 63.000.000 | |
| TK/3 | Rp 67.500.000 | |
| K/0 | Rp 58.500.000 | Kawin, 0 tanggungan |
| K/1 | Rp 63.000.000 | |
| K/2 | Rp 67.500.000 | |
| K/3 | Rp 72.000.000 | |

**Contoh ringkas:** bruto sebulan Rp 6.000.000, TK/0, potongan BPJS Rp 180.000.
- bruto setahun = 72.000.000
- biaya jabatan = 5% × 72 jt = 3.600.000
- iuran setahun = 2.160.000
- neto = 72.000.000 − 3.600.000 − 2.160.000 = 66.240.000
- PKP = 66.240.000 − 54.000.000 = 12.240.000 → dibulatkan 12.240.000
- pajak setahun = 5% × 12.240.000 = 612.000
- **PPh 21 sebulan = Rp 51.000**

### 12.9 Total potongan dan gaji bersih (net)

```
total potongan = total potongan tetap
               + potongan alpha
               + denda keterlambatan
               + PPh 21

gaji bersih    = bruto − total potongan
```

Semua angka dibulatkan ke rupiah penuh (`Math.round`) supaya tidak ada pecahan sen.

---

## 13. Progres Gaji Periode Berjalan

Fitur ini menjawab pertanyaan: *"Kalau bulan ini berhenti sampai hari ini, karyawan sudah
mendapat berapa?"* — dipakai untuk laporan **perolehan awal bulan s.d. tanggal tertentu**
(`server/services/payrollProgress.ts`).

Cara kerjanya sama dengan perhitungan gaji, tetapi **rentang waktunya** dibatasi
(awal bulan s.d. tanggal yang dipilih, mis. 1–15), bukan satu bulan penuh:

- gaji pokok dihitung **prorata** untuk rentang tersebut;
- hanya absensi pada rentang itu yang dipakai;
- ada bagian **"belum tercatat"** — hari kerja yang belum ada catatan absensi
  **tidak** langsung dianggap alpha (berbeda dengan penggajian bulan penuh).

Fitur ini juga bisa diekspor ke Excel (`/api/payroll-progress/export`).

**Siapa yang bisa melihat:** semua role. Untuk role **karyawan**, laporannya otomatis
dibatasi hanya untuk dirinya sendiri (`server/routes/payrollProgress.ts`).

---

## 14. Slip Gaji dan PDF

### 14.1 Siapa bisa melihat slip apa

| Role | Bisa melihat |
|---|---|
| admin, hrd | Semua slip |
| karyawan | **Hanya miliknya sendiri** |

Slip hanya terlihat kalau periode penggajian minimal sudah **final** (nomor slip sudah ada).
Logika pembatasan ada di `loadPayslip` (`server/routes/payslips.ts`).

### 14.2 Isi slip

- Identitas karyawan: nama, kode, departemen, jabatan, email, tanggal masuk, PTKP.
- Periode dan status (final/paid).
- **Rekap absensi**: hadir, terlambat, alpha, cuti/izin berbayar, menit lembur.
- **Daftar penerimaan** (gaji pokok, tunjangan, bonus, lembur) dan **daftar potongan**
  (potongan tetap, alpha, terlambat, PPh 21) — diambil dari `payroll_item_details`.
- Ringkasan: bruto, total potongan, **gaji bersih**.
- Data perusahaan & penandatangan (dari Pengaturan).

### 14.3 PDF

Dibuat dengan library PDFKit (`server/services/payslipPdf.ts` → `buildPayslipPdf`).
Dikirim langsung ke browser:
- `/api/payslips/:id` → tampil di layar (inline);
- `/api/payslips/:id/pdf?download=1` → diunduh sebagai file.

Nama file otomatis: `slip-gaji-<kode>-<tahun>-<bulan>.pdf`.
Ada juga tombol **cetak** yang mencetak tampilan slip (format A4).

---

## 15. Laporan Bulanan dan Ekspor

Tabel datanya **bukan** hasil query ke absensi — laporan mengambil dari **snapshot
`payroll_items`** periode itu. Jadi laporan selalu sesuai dengan yang sudah difinalisasi.

Laporan hanya tersedia kalau periode berstatus **final** atau **paid** (`server/routes/reports.ts`):
- kalau belum ada periode → laporan kosong dengan alasan `no_payroll`;
- kalau masih `draft` → laporan tidak tersedia (alasan `draft`), karena angkanya masih bisa
  berubah.

Isinya:
- **Rekap total** seluruh karyawan (gaji pokok, tunjangan, bonus, lembur, bruto, potongan,
  gaji bersih).
- **Rekap per departemen** (jumlah karyawan, total tiap komponen, gaji bersih) — sekaligus
  jadi data grafik.
- **Rekap per karyawan** (tiap item beserta slip number).

Ekspor tersedia dalam **Excel** (`.xlsx`, dibuat dengan ExcelJS) dan **CSV**, serta versi
cetak.

**Siapa yang bisa melihat laporan:** hanya **admin dan HRD**
(`server/app.ts` — `/api/reports` memakai `requireRole('admin','hrd')`).

---

## 16. Pengaturan: Semua Angka Bisa Diubah dari UI

Tabel `settings` menyimpan pasangan **kunci–nilai**. Semua angka perhitungan gaji
**tidak ditulis mati di kode** — bisa diubah admin di menu Pengaturan, lalu dipakai pada
perhitungan berikutnya.

### 16.1 Kelompok pengaturan dan nilai bawaannya

| Kelompok | Kunci | Bawaan | Arti |
|---|---|---|---|
| **Absensi** | jam masuk kerja | `08:00` | Jam masuk normal |
| | jam pulang kerja | `17:00` | Jam pulang normal |
| | toleransi terlambat | `0` menit | Masih dianggap hadir |
| | hari kerja per bulan | `22` | Pembagi prorata gaji pokok |
| **Lembur** | pembagi upah sejam | `173` | `gaji pokok ÷ angka ini` |
| | pengali lembur 1 | `1,5` | Untuk jam pertama |
| | pengali lembur 2 | `2` | Untuk jam berikutnya |
| | batas jam pertama | `60` menit | Batas "jam pertama" |
| **Potongan** | denda terlambat/hari | `Rp 10.000` | Potongan per hari terlambat |
| | pembagi potongan alpha | `22` | `gaji pokok ÷ angka ini` per hari alpha |
| **Cuti** | kuota cuti tahunan | `12` hari | Per karyawan per tahun |
| **PPh 21** | persen biaya jabatan | `5%` | Dari bruto setahun |
| | maks biaya jabatan | `Rp 6.000.000` | Per tahun |
| | batas lapisan PKP | `[60jt, 250jt, 500jt, 5M, 0]` | `0` = tak terhingga |
| | tarif per lapisan | `[5%, 15%, 25%, 30%, 35%]` | Sesuai urutan lapisan |
| **Perusahaan** | nama, alamat, telepon, email, inisial logo, nama & jabatan penandatangan | — | Untuk header slip & laporan |

### 16.2 Riwayat perubahan pengaturan

Setiap perubahan dicatat di tabel `settings_history`: **siapa**, **kapan**, **nilai lama →
nilai baru**. Jadi kalau ada angka yang berubah dan membuat hitungan berbeda, ada jejak
yang bisa ditelusuri.

Siapa yang boleh: **membaca** pengaturan boleh admin dan HRD; **mengubah** hanya **admin**
(diperiksa di `server/app.ts` — `GET` → staff, selain itu → `requireRole('admin')`).

### 16.3 Validasi

Saat admin menyimpan pengaturan, server memeriksa masuk akal tidaknya angka tersebut
(`server/services/settings.ts`), mis.:
- pengali lembur 0–10;
- pembagi alpha harus > 0 (dan ≤ 31);
- jumlah lapisan PKP harus **sama** dengan jumlah tarif;
- batas lapisan harus **menaik**.

Kalau ada perhitungan lama yang sudah `final`, nilainya **tidak berubah** — karena sudah
disimpan sebagai snapshot.

---

## 17. Manajemen User

Hanya **admin** yang bisa mengakses (`server/routes/users.ts`).

- **Buat akun**: nama, email (unik), password (min 6 karakter), role, status aktif,
  dan tautan ke karyawan.
- **Role karyawan wajib terhubung** ke satu data karyawan; satu karyawan hanya boleh
  terhubung ke **satu akun**.
- **Ubah akun**: bisa ganti nama, email, role, status, tautan karyawan, dan (opsional)
  password baru.
- **Reset password**: admin bisa menetapkan password baru untuk pengguna lain.
- **Hapus akun** — ada pengaman.
- **Nonaktifkan akun** — akun nonaktif tidak bisa login.

**Pengaman penting:**
- Admin **tidak bisa menonaktifkan dirinya sendiri**.
- Admin **tidak boleh mengubah role** akunnya sendiri.
- Admin **tidak bisa menghapus** akunnya sendiri.
- **Harus selalu tersisa minimal satu admin aktif** — sistem menolak kalau perubahan akan
  membuat jumlah admin aktif menjadi nol.

Password yang diisi admin **selalu di-hash** (bcrypt) sebelum disimpan.

---

## 18. Audit Log

Tabel `audit_logs` — jejak siapa melakukan apa dan kapan.

Yang dicatat (`server/services/audit.ts` → `auditLog`):
- `action` — jenis aksi (mis. `login`, `login.failed`, `logout`, `leave.approve`,
  `user.reset_password`, `settings.update`)
- `entity`, `entity_id` — data yang disentuh (mis. `user`, `leave`, `payroll`)
- `description` — keterangan singkat
- `user_name`, `user_role`, `user_id` — pelakunya
- `ip_address` — alamat IP pelaku
- `created_at` — waktu

Halaman Audit Log (admin) bisa **difilter** berdasarkan aksi/pengguna/ tanggal dan **dicari**.

Catatan: pencatatan log **tidak pernah menggagalkan** proses utama — kalau gagal mencatat,
kesalahannya hanya ditulis ke log server (`console.error`).

---

## 19. Struktur Database (Tabel dan Hubungannya)

Semua tabel dibuat otomatis saat aplikasi start dari `server/sql/schema.sql`
(`CREATE TABLE IF NOT EXISTS` — aman dijalankan berulang).

### 19.1 Daftar 17 tabel

| Kelompok | Tabel | Isi |
|---|---|---|
| **Master** | `departments` | Departemen |
| | `positions` | Jabatan + gaji pokok |
| | `employees` | Data karyawan |
| | `components` | Master komponen gaji |
| | `employee_components` | Komponen apa saja milik karyawan |
| **Absensi & cuti** | `attendance` | Kehadiran harian |
| | `leave_requests` | Pengajuan cuti/izin |
| | `leave_balances` | Saldo cuti per karyawan per tahun |
| | `holidays` | Hari libur |
| **Penggajian** | `payrolls` | Periode penggajian (bulan/tahun) |
| | `payroll_items` | Gaji satu karyawan dalam satu periode |
| | `payroll_item_details` | Rincian baris gaji |
| | `payroll_bonuses` | Bonus per karyawan per periode |
| **Sistem** | `users` | Akun pengguna |
| | `settings` | Pengaturan (kunci–nilai) |
| | `settings_history` | Riwayat perubahan pengaturan |
| | `audit_logs` | Jejak aktivitas |

### 19.2 Hubungan antar tabel (ringkas)

```
departments ←── employees ──→ positions
                   │
                   ├──→ users (employee_id)
                   ├──→ employee_components ──→ components
                   ├──→ attendance
                   ├──→ leave_requests
                   ├──→ leave_balances
                   └──→ payroll_items ──→ payrolls
                              └──→ payroll_item_details
                              └──→ payroll_bonuses

users ←── settings_history
users ←── audit_logs
```

### 19.3 Aturan penting di database

- **ON DELETE RESTRICT** (`employees` → `departments`/`positions`): data yang masih dipakai
  **tidak bisa dihapus** — mencegah data karyawan "menggantung" tanpa departemen.
- **ON DELETE CASCADE**: contoh `payroll_item_details` ikut terhapus kalau item gajinya
  dihapus (dipakai saat hitung ulang).
- **ON DELETE SET NULL**: contoh `audit_logs.user_id` — kalau akunnya dihapus, log tetap ada
  tapi tanpa mengacu ke akun.
- **Nilai uang** memakai `DECIMAL(15,2)`, bukan angka desimal biasa, supaya tidak ada
  pembulatan aneh.
- **Email karyawan dan kode karyawan unik** — tidak bisa dobel.

### 19.4 Kolom penting di tabel penggajian

`payroll_items` menyimpan **semua angka hasil hitungan** (snapshot) — tidak dihitung ulang
saat ditampilkan:

```
base_salary, present_days, late_days, absent_days, paid_leave_days, overtime_minutes,
fixed_allowance_total, bonus_total, overtime_pay, gross_salary,
alpha_deduction, late_deduction, fixed_deduction_total, pph21_deduction,
total_deductions, net_salary, slip_number
```

---

## 20. Alur Data Sehari-hari (Contoh Nyata)

Misalkan HRD melakukan rutinitas bulanan:

**A. Menyiapkan data**

1. **Login** sebagai HRD/admin → dapat cookie sesi.
2. Tambah/hapus **karyawan** (kalau ada yang masuk/keluar) → kode otomatis `EMP-019`.
3. Isi/ubah **hari libur** bulan itu (kalau ada cuti bersama).
4. **Pengajuan cuti** masuk → HRD klik **Setujui** → sistem **otomatis membuat catatan
   absensi** + mengurangi kuota cuti.

**B. Mencatat kehadiran**

5. Buka halaman **Absensi** → pilih bulan → catat **jam masuk & pulang** tiap karyawan.
   Status `terlambat` dan menit lembur otomatis dihitung.
6. Karyawan yang tidak masuk tanpa keterangan **tidak perlu dicatat** — nanti otomatis
   dihitung alpha saat gaji dihitung.

**C. Menghitung gaji**

7. **Penggajian → Buat periode** (mis. Desember 2026) → status `draft`, langsung terhitung.
8. Periksa angka. Kalau perlu tambah **bonus** (mis. bonus kinerja) → gaji langsung
   terhitung ulang otomatis.
9. Halaman detail menampilkan **peringatan absensi belum tercatat** — HRD lengkapi kalau ada.
10. Buka **Progres Gaji** untuk melihat perolehan s.d. tanggal tertentu (opsional).

**D. Mengunci & menerbitkan**

11. **Finalisasi** → nomor slip terbit (`SLIP-202612-0213`), isi dikunci (`final`).
12. **Cetak/unduh PDF slip** dan bagikan ke karyawan.
13. Setelah transfer, klik **Tandai Dibayar** → status `paid`.

**E. Laporan**

14. Buka **Laporan** bulan itu → rekap total, per departemen (dengan grafik), per karyawan.
15. **Ekspor Excel/CSV** untuk arsip.
16. Semua langkah di atas tercatat di **Audit Log**.

---

## 21. Daftar Rumus Lengkap

```
Terlambat (menit)          = maks(0, jam_masuk − (jam_masuk_kerja + toleransi))
Lembur (menit)             = maks(0, jam_pulang − jam_pulang_kerja)

Prorata gaji pokok         = gaji_pokok × hari_kerja_sejak_join ÷ pembagi
                             (dibayar penuh bila join sebelum periode, atau
                              hari_kerja_sejak_join ≥ pembagi)

Nilai komponen             = nominal   atau   persen ÷ 100 × gaji_pokok
Upah sejam lembur          = gaji_pokok ÷ pembagi_lembur (173)
Lembur per hari            = (menit_pertama ÷ 60) × upah_sejam × 1,5
                           + (menit_sisa    ÷ 60) × upah_sejam × 2

Bruto (gross)              = gaji_pokok + tunjangan + bonus + lembur
Potongan alpha             = (gaji_pokok ÷ pembagi_alpha) × hari_alpha
Denda terlambat            = hari_terlambat × denda_per_hari

PPh 21 sebulan             = [ tarif_progresif(PKP) ÷ 12 ]
  bruto_setahun            = bruto_sebulan × 12
  biaya_jabatan            = min(bruto_setahun × 5%, Rp 6.000.000)
  neto                     = bruto_setahun − biaya_jabatan − iuran_karyawan_setahun
  PKP                      = maks(0, neto − PTKP)  → bulatkan ke bawah ribuan

Total potongan             = potongan_tetap + alpha + terlambat + PPh 21
Gaji bersih (net)          = bruto − total potongan
```

---

## 22. Batasan dan Asumsi Sistem

Ditulis secara jujur, supaya bisa dijadikan bahan bab "Batasan Penelitian" pada skripsi.

1. **PPh 21 memakai metode netto disetahunkan sederhana** — bukan metode TER (Tarif Efektif
   Rata-rata) bulanan yang berlaku untuk pegawai tetap, dan belum memperhitungkan
   penghasilan lain (bonus tahunan tersendiri, pesangon, dll.).
2. **Satu periode penggajian = satu bulan penuh.** Tidak ada penggajian mingguan/harian.
   Penggajian tengah bulan hanya sebagai **laporan progres**, bukan periode resmi.
3. **Satu karyawan hanya punya satu jabatan dan satu departemen** (relasi 1-ke-1).
4. **Gaji pokok mengikuti jabatan** — tidak bisa berbeda untuk dua karyawan dengan jabatan
   sama (perbedaan bisa lewat komponen tunjangan).
5. **Lembur dihitung dari menit lembur yang tersimpan di absensi** — bukan dari pengajuan
   lembur terpisah, dan belum ada persetujuan atasan khusus untuk lembur.
6. **Keterlambatan dihitung per hari, bukan per menit** untuk dendanya.
7. **Hari kerja = Senin–Jumat.** Belum mendukung jadwal kerja shift atau jadwal berbeda
   per karyawan.
8. **Potongan BPJS** berstatus sebagai komponen gaji biasa (bisa diatur persentase/nominal)
   — bukan ada tabel tarif BPJS tersendiri yang dihitung otomatis.
9. **Snapshot penggajian** berarti perubahan master (gaji pokok jabatan, komponen, pengaturan)
   hanya memengaruhi **draft/periode berikutnya** — periode `final`/`paid` tidak berubah.
10. **Tidak ada proses payroll otomatis terjadwal** (cron) — semua dipicu oleh pengguna.
11. **Tidak ada multi-perusahaan (multi-tenant)** — satu instalasi untuk satu perusahaan.
12. **Autentikasi memakai JWT + cookie httpOnly** — belum ada refresh token atau 2FA.
13. **Batas percobaan login disimpan di memori** — kalau server restart, hitungannya hilang;
    dan kalau aplikasi dijalankan di lebih dari satu instance, tiap instance punya hitungan
    sendiri.
14. **Tanpa soft delete** — hapus berarti benar-benar hapus (kecuali dibatasi oleh FK).
15. **Backup database** belum otomatis — perlu dilakukan sendiri (mis. `mysqldump`).

---

## Lampiran: Di Mana Mencari Apa

| Topik | File |
|---|---|
| Rumus gaji & prorata & auto-alpha | `server/services/payrollService.ts` |
| Lembur, komponen, potongan alpha & terlambat | `server/services/attendanceRules.ts` |
| PPh 21 dan tarif progresif | `server/services/pph21.ts` |
| Pengaturan & nilai bawaannya & PTKP | `server/services/settings.ts` |
| Hari libur & hari kerja efektif | `server/services/holidays.ts` |
| Progres gaji (perolehan s.d. tanggal) | `server/services/payrollProgress.ts` |
| Slip gaji → PDF | `server/services/payslipPdf.ts` |
| Audit log | `server/services/audit.ts` |
| Login, sesi, role | `server/auth.ts`, `server/routes/auth.ts` |
| Daftar semua alamat API & middleware | `server/app.ts` |
| Struktur database | `server/sql/schema.sql` |
| Data contoh (seed) | `server/seed.ts` |
| Semua halaman tampilan | `client/src/pages/` |
| Pemanggilan API dari tampilan | `client/src/lib/api.ts` |
| Daftar fitur ringkas | `README.md` |
| Cara deploy | `docs/DEPLOY-RAILWAY.md` |
