# Skenario Pengujian (Black-Box Testing)

Dokumen ini memuat skenario uji fungsional yang dapat dipakai untuk bab pengujian skripsi.
Skenario otomatis setara berada di `tests/payroll-rules.test.ts` (unit), `tests/api.test.ts` (integrasi API),
`scripts/e2e.ts` & `scripts/e2e-flow.ts` (E2E browser).

Keterangan hasil: **S** = Sesuai, **TS** = Tidak Sesuai (hanya dipakai saat menemukan bug; semua skenario di bawah sudah S setelah perbaikan).

## 1. Autentikasi & Hak Akses

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-A01 | Login valid | Buka `/login`, isi email & password akun admin, klik Masuk | Diarahkan ke dashboard, tampil nama pengguna, sesi tersimpan di cookie | S |
| TC-A02 | Login password salah | Login dengan password salah | Pesan "Email atau password salah", tetap di halaman login | S |
| TC-A03 | Login akun nonaktif | Admin menonaktifkan akun → coba login | Pesan akun dinonaktifkan, login ditolak | S |
| TC-A04 | Akses tanpa login | Buka `/` tanpa login | Diarahkan ke `/login` | S |
| TC-A05 | Karyawan akses halaman admin | Login karyawan → buka `/employees` | Tampil "Akses ditolak" (dan API mengembalikan 403) | S |
| TC-A06 | HRD tidak bisa kelola pengguna | Login HRD → buka `/users` | Tampil "Akses ditolak"; menu Pengguna & Audit Log tidak tampil di sidebar | S |
| TC-A07 | Logout | Klik Keluar | Kembali ke halaman login, sesi berakhir | S |
| TC-A08 | Ubah password sendiri | Klik "Password" di sidebar → isi password lama/baru → simpan | Password tersimpan, login berikutnya memakai password baru | S |

## 2. Data Karyawan

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-K01 | Tambah karyawan valid | Klik Tambah Karyawan → lengkapi identitas, kepegawaian, komponen → Simpan | Karyawan tersimpan dengan kode `EMP-XXX` otomatis; tampil di daftar | S |
| TC-K02 | Email duplikat | Tambah karyawan dengan email yang sudah ada | Pesan "Email sudah digunakan oleh karyawan lain" (409) | S |
| TC-K03 | Validasi field wajib | Kosongkan nama/email/departemen/jabatan → Simpan | Pesan validasi tampil, data tidak tersimpan | S |
| TC-K04 | Ubah karyawan | Klik Pencil → ubah jabatan & komponen → Simpan | Perubahan tersimpan; jumlah komponen & gaji pokok di tabel berubah | S |
| TC-K05 | Hapus karyawan tanpa riwayat | Klik Trash → konfirmasi | Karyawan terhapus | S |
| TC-K06 | Hapus karyawan berriwayat | Hapus karyawan yang punya absensi/payroll | Ditolak dengan pesan agar menonaktifkan (409) | S |
| TC-K07 | Pencarian & filter | Ketik nama / pilih status / departemen | Daftar terfilter sesuai kriteria | S |
| TC-K08 | Detail karyawan | Klik nama karyawan | Tampil profil, komponen terpasang, rekap absensi bulan ini, riwayat penggajian | S |
| TC-K09 | Export Excel | Klik Export | File `data-karyawan-YYYY-MM-DD.xlsx` terunduh berisi seluruh karyawan | S |
| TC-K10 | Template import | Klik Import Excel → Unduh Template | File `template-import-karyawan.xlsx` terunduh dengan sheet Referensi | S |
| TC-K11 | Import Excel valid | Isi template 1 karyawan baru → pilih file → Import | Ringkasan 1 berhasil; karyawan muncul di daftar | S |
| TC-K12 | Import Excel tidak valid | Import file dengan email duplikat / jabatan salah | Baris ditandai gagal beserta alasannya; baris valid tetap masuk | S |

