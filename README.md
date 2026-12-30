# SipGaji — Sistem Informasi Penggajian

Aplikasi web penggajian (payroll) lengkap untuk penelitian skripsi: data karyawan, absensi,
cuti online, komponen gaji, perhitungan gaji otomatis (termasuk lembur & PPh 21), slip gaji
cetak/PDF, laporan bulanan Excel/CSV, manajemen pengguna, pengaturan aturan, dan audit log.

## Fitur

| Modul | Isi |
|---|---|
| **Authentication** | Login/logout (JWT httpOnly cookie), ubah password sendiri, 3 role: Admin, HRD, Karyawan |
| **Dashboard** | Ringkasan per role: statistik karyawan, kehadiran hari ini, status payroll bulan ini, tren gaji 6 bulan, komposisi departemen, pengajuan cuti |
| **Data Karyawan** | CRUD + detail, NIK otomatis, status aktif/nonaktif, pasang komponen gaji, status PTKP, import & export Excel |
| **Data Jabatan** | CRUD jabatan + gaji pokok (dasar perhitungan), proteksi hapus bila dipakai |
| **Absensi** | Catat kehadiran per karyawan/tanggal; jam masuk/keluar → status **terlambat** & **lembur** dihitung otomatis; filter periode/status/tanggal |
| **Cuti & Izin Online** | Karyawan mengajukan cuti/izin/sakit → HRD setujui/tolak → **absensi otomatis dibuat** & kuota cuti berkurang |
| **Komponen Gaji** | Master tunjangan & potongan (nominal / persentase gaji pokok), info aturan lembur/bonus/denda |
| **Penggajian** | Buat periode → hitung otomatis → tambah/hapus bonus → hitung ulang → **finalisasi** (slip terbit) → **tandai dibayar**; snapshot data per periode |
| **Slip Gaji** | Daftar slip per role (karyawan hanya miliknya), halaman cetak A4 + **PDF** (PDFKit), nomor slip otomatis |
| **Laporan** | Rekapitulasi bulanan (total, per departemen + grafik, per karyawan), **export Excel/CSV**, cetak |
| **User Management** | CRUD akun, role, tautan ke karyawan, aktif/nonaktif, reset password, proteksi akun sendiri & admin terakhir |
| **Pengaturan** | Semua parameter perhitungan bisa diubah dari UI + **riwayat perubahan** (siapa, kapan, nilai lama → baru): jam kerja, toleransi telat, divider & pengali lembur, denda telat, pembagi alpha, kuota cuti, biaya jabatan & tarif PPh 21, data perusahaan & penandatangan |
| **Audit Log** | Jejak aktivitas: login/logout, CRUD, perubahan pengaturan, status payroll, approval cuti, reset password — dengan filter & pencarian |

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 7, Tailwind CSS v4, React Router 7, Recharts, Lucide Icons, Sonner
- **Backend**: Node.js 24, Express 5, TypeScript, Zod, `mysql2`
- **Database**: MySQL 8 / MariaDB 10.4+ (dikembangkan dengan XAMPP → MariaDB 10.11)
- **Auth**: JWT (cookie httpOnly) + bcryptjs
- **Excel**: ExcelJS · **PDF**: PDFKit
- **Testing**: Node test runner (unit + integrasi), Playwright (E2E)

## Struktur Folder

```
server/                 Backend API
  app.ts                Rakit route + middleware (RBAC)
  index.ts              Entry point (migrate → seed-if-empty → listen)
  config.ts / db.ts     Konfigurasi & pool MySQL
  auth.ts               JWT, bcrypt, middleware requireAuth/requireRole
  migrate.ts            Buat DB + jalankan server/sql/schema.sql
  seed.ts               Data contoh lengkap (18 karyawan, 6 bulan absensi, 7 payroll, dll.)
  routes/               auth, master (departemen+jabatan), employees, employeesExcel,
                        components, attendance, leaves, payrolls, payslips, dashboard,
                        reports, users, settings (+audit)
  services/             payrollService (mesin hitung + workflow), attendanceRules,
                        pph21, settings, audit, payslipPdf
  sql/schema.sql        Skema 16 tabel InnoDB
  scripts/seed.ts       `npm run seed`
client/                 Frontend (Vite root)
  src/pages/            Login, Dashboard (admin & karyawan), Employees, EmployeeDetail,
                        Positions, Attendance, Components, Payrolls, PayrollDetail,
                        Payslips, PayslipDetail (print), Reports, Leaves, Users,
                        Settings, AuditLogs
  src/components/       ui.tsx (Button, Card, Modal, Badge, ...), AppLayout
  src/context/          AuthContext
  src/lib/              api.ts, types.ts, format.ts, ptkp.ts
docs/                   Panduan instalasi XAMPP + database, skema draft
tests/                  payroll-rules.test.ts (unit), api.test.ts (integrasi)
scripts/                e2e.ts, e2e-flow.ts (Playwright)
```

## Menjalankan (Development)

### Prasyarat

1. **Node.js 20+** (dikembangkan di Node 24)
2. **XAMPP** (MySQL/MariaDB) — jalankan **MySQL** dari XAMPP Control Panel
   (panduan lengkap: `docs/install-xampp-dan-database.md`)

### Langkah

