# Panduan Deploy Publik — Railway (Gratis)

Panduan ini membuat **SipGaji** bisa diakses publik lewat URL bawaan Railway
(`https://<nama-service>.up.railway.app`), tanpa domain sendiri dan tanpa bayar.

> **Ringkasan alur**: push kode ke GitHub → buat project di Railway → tambah MySQL →
> tambah service app (pakai `Dockerfile`) → isi Variables → deploy → URL publik siap dibagikan.

---

## 0. Persiapan di komputer lokal

1. **Ganti `.env` lokal tidak boleh ke-commit** — sudah dicek, `.env` masuk `.gitignore` dan
   hanya `.env.example` yang ter-track. Jangan pernah meng-commit `.env`.
   Verifikasi kapan saja:

   ```powershell
   git ls-files | Select-String -Pattern "(^|/)\.env"
   # keluaran harus hanya: .env.example
   ```

2. **Pastikan build lolos** sebelum push (menghindari deploy gagal di Railway):

   ```powershell
   npm run build
   ```

3. **Commit & push** semua perubahan ke GitHub:

   ```powershell
   git add -A
   git commit -m "chore: siapkan deploy publik (Dockerfile, env DB dinamis, rate limit login)"
   git push origin main
   ```

---

## 1. Buat project di Railway

1. Buka <https://railway.app> → daftar dengan GitHub → **New Project**.
2. Pilih **Deploy from GitHub repo** → pilih `hibasaputra25/payroll`.
   Railway akan mencoba build otomatis; biarkan saja, nanti kita tambahkan MySQL dulu.
3. Di project yang sama, klik **New** → **Database** → **Add MySQL**.
   Railway membuat service bernama mis. `mysql` dan mengisi otomatis variabel
   `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`
   (aplikasi sudah mendukung nama variabel ini — lihat `server/config.ts`).
4. Pastikan **volume** MySQL terpasang (Railway biasanya otomatis membuat volume pada addon
   MySQL; kalau belum ada, buka tab **Volumes** dan tambahkan mount `/data`).
   Tanpa volume, data hilang setiap redeploy/restart.

---

## 2. Hubungkan app ke MySQL

Buka service app (bukan MySQL) → tab **Variables** → **Raw Editor**, tempel:

```env
NODE_ENV=production
JWT_SECRET=<hasil random 48 byte hex>
JWT_EXPIRES_IN=8h
COOKIE_NAME=sipgaji_token
COOKIE_SECURE=true
```

**Generate `JWT_SECRET`** (jalankan di lokal):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Itu saja — **tidak perlu mengisi `DB_HOST` dkk.**. Addon MySQL di Railway otomatis
menyuntikkan `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE` ke
service app yang berada di project sama, dan `server/config.ts` sudah mendeteksinya.

> ⚠️ **Kalau log menunjukkan `ECONNREFUSED 127.0.0.1:3306`** — ada dua kemungkinan:
>
> **a) Variabel MySQL belum ada sama sekali.** Railway **tidak** mewariskan variabel addon
> ke service lain. Di tab **Variables** service app: **New Variable → Add Reference →
> pilih service MySQL → `MYSQLHOST`**. Ulangi untuk `MYSQLPORT`, `MYSQLUSER`,
> `MYSQLPASSWORD`, `MYSQLDATABASE` (total 5 referensi).
>
> **b) Kamu pernah meng-copy `.env` lokal ke Variables** — sehingga `DB_HOST=127.0.0.1`,
> `DB_PORT=3306`, `DB_USER=root`, `DB_NAME=payroll` ikut masuk. **Hapus keempat variabel
> `DB_*` itu.** Di production `DB_*` sekarang diabaikan (kode memakai `MYSQL*`), tapi lebih
> bersih kalau dihapus. Log akan menampilkan:
> `[env] diabaikan di production (memakai MYSQL*/DATABASE_URL): DB_HOST, ...`
>
> Tanda berhasil: log memuat
> `[env] target koneksi: root@<host-railway>:<port>/<db-railway>` — host-nya bukan `127.0.0.1`.

> Penting: saat `NODE_ENV=production`, file `.env` **tidak dimuat sama sekali**, sehingga
> variabel dari platform selalu yang dipakai. Jadi tidak ada risiko nilai dev lokal
> (`127.0.0.1` / `root`) terbawa ke cloud.
>
> Kalau ingin memakai database eksternal (bukan addon Railway), isi `DB_HOST`/`DB_PORT`/
> `DB_USER`/`DB_PASSWORD`/`DB_NAME` secara manual; nilai `DB_*` diprioritaskan di atas `MYSQL*`.
> Bisa juga mengisi satu variabel `DATABASE_URL=mysql://user:pass@host:port/db`.

**Jangan** set `PORT` manual — Railway mengisi `PORT` sendiri dan `server/config.ts`
sudah membacanya.

---

## 3. Deploy & dapatkan URL publik

1. Tab **Settings** → **Networking** → **Generate Domain**.
   Railway memberi URL `https://<nama-service>.up.railway.app` (HTTPS otomatis).
2. Buka URL tersebut. Saat pertama kali jalan, server akan:
   - membuat database bila belum ada (`ensureDatabaseExists`),
   - menjalankan migration (`migrate`),
   - **mengisi data contoh** bila tabel `users` kosong (`seedIfEmpty`).
3. Cek kesehatan: `https://<url>/api/health` → harus mengembalikan `{"status":"ok",...}`.