## 3. Data Jabatan

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-J01 | Tambah jabatan | Tambah Jabatan: nama, gaji pokok, deskripsi | Jabatan baru tampil di kartu & bisa dipilih saat tambah karyawan | S |
| TC-J02 | Gaji pokok negatif | Isi gaji pokok -1 | Ditolak (validasi ≥ 0) | S |
| TC-J03 | Hapus jabatan terpakai | Hapus jabatan yang dipakai karyawan | Ditolak "Jabatan masih digunakan oleh karyawan" (409) | S |
| TC-J04 | Ubah jabatan | Ubah nama/gaji | Perubahan tersimpan; gaji pokok baru dipakai hitung gaji draft berikutnya | S |

## 4. Absensi

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-AB01 | Catat kehadiran tepat waktu | Catat: status Hadir, jam masuk 07:50, keluar 17:10 | Status "Hadir", terlambat 0, lembur 10 menit | S |
| TC-AB02 | Terlambat otomatis | Catat: Hadir, masuk 08:30, keluar 17:00 | Status tersimpan "Terlambat", terlambat 30 menit | S |
| TC-AB03 | Lembur otomatis | Catat: Hadir, masuk 08:00, keluar 19:30 | Lembur 150 menit | S |
| TC-AB04 | Duplikat tanggal | Catat karyawan & tanggal yang sama dua kali | Ditolak "sudah tercatat" (409) | S |
| TC-AB05 | Jam keluar < jam masuk | Isi masuk 09:00, keluar 08:00 | Validasi error | S |
| TC-AB06 | Izin/sakit/cuti/alpha | Catat status non-hadir | Tersimpan tanpa jam; terlambat & lembur 0 | S |
| TC-AB07 | Ubah & hapus absensi | Pencil / Trash pada baris | Data berubah / terhapus; ringkasan periode menyesuaikan | S |
| TC-AB08 | Filter periode, status, tanggal, cari | Ganti bulan/tahun, filter, ketik kata kunci | Data & ringkasan menyesuaikan | S |

## 5. Komponen Gaji

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-C01 | Tambah tunjangan nominal | Nama, Tunjangan, Nominal Rp 600.000 | Tersimpan, tampil dengan "+Rp 600.000" | S |
| TC-C02 | Tambah potongan persentase | Potongan, Persentase 1% | Tersimpan, tampil "−1%" | S |
| TC-C03 | Persentase > 100% | Isi 150% | Ditolak (maks 100%) | S |
| TC-C04 | Nama duplikat | Simpan nama komponen yang sudah ada | Ditolak (409) | S |
| TC-C05 | Hapus komponen terpakai | Hapus komponen yang dipasang ke karyawan | Ditolak (409) dengan saran menonaktifkan | S |
| TC-C06 | Info aturan | Buka halaman | Kartu aturan lembur/denda/alpha menampilkan nilai dari Pengaturan | S |

## 6. Cuti & Izin Online

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-L01 | Karyawan ajukan cuti | Login karyawan → Ajukan → Cuti, 2 hari kerja, alasan | Pengajuan tersimpan berstatus Menunggu, hari kerja dihitung otomatis | S |
| TC-L02 | Rentang terbalik | Selesai < mulai | Ditolak | S |
| TC-L03 | Rentang akhir pekan | Sabtu–Minggu | Ditolak (tidak ada hari kerja) | S |
| TC-L04 | Bentrok pengajuan | Ajukan tanggal yang beririsan dengan pengajuan lain | Ditolak (409) | S |
| TC-L05 | Karyawan tidak boleh approve | Karyawan memanggil review | 403 / tidak ada tombol Setujui untuk karyawan | S |
| TC-L06 | HRD setujui | Klik Setujui → konfirmasi | Status Disetujui; absensi `cuti` dibuat otomatis untuk tiap hari kerja; kuota cuti berkurang | S |
| TC-L07 | HRD tolak | Klik Tolak, beri alasan | Status Ditolak; tidak menambah absensi; kuota tetap | S |
| TC-L08 | Batalkan pengajuan pending | Karyawan klik Batalkan | Status Dibatalkan; sudah dibatalkan tidak dapat direview (409) | S |
| TC-L09 | Kuota tidak cukup | Ajukan cuti melebihi sisa kuota | Ditolak dengan pesan sisa kuota | S |
| TC-L10 | Bentrok absensi saat approve | Approve padahal ada absensi pada tanggal tersebut | Ditolak (409) | S |

