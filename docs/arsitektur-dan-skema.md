# Arsitektur Sistem & Skema Database (SipGaji)

Dokumen ini menjelaskan rancangan sistem dan struktur database untuk keperluan bab perancangan skripsi.

## 1. Arsitektur Aplikasi

```
┌────────────────────────┐        HTTPS/HTTP (JSON, cookie sesi)        ┌──────────────────────────┐
│  Browser (Client SPA)  │ ───────────────────────────────────────────► │  Express API (Node.js)   │
│  React + TypeScript    │ ◄─────────────────────────────────────────── │  Validasi Zod, RBAC,     │
│  Vite + Tailwind CSS   │                                              │  JWT, service payroll    │
└────────────────────────┘                                              └────────────┬─────────────┘
                                                                                     │ mysql2 pool
                                                                                     ▼
                                                                      ┌──────────────────────────┐
                                                                      │  MySQL / MariaDB (XAMPP) │
                                                                      │  Database: payroll       │
                                                                      │  16 tabel InnoDB         │
                                                                      └──────────────────────────┘
```

- **Pola**: SPA (Single Page Application) dengan REST API. Frontend memanggil `/api/*` (Vite proxy → `localhost:3001`).
- **Autentikasi**: `POST /api/auth/login` mengeluarkan JWT (payload `sub`, `role`) yang disimpan di cookie `httpOnly`.
  Setiap request diverifikasi ulang: `requireAuth` memuat user dari DB (cek `is_active`, role terbaru), lalu `requireRole(...)` membatasi endpoint per role.
- **Broadcast audit**: setiap aksi tulis memanggil `auditLog()` → tabel `audit_logs`.
- **Lapisan service**: logika bisnis (perhitungan gaji, aturan absensi, PPh 21, PDF, pengaturan) dipisahkan dari route agar dapat diuji langsung (unit test).

## 2. Matriks Hak Akses (RBAC)

| Endpoint / Modul | Admin | HRD | Karyawan |
|---|:---:|:---:|:---:|
| Auth: login/logout/me, ubah password | ✅ | ✅ | ✅ |
| Dashboard | ✅ (admin view) | ✅ (admin view) | ✅ (self view) |
| Data Karyawan, Jabatan, Absensi, Komponen Gaji, Penggajian, Laporan | ✅ | ✅ | ❌ 403 |
| Slip Gaji | ✅ semua | ✅ semua | ✅ hanya miliknya |
| Cuti & Izin: ajukan / batalkan (milik sendiri) | ✅ | ✅ | ✅ |
| Cuti & Izin: setujui / tolak | ✅ | ✅ | ❌ 403 |
| Pengguna (User Management), Audit Log | ✅ | ❌ 403 | ❌ 403 |
| Pengaturan: lihat | ✅ | ✅ | ❌ 403 |
| Pengaturan: ubah | ✅ | ❌ 403 | ❌ 403 |

## 3. Status & Alur Utama

### 3.1 Alur Penggajian

```
[Buat periode] ──► DRAFT ──(hitung ulang/bonus)──► DRAFT ──finalize──► FINAL ──pay──► PAID
                     │                                                      │              │
                boleh dihapus                                          slip terbit    slip terbit
                & diubah bebas                                        (terkunci)     (terkunci)
```

- Draft: item dihitung dari karyawan aktif (`join_date <= akhir periode`), absensi bulan itu, komponen aktif yang terpasang, bonus periode.
- Finalize: hitung `slip_number = SLIP-YYYYMM-####` per item, kunci data.
- Bayar: catat `paid_by`, `paid_at`.

### 3.2 Alur Cuti/Izin

```
Karyawan ajukan (pending) ──► HRD/Admin tinjau
                                   ├─ approve → buat record attendance (cuti/izin/sakit) untuk tiap hari kerja
                                   │            + kurangi kuota cuti (khusus cuti)
                                   └─ reject  → status rejected (tanpa absensi)
Karyawan boleh batalkan selama status masih pending (→ cancelled)
```

Validasi: tanggal selesai ≥ mulai, memiliki hari kerja, tidak beririsan dengan pengajuan lain (pending/approved), sisa kuota cukup, tidak bentrok dengan absensi yang sudah ada saat approval.

### 3.3 Alur Absensi

```
Input: status = hadir, jam masuk, jam keluar
   terlambat  = max(0, checkIn − (workStart + toleransi))
   lembur     = max(0, checkOut − workEnd)
   status otomatis: 'terlambat' bila terlambat > 0, selain itu 'hadir'
Status lain: izin, sakit, cuti, alpha (tanpa jam)
```

### 3.4 Rumus Gaji per Karyawan