> **Run pertama butuh ~1–2 menit** (install dependensi + build + seed).
> Railway menandai service "Healthy" setelah healthcheck `/api/health` lulus.

---

## 4. ⚠️ Wajib segera setelah URL aktif

Data seed memakai password default — **siapa pun yang tahu URL bisa login**. Lakukan ini
sebelum membagikan link:

1. Login sebagai `admin@sipgaji.id` / `admin123` → menu **User Management** →
   ubah password **admin**, **hrd**, dan **karyawan** (atau nonaktifkan akun yang tidak
   dipakai).
2. Menu **Pengaturan** → isi data perusahaan/penandatangan yang benar.
3. Kalau hanya butuh 1 akun demo, nonaktifkan akun lain.

Password default yang perlu diganti: `admin@sipgaji.id` / `admin123`,
`hrd@sipgaji.id` / `hrd123`, `karyawan@sipgaji.id` / `karyawan123`.

---

## 5. Keterbatasan paket gratis (yang perlu kamu tahu)

| Hal | Kondisi |
|---|---|
| **Tidur saat idle** | Service yang tidak diakses ~5–10 menit akan sleep. Permintaan pertama setelahnya butuh ~10–30 detik untuk bangun. **Buka URL 1–2 menit sebelum presentasi** agar sudah "panas". |
| **Kredit $5/bulan** | Kalau habis, service berhenti sementara (data tetap aman) sampai bulan berikutnya. Untuk pemakaian demo normal + jam tidur, biasanya cukup. |
| **RAM 0.5 GB / service** | Cukup untuk aplikasi ini; jangan tambah service lain di project yang sama. |
| **Volume 0.5 GB MySQL** | Cukup untuk data skripsi. Jangan meng-import data raksasa. |
| **Tanpa custom domain** | Di paket gratis, URL tetap `*.up.railway.app`. Untuk domain sendiri perlu paket Hobby ($5/bulan). |
| **Tidak ada backup otomatis** | Simpan dump manual bila datamu penting (lihat bawah). |

---

## 6. Backup & restore database (manual, gratis)

Bila `mysql`/`mysqldump` tersedia di lokal, dapatkan kredensial dari tab **Variables**
service MySQL, lalu:

```powershell
mysqldump -h <MYSQLHOST> -P <MYSQLPORT> -u <MYSQLUSER> -p<pw> --single-transaction <MYSQLDATABASE> > backup.sql
```

Restore:

```powershell
mysql -h <MYSQLHOST> -P <MYSQLPORT> -u <MYSQLUSER> -p<pw> <MYSQLDATABASE> < backup.sql
```

Kalau `mysqldump` tidak ada di mesin lokal, cara paling praktis: jalankan dump dari
dalam service MySQL di Railway (tab shell/exec) ke file lalu unduh.

---

## 7. Update kode setelah URL publik

Tiap `git push` ke branch yang terhubung (biasanya `main`) memicu deploy ulang otomatis.
Data di MySQL tetap (karena ada volume). Migrasi yang aman (idempoten) dijalankan ulang
saat startup dan tidak menghapus data.

---

## 8. Troubleshooting cepat

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| Log: `Database tidak dapat dihubungi` / `ECONNREFUSED 127.0.0.1:3306` | Variabel MySQL belum sampai ke service app (Railway tidak mewariskannya otomatis) | Tab Variables service app → **New Variable → Add Reference** → pilih service MySQL → tambahkan `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`. Cek log: harus ada `[env] variabel database terdeteksi: ...` |
| Log: `ER_ACCESS_DENIED_ERROR` / `1045` | `MYSQLUSER`/`MYSQLPASSWORD` salah referensi | Ulangi Add Reference untuk kedua variabel itu |
| Log: `[env] PERINGATAN: tidak ada variabel database sama sekali` | Tidak ada satu pun variabel DB | Sama seperti baris pertama — tambahkan 5 referensi di atas |
| Build gagal di Railway | `npm run build` gagal di lokal | Jalankan `npm run build` lokal, perbaiki error, push ulang |
| Container langsung mati: `tsx: not found` | `tsx` tidak terpasang saat `npm ci --omit=dev` | Sudah diperbaiki: `tsx` dipindah ke `dependencies` di `package.json`; pastikan `package-lock.json` ikut ter-commit |
| Halaman putih / 404 aset | `dist/` tidak ikut ter-build | Pastikan `npm run build` jalan di Dockerfile (sudah ada) |
| Login berhasil tapi langsung logout | `COOKIE_SECURE=true` diakses via HTTP | Pastikan akses lewat URL HTTPS Railway, bukan IP/HTTP |
| `Terlalu banyak percobaan login` | Rate limit (default 10×/15 menit per IP+email) | Tunggu 15 menit, atau naikkan `LOGIN_RATE_LIMIT_MAX` di Variables |
| Service sering sleep | Paket gratis | Normal; buka URL lebih dulu sebelum demo |

---

## 9. Alternatif kalau butuh selalu-on / domain sendiri

- **VPS** (Rp 70–150rb/bln, 1 GB RAM): jalankan `Dockerfile` + `docker compose` bersama
  MySQL, lalu reverse proxy Caddy untuk HTTPS otomatis. Beri tahu saya kalau mau
  disiapkan sekalian file `docker-compose.yml` + `Caddyfile`.
- **Railway Hobby** ($5/bln): menghilangkan limit kredit dan membuka custom domain.