## 7. Penggajian

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-P01 | Buat periode | Buat Periode Baru (bulan/tahun belum ada) | Periode dibuat berstatus Draft, item semua karyawan aktif terhitung, diarahkan ke halaman detail | S |
| TC-P02 | Periode duplikat | Buat periode yang sama lagi | Ditolak (409) | S |
| TC-P03 | Rincian per karyawan | Klik baris karyawan | Modal rincian: rekap absensi, baris pendapatan/potongan, gaji bersih | S |
| TC-P04 | Tambah bonus | Rincian → Kelola Bonus → isi keterangan & nominal → Tambah | Bonus masuk, gross & gaji bersih naik sesuai nominal, terhitung ulang otomatis | S |
| TC-P05 | Hapus bonus | Klik ikon hapus pada bonus | Bonus hilang, angka kembali seperti semula | S |
| TC-P06 | Hitung ulang | Klik Hitung Ulang → konfirmasi | Seluruh item dihitung ulang; total terbarui | S |
| TC-P07 | Finalisasi | Klik Finalisasi → konfirmasi | Status Final, nomor slip `SLIP-YYYYMM-####` terbit, tombol hitung ulang/bonus/hapus hilang | S |
| TC-P08 | Terkunci setelah final | Panggil calculate/bonus/delete pada payroll final | Ditolak (409) | S |
| TC-P09 | Tandai dibayar | Final → Tandai Sudah Dibayar | Status Paid, `paid_at` terisi | S |
| TC-P10 | Hapus draft | Hapus draft → konfirmasi | Draft terhapus; draft final tidak bisa dihapus | S |
| TC-P11 | Perhitungan sesuai rumus | Bandingkan item dengan rumus manual | Gaji pokok, tunjangan, lembur (÷173; ×1,5; ×2), bonus, potongan, alpha (÷22), telat (10.000/hari), PPh 21, gaji bersih sesuai | S |
| TC-P12 | Snapshot | Finalkan periode → ubah gaji pokok karyawan → buka periode final | Angka periode final tidak berubah | S |
| TC-P13 | Perubahan aturan memengaruhi draft | Ubah pembagi lembur di Pengaturan → hitung ulang draft | Total lembur berubah sesuai aturan baru | S |

## 8. Slip Gaji

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-S01 | Daftar slip admin/HRD | Buka `/payslips` | Semua slip periode final/paid tampil; filter periode & pencarian bekerja | S |
| TC-S02 | Karyawan lihat slip sendiri | Login karyawan → Slip Gaji | Hanya slip miliknya yang tampil | S |
| TC-S03 | Karyawan akses slip orang lain | Panggil `/api/payslips/:id` milik karyawan lain | 403 | S |
| TC-S04 | Detail slip | Klik Lihat Slip | Halaman slip A4: header perusahaan, data karyawan, pendapatan, potongan, gaji bersih, tanda tangan | S |
| TC-S05 | Print | Klik Cetak Slip | Dialog print browser; sidebar/toolbar tidak tercetak (CSS print) | S |
| TC-S06 | Unduh PDF | Klik Unduh PDF | File `slip-gaji-EMP-002-2026-11.pdf` terunduh valid (`%PDF`) | S |
| TC-S07 | Slip draft tidak tersedia | Akses slip dari payroll draft | 404 "Slip gaji belum tersedia" | S |

## 9. Laporan

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-R01 | Laporan periode final | Buka Laporan (default periode terbaru final/paid) | Ringkasan total, grafik per departemen, rekap per karyawan tampil | S |
| TC-R02 | Laporan periode draft | Pilih periode draft | Tampil info "masih draft" + tautan ke penggajian | S |
| TC-R03 | Laporan periode kosong | Pilih periode tanpa payroll | Tampil info "belum ada penggajian" | S |
| TC-R04 | Export Excel | Klik Export Excel | File `.xlsx` berisi sheet Rekap Penggajian, Per Departemen, Info | S |
| TC-R05 | Export CSV | Klik Export CSV | File `.csv` (pemisah `;`, BOM UTF-8) | S |
| TC-R06 | Cetak laporan | Klik Cetak | Header cetak tampil, tombol/filter tidak tercetak | S |