```powershell
cd C:\payroll

# 1. Install dependensi
npm install

# 2. Atur koneksi database di .env (default: root tanpa password, DB "payroll")
#    DB_HOST=127.0.0.1  DB_PORT=3306  DB_USER=root  DB_PASSWORD=  DB_NAME=payroll

# 3. Isi database + data contoh (membuat database & 17 tabel otomatis bila belum ada)
npm run seed

# 4. Jalankan backend (port 3001) + frontend (port 5173) sekaligus
npm run dev
```

Buka **http://localhost:5173**

### Akun demo

| Role | Email | Password |
|---|---|---|
| Admin | `admin@sipgaji.id` | `admin123` |
| HRD | `hrd@sipgaji.id` | `hrd123` |
| Karyawan | `karyawan@sipgaji.id` | `karyawan123` |

Di halaman login tersedia tombol akun demo untuk langsung masuk.

### Build & jalankan produksi

```powershell
npm run build   # typecheck server + build client ke dist/
npm start       # server Express menyajikan API + dist (http://localhost:3001)
```

## Testing

```powershell
npm run typecheck       # TypeScript server + client
npm test                # unit (10) + integrasi API (33) — memakai database terpisah payroll_test
npm run test:e2e        # Playwright: jelajah semua halaman per role (server+client harus jalan)
npm run test:e2e:flow   # Playwright: alur buat payroll → bonus → finalisasi → bayar → laporan → ubah pengaturan
```

> Test integrasi memakai database `payroll_test` yang dibuat/dihapus otomatis (tidak menyentuh data `payroll`).
> `playwright install chromium` diperlukan sekali sebelum test E2E.

## Aturan Perhitungan Gaji (semua bisa diubah di menu **Pengaturan**)

| Komponen | Rumus | Default |
|---|---|---|
| Terlambat | `max(0, jam masuk − (jam masuk kerja + toleransi))` | 08:00, toleransi 0 |
| Lembur | `gaji pokok / 173`; jam pertama (≤60 mnt) ×1,5; berikutnya ×2 | divider 173 |
| Tunjangan/Potongan | nominal tetap **atau** persentase × gaji pokok | per komponen |
| Potongan Alpha | `gaji pokok / 22` per hari alpha | pembagi 22 |
| Denda Terlambat | Rp 10.000 per hari terlambat | 10.000 |
| PPh 21 | bruto setahun − biaya jabatan (5%, maks 6 jt) − iuran karyawan → − PTKP → tarif progresif (5/15/25/30/35%) ÷ 12 | UU HPP |
| PTKP | TK/0 … K/3 | 54 jt – 72 jt/tahun |
| Kuota cuti | 12 hari/tahun | 12 |

Status **Final/Paid** menyimpan *snapshot* (nama, jabatan, departemen, gaji pokok, rincian) sehingga slip lama tidak berubah saat master diubah. Perubahan aturan hanya memengaruhi perhitungan/draft berikutnya.

## Catatan Keamanan

- Password di-hash bcrypt; sesi JWT di cookie `httpOnly` + `sameSite=lax` (aktifkan `COOKIE_SECURE=true` bila HTTPS).
- Otorisasi per role di server (middleware `requireAuth`, `requireRole`) dan route guard di client.
- Karyawan hanya dapat mengakses slip & pengajuan cutinya sendiri (dicek di server).
- `.env` berisi `JWT_SECRET` — **ganti** untuk produksi dan jangan di-commit.
- Login dibatasi 10 percobaan / 15 menit per IP+email (`LOGIN_RATE_LIMIT_MAX`,
  `LOGIN_RATE_LIMIT_WINDOW_MS`) untuk mencegah brute-force saat diakses publik.

## Deploy Publik (Demo Online)

Aplikasi ini satu proses (Express menyajikan `dist/` + API) sehingga mudah di-deploy.
Panduan lengkap Deploy **gratis ke Railway** (tanpa domain sendiri, HTTPS otomatis):

➡️ **[docs/DEPLOY-RAILWAY.md](docs/DEPLOY-RAILWAY.md)**

Ringkasan: `Dockerfile` sudah disiapkan. Di cloud, aplikasi otomatis memakai variabel
`MYSQLHOST`/`MYSQLPORT`/`MYSQLUSER`/`MYSQLPASSWORD`/`MYSQLDATABASE` dari addon MySQL
dan `PORT` dari platform; file `.env` tidak dimuat saat `NODE_ENV=production`.

⚠️ Setelah URL aktif, **segera ganti password akun default** (`admin@sipgaji.id`/`admin123`,
`hrd@sipgaji.id`/`hrd123`, `karyawan@sipgaji.id`/`karyawan123`) sebelum link dibagikan.

## Dokumentasi Cara Kerja Sistem

Penjelasan lengkap (bahasa sederhana) tentang bagaimana semua fitur bekerja di balik layar —
rumus gaji, PPh 21, lembur, prorata, auto-alpha, cuti, status payroll, struktur database,
dan batasan sistem:

➡️ **[docs/CARA-KERJA-SISTEM.md](docs/CARA-KERJA-SISTEM.md)**

Cocok untuk lampiran skripsi / bahan sidang: setiap bagian menyebut file kode dan nama
fungsinya, plus contoh perhitungan yang sudah diverifikasi cocok dengan program.