```
Gaji Pokok              = posisi.base_salary (snapshot)
Tunjangan Tetap         = Σ tunjangan terpasang (nominal | % × gaji pokok)
Bonus                   = Σ payroll_bonuses periode (input manual saat draft)
Lembur                  = Σ hari: (min(m,60)/60 × GP/173 × 1,5) + (max(0,m−60)/60 × GP/173 × 2)
Pendapatan Bruto        = Gaji Pokok + Tunjangan + Bonus + Lembur
Potongan Tetap          = Σ potongan terpasang (nominal | % × gaji pokok)
Potongan Alpha          = (Gaji Pokok / 22) × hari alpha
Denda Terlambat         = Rp 10.000 × hari terlambat
PPh 21                  = f(bruto setahun, iuran karyawan, PTKP, biaya jabatan, tarif progresif) / 12
Total Potongan          = Potongan Tetap + Alpha + Terlambat + PPh 21
Gaji Bersih             = Pendapatan Bruto − Total Potongan
```

Semua parameter (`173, 1.5, 2, 60, 22, 10000`, jam kerja, toleransi, kuota cuti, biaya jabatan, tarif PPh, PTKP) dibaca dari tabel `settings` (dapat diubah dari halaman Pengaturan, tercatat di `settings_history`).
PTKP tetap di kode (`PTKP_OPTIONS`) mengikuti UU HPP.

## 4. Skema Database (16 tabel)

### 4.1 Daftar Tabel

| # | Tabel | Fungsi |
|---|---|---|
| 1 | `departments` | Master departemen |
| 2 | `positions` | Master jabatan + gaji pokok |
| 3 | `employees` | Data karyawan (NIK, identitas, dept, jabatan, status, PTKP) |
| 4 | `users` | Akun & role; opsional tertaut ke satu karyawan |
| 5 | `components` | Master komponen tunjangan/potongan |
| 6 | `employee_components` | Relasi many-to-many karyawan ↔ komponen |
| 7 | `attendance` | Absensi harian (status, jam, terlambat, lembur) |
| 8 | `leave_requests` | Pengajuan cuti/izin/sakit + review |
| 9 | `leave_balances` | Kuota cuti per karyawan per tahun |
| 10 | `holidays` | Hari libur nasional / cuti bersama (dikeluarkan dari hari kerja efektif) |
| 11 | `payrolls` | Periode penggajian (bulan, tahun, status) |
| 12 | `payroll_items` | Hasil perhitungan per karyawan per periode (snapshot) |
| 13 | `payroll_item_details` | Rincian baris pendapatan/potongan per item (untuk slip) |
| 14 | `payroll_bonuses` | Bonus manual per karyawan per periode |
| 15 | `settings` | Pengaturan key-value |
| 16 | `settings_history` | Riwayat perubahan pengaturan |
| 17 | `audit_logs` | Log aktivitas pengguna |

### 4.2 ERD (Mermaid)

```mermaid
erDiagram
    departments ||--o{ employees : "memiliki"
    positions ||--o{ employees : "diisi"
    employees ||--o| users : "akun (opsional)"
    employees ||--o{ employee_components : ""
    components ||--o{ employee_components : ""
    employees ||--o{ attendance : ""
    employees ||--o{ leave_requests : ""
    employees ||--o{ leave_balances : ""
    employees ||--o{ payroll_items : ""
    payrolls ||--o{ payroll_items : ""
    payrolls ||--o{ payroll_bonuses : ""
    employees ||--o{ payroll_bonuses : ""
    payroll_items ||--o{ payroll_item_details : ""
    users ||--o{ audit_logs : ""
    users ||--o{ settings : "mengubah"
    users ||--o{ settings_history : "mengubah"

    departments { int id PK; varchar code UK; varchar name UK }
    positions { int id PK; varchar name UK; decimal base_salary; tinyint is_active }
    employees { int id PK; varchar employee_code UK; varchar full_name; varchar email UK; enum gender; date birth_date; int department_id FK; int position_id FK; date join_date; enum status; varchar ptkp_status }
    users { int id PK; varchar name; varchar email UK; varchar password_hash; enum role; tinyint is_active; int employee_id FK,UK; datetime last_login_at }
    components { int id PK; varchar name UK; enum type; enum calc_method; decimal amount; tinyint is_active }
    employee_components { int employee_id PK,FK; int component_id PK,FK }
    attendance { int id PK; int employee_id FK; date date; enum status; time check_in; time check_out; int late_minutes; int overtime_minutes; varchar notes; unique(employee_id,date) }
    leave_requests { int id PK; int employee_id FK; enum leave_type; date start_date; date end_date; int days; text reason; enum status; int reviewed_by FK; datetime reviewed_at }
    leave_balances { int id PK; int employee_id FK; smallint year; int quota; int used; unique(employee_id,year) }
    payrolls { int id PK; tinyint period_month; smallint period_year; enum status; varchar notes; int created_by FK; int finalized_by FK; int paid_by FK; unique(period_month,period_year) }
    payroll_items { int id PK; int payroll_id FK; int employee_id FK; varchar employee_code; varchar employee_name; varchar position_name; varchar department_name; decimal base_salary; int present_days; int late_days; int absent_days; int paid_leave_days; int overtime_minutes; decimal fixed_allowance_total; decimal bonus_total; decimal overtime_pay; decimal gross_salary; decimal alpha_deduction; decimal late_deduction; decimal fixed_deduction_total; decimal pph21_deduction; decimal total_deductions; decimal net_salary; varchar slip_number UK; unique(payroll_id,employee_id) }
    payroll_item_details { int id PK; int payroll_item_id FK; varchar category; varchar label; decimal amount; int sort_order }
    payroll_bonuses { int id PK; int payroll_id FK; int employee_id FK; varchar description; decimal amount }
    settings { varchar setting_key PK; text setting_value; int updated_by FK }
    settings_history { int id PK; varchar setting_key; text old_value; text new_value; int changed_by FK; datetime changed_at }
    audit_logs { bigint id PK; int user_id FK; varchar user_name; varchar user_role; varchar action; varchar entity; varchar entity_id; varchar description; varchar ip_address; datetime created_at }
```