## 10. Manajemen Pengguna

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-U01 | Tambah pengguna | Tambah: nama, email, role, password | Akun dibuat; bisa login | S |
| TC-U02 | Role karyawan tanpa tautan | Simpan role karyawan tanpa memilih karyawan | Ditolak (400) | S |
| TC-U03 | Email duplikat | Simpan email yang sudah ada | Ditolak (409) | S |
| TC-U04 | Satu karyawan satu akun | Tautkan karyawan yang sudah tertaut | Ditolak (409) | S |
| TC-U05 | Nonaktifkan diri sendiri | Ubah akun sendiri → nonaktif | Ditolak (403) | S |
| TC-U06 | Hapus diri sendiri | Hapus akun sendiri | Ditolak (403); tombol hapus nonaktif | S |
| TC-U07 | Admin terakhir | Ubah role/hapus admin aktif terakhir | Ditolak | S |
| TC-U08 | Reset password | Klik kunci → password baru | Password akun diganti, login dengan password baru berhasil | S |

## 11. Pengaturan

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-ST01 | Lihat pengaturan | Buka Pengaturan | 6 grup: Jam Kerja, Lembur, Potongan, Kuota Cuti, PPh 21, Perusahaan | S |
| TC-ST02 | Ubah nilai & simpan | Ubah Denda Keterlambatan → Simpan | Nilai tersimpan; **riwayat** mencatat nilai lama → baru & nama pengubah | S |
| TC-ST03 | Validasi jam kerja | Jam pulang ≤ jam masuk | Ditolak (400) | S |
| TC-ST04 | Validasi lapisan PPh | Jumlah batas ≠ jumlah tarif | Ditolak (400) | S |
| TC-ST05 | Batalkan perubahan | Ubah lalu klik Batalkan Perubahan | Nilai kembali ke nilai tersimpan | S |
| TC-ST06 | HRD hanya baca | Login HRD → Pengaturan | Semua field nonaktif; tombol Simpan tidak tampil | S |

## 12. Audit Log

| ID | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| TC-AL01 | Aksi tercatat | Login, tambah karyawan, ubah pengaturan, finalisasi payroll | Setiap aksi muncul di Audit Log dengan nama pengguna, aksi, waktu, deskripsi, IP | S |
| TC-AL02 | Login gagal tercatat | Login dengan password salah | Tercatat `login.failed` | S |
| TC-AL03 | Filter & pencarian | Cari kata kunci / pilih aksi / halaman berikutnya | Daftar terfilter sesuai kriteria | S |

## 13. Unit Test Perhitungan (`npm test`)

| ID | Skenario | Hasil yang diharapkan | Hasil |
|---|---|---|---|
| UT-01 | `deriveAttendance` tepat waktu | Terlambat 0, lembur 10 | S |
| UT-02 | `deriveAttendance` dengan toleransi | 08:10 → hadir (toleransi 10); 08:25 → terlambat 15 | S |
| UT-03 | `deriveAttendance` lembur | 19:30 → 150 menit | S |
| UT-04 | `calculateOvertimePay` | 60 mnt ×1,5 + 30 mnt ×2 dari GP/173 | S |
| UT-05 | `calculateComponent` | Nominal & persentase GP | S |
| UT-06 | `calculateAlphaDeduction`/`LateDeduction` | GP/22 × hari alpha; 10.000 × hari telat | S |
| UT-07 | PPh 21 di bawah PTKP | Pajak 0 | S |
| UT-08 | PPh 21 dasar | Bruto 7,75 jt sebulan → pajak setahun > 0, bulanan = /12 | S |
| UT-09 | PPh 21 multi-lapisan | Bruto 350 jt/tahun → PKP 290 jt → pajak 41,5 jt (3 lapisan) | S |
| UT-10 | `calculateEmployeePayroll` end-to-end | Rekap absensi, lembur, tunjangan, bonus, potongan, PPh 21, gaji bersih | S |
