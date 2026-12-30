# Panduan Instalasi XAMPP & Pembuatan Database `payroll`

> Dokumen ini untuk Windows 10/11. XAMPP dipakai sebagai penyedia **MySQL/MariaDB** untuk sistem payroll.
> Apache/PHP dari XAMPP tidak dipakai, cukup bagian MySQL-nya saja.

---

## A. Instalasi XAMPP

### A1. Unduh installer resmi

1. Buka <https://www.apachefriends.org/download.html>
2. Pilih **XAMPP for Windows 8.2.37** (PHP 8.2, MariaDB 10.4) — klik **Download (64 bit)**.
   - Ukuran ±186 MB. Jika browser lambat, unduh ulang bila putus.
3. File tersimpan di `Downloads\xampp-windows-x64-8.2.37-0-VC16-installer.exe`.

### A2. Jalankan installer

1. Klik dua kali file installer → jika muncul dialog **User Account Control (UAC)**, klik **Yes**.
2. Jika muncul peringatan antivirus/SmartScreen → **More info → Run anyway**.
3. Klik **Next** pada layar awal.
4. **Select Components**: biarkan semua tercentang (tidak masalah), klik **Next**.
5. **Installation folder**: biarkan `C:\xampp`, klik **Next**.
6. **Uncheck Bitnami** (tidak perlu), klik **Next**.
7. Tunggu proses ekstrak selesai (1–3 menit), klik **Next**.
8. Layar akhir → **Finish** (biarkan **Start Control Panel** tercentang).

### A3. Menjalankan MySQL

1. **XAMPP Control Panel** terbuka otomatis (jika tidak: `C:\xampp\xampp-control.exe`).
2. Pada baris **MySQL**, klik tombol **Start**.
   - Status harus berubah menjadi hijau dan muncul port **3306**.
   - Jika gagal (port 3306 terpakai): lihat bagian **Troubleshooting** di bawah.
3. **Apache tidak perlu dijalankan** (boleh dibiarkan Stop).
4. (Opsional) Klik **Config** di samping MySQL → pastikan port 3306.

### A4. (Opsional) Jalankan MySQL otomatis saat Windows menyala

1. Di XAMPP Control Panel, klik **Config** (kanan atas) → **Service and Port Settings** → tab **MySQL** → catat nama service `mysql`.
2. Atau: klik kanan **xampp-control.exe** → **Run as administrator**, lalu klik tombol **Service** kotak kecil di kiri MySQL (bukan Start biasa) — akan terpasang sebagai Windows Service.

### Troubleshooting

| Gejala | Solusi |
|---|---|
| Port 3306 in use | Cari aplikasi lain yang memakai port 3306 (misal MySQL Server lain): buka PowerShell sebagai admin → `netstat -ano \| findstr :3306` → `taskkill /PID <pid> /F`, atau ubah port MySQL di `C:\xampp\mysql\bin\my.ini` (`port=3307`) dan di `.env` aplikasi (`DB_PORT=3307`). |
| Port 3306 terpakai oleh `mysqld.exe` lama | Stop service MySQL lain via `services.msc`. |
| MySQL tidak mau start | Lihat `C:\xampp\mysql\data\mysql_error.log` untuk pesan error. |
| XAMPP tidak mau membuka control panel | Jalankan sebagai Administrator. |

---

## B. Membuat Database `payroll`

Ada dua cara. **Cara 1 otomatis (disarankan)**: nanti cukup jalankan `npm run seed` di proyek — script akan membuat database `payroll`, seluruh tabel, dan data contoh.

### Cara 1 — Otomatis lewat aplikasi (nanti)

```powershell
cd C:\payroll
npm run seed
```

Script membaca `.env` (`DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=`, `DB_NAME=payroll`), membuat database + tabel, lalu mengisi data contoh.

### Cara 2 — Manual lewat phpMyAdmin

1. Pastikan MySQL di XAMPP **Start**.
2. Buka browser: <http://localhost/phpmyadmin> (pastikan Apache juga Start).
   - Atau buka <http://localhost:8080/phpmyadmin> jika port 80 bentrok.
3. Klik tab **SQL** di bagian atas.
4. Salin seluruh isi file `docs\schema-draft.sql` (di folder proyek ini), tempel, lalu klik **Go**.
   - Ini akan membuat database `payroll` beserta semua tabel.
5. Di panel kiri akan muncul database **payroll** berisi tabel:
   `departments`, `positions`, `employees`, `users`, `components`, `employee_components`,
   `attendance`, `leave_requests`, `leave_balances`, `payrolls`, `payroll_items`,
   `payroll_item_details`, `payroll_bonuses`, `settings`, `settings_history`, `audit_logs`.

### Cara 3 — Manual lewat Command Prompt (tanpa phpMyAdmin)

```powershell
C:\xampp\mysql\bin\mysql.exe -u root
```

Lalu di prompt `MariaDB [(none)]>`:

```sql
CREATE DATABASE payroll CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE payroll;
SOURCE C:/payroll/docs/schema-draft.sql;
SHOW TABLES;
EXIT;
```

> Catatan: jika MySQL belum ada password, user `root` bisa dipakai tanpa password (default XAMPP, aman untuk lokal).
> Jika ingin memberi password root: di phpMyAdmin → **User accounts** → **root@localhost** → **Change password**.

---

## C. Verifikasi

Di phpMyAdmin, jalankan query:

```sql
SELECT VERSION();
USE payroll;
SHOW TABLES;
```

Hasil yang diharapkan:
- Versi: `10.4.x-MariaDB` (atau `8.x.x-MySQL` bila pakai MySQL Server)
- 16 tabel tampil di daftar.

Setelah itu, beri tahu saya hasilnya → saya lanjut coding tahap 1 (setup proyek, koneksi MySQL, auth, dan seterusnya).