Skema lengkap: `server/sql/schema.sql` (dan draft awal: `docs/schema-draft.sql`).

### 4.3 Nilai Enum Penting

| Kolom | Nilai |
|---|---|
| `users.role` | `admin`, `hrd`, `karyawan` |
| `employees.status` | `aktif`, `nonaktif` |
| `attendance.status` | `hadir`, `terlambat`, `izin`, `sakit`, `cuti`, `alpha` |
| `leave_requests.leave_type` | `cuti`, `izin`, `sakit` |
| `leave_requests.status` | `pending`, `approved`, `rejected`, `cancelled` |
| `payrolls.status` | `draft`, `final`, `paid` |
| `components.type` | `tunjangan`, `potongan` |
| `components.calc_method` | `nominal`, `persentase` |
| `payroll_item_details.category` | `gaji_pokok`, `tunjangan`, `bonus`, `lembur`, `potongan`, `alpha`, `terlambat`, `pph21` |

### 4.4 Kunci Pengaturan (`settings`)

| setting_key | Default | Keterangan |
|---|---|---|
| `work_start_time` / `work_end_time` | 08:00 / 17:00 | Jam kerja |
| `late_tolerance_minutes` | 0 | Toleransi telat (menit) |
| `working_days_per_month` | 22 | Hari kerja/bulan |
| `overtime_divisor` | 173 | Pembagi upah sejam |
| `overtime_multiplier1` / `overtime_multiplier2` | 1.5 / 2 | Pengali lembur jam pertama / berikutnya |
| `overtime_first_hour_minutes` | 60 | Batas jam pertama (menit) |
| `late_deduction_per_day` | 10000 | Denda telat/hari |
| `alpha_deduction_per_day` | 22 | Pembagi potongan alpha |
| `annual_leave_quota` | 12 | Kuota cuti/tahun |
| `pph_biaya_jabatan_percent` | 5 | Biaya jabatan (%) |
| `pph_biaya_jabatan_max_annual` | 6000000 | Maks biaya jabatan/tahun |
| `pph_tariff_brackets` | [60jt, 250jt, 500jt, 5M, 0] | Batas lapisan PKP tahunan (0 = tak terhingga) |
| `pph_rates` | [0.05, 0.15, 0.25, 0.30, 0.35] | Tarif per lapisan |
| `company_*`, `signer_*` | PT Nusantara Digital Mandiri | Header slip & penandatangan |

## 5. Struktur API (ringkas)

| Method & Path | Role | Fungsi |
|---|---|---|
| `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` · `POST /api/auth/change-password` | semua | Autentikasi |
| `GET /api/dashboard` | semua | Data dashboard sesuai role |
| `GET/POST/PUT/DELETE /api/departments` | admin, hrd | Departemen |
| `GET/POST/PUT/DELETE /api/positions` | admin, hrd | Jabatan |
| `GET/POST/PUT/DELETE /api/employees` · `GET /api/employees/:id` | admin, hrd | Karyawan |
| `GET /api/employees/template` · `GET /api/employees/export` · `POST /api/employees/import` | admin, hrd | Excel karyawan |
| `GET/POST/PUT/DELETE /api/components` · `GET /api/components/rules` | admin, hrd | Komponen gaji |
| `GET/POST/PUT/DELETE /api/attendance` | admin, hrd | Absensi (filter `month`, `year`, ...) |
| `GET/POST /api/leaves` · `POST /api/leaves/:id/cancel` · `POST /api/leaves/:id/review` | semua (review: admin/hrd) | Cuti & izin |
| `GET/POST /api/payrolls` · `GET/DELETE /api/payrolls/:id` · `POST /api/payrolls/:id/calculate|finalize|pay` · `POST/DELETE /api/payrolls/:id/bonuses[/:bonusId]` | admin, hrd | Penggajian |
| `GET /api/payslips` · `GET /api/payslips/:id` · `GET /api/payslips/:id/pdf` | semua (karyawan: miliknya) | Slip gaji |
| `GET /api/reports/payroll` · `GET /api/reports/payroll/export?format=xlsx|csv` | admin, hrd | Laporan |
| `GET/POST/PUT/DELETE /api/users` · `POST /api/users/:id/reset-password` | admin | Pengguna |
| `GET/PUT /api/settings` · `GET /api/settings/history` · `GET /api/settings/public` | GET: admin,hrd; PUT: admin | Pengaturan |
| `GET /api/audit-logs` | admin | Audit log |
