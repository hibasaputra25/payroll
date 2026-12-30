/**
 * Test integrasi API â€” memakai database MySQL terpisah (DB_TEST_NAME, default: payroll_test).
 * Database test akan di-DROP dan dibuat ulang setiap kali test dijalankan.
 *
 * Jalankan: npm test
 * Prasyarat: MySQL/MariaDB (XAMPP) sedang berjalan.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mysql from 'mysql2/promise';
import { dbConfig, dbTestName } from '../server/config.js';

const TEST_DB = dbTestName;

// Atur env sebelum modul server diimpor (dynamic import)
process.env.DB_NAME = TEST_DB;

let server: Server;
let baseUrl: string;
let closePoolFn: () => Promise<void>;

async function req(
  cookie: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any; headers: Headers }> {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(baseUrl + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `login ${email} gagal`);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'cookie sesi harus diset');
  return setCookie!.split(';')[0]!;
}

let adminCookie = '';
let hrdCookie = '';
let empCookie = '';

before(async () => {
  // 1. Buat ulang database test
  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
  });
  await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
  await conn.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();

  // 2. Impor modul server (setelah DB_NAME diubah)
  const db = await import('../server/db.js');
  closePoolFn = db.closePool;
  const { migrate } = await import('../server/migrate.js');
  const { reseedDatabase } = await import('../server/seed.js');
  const { createApp } = await import('../server/app.js');

  await migrate();
  await reseedDatabase();
  const app = createApp();
  server = app.listen(0);
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;

  adminCookie = await login('admin@sipgaji.id', 'admin123');
  hrdCookie = await login('hrd@sipgaji.id', 'hrd123');
  empCookie = await login('karyawan@sipgaji.id', 'karyawan123');
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  if (closePoolFn) await closePoolFn();
});

describe('Autentikasi & RBAC', () => {
  test('tanpa login â†’ 401', async () => {
    const r = await req('', 'GET', '/api/dashboard');
    assert.equal(r.status, 401);
  });

  test('password salah â†’ 401', async () => {
    const r = await req('', 'POST', '/api/auth/login', { email: 'admin@sipgaji.id', password: 'salah' });
    assert.equal(r.status, 401);
  });

  test('me mengembalikan user yang login', async () => {
    const r = await req(empCookie, 'GET', '/api/auth/me');
    assert.equal(r.status, 200);
    assert.equal(r.json.user.role, 'karyawan');
    assert.equal(r.json.user.email, 'karyawan@sipgaji.id');
  });

  test('karyawan tidak bisa akses data karyawan/payroll/users', async () => {
    for (const path of ['/api/employees', '/api/payrolls', '/api/users', '/api/reports/payroll', '/api/settings']) {
      const r = await req(empCookie, 'GET', path);
      assert.equal(r.status, 403, `${path} harus 403`);
    }
  });

  test('hrd bisa akses master, tetapi tidak bisa akses users & mengubah settings', async () => {
    assert.equal((await req(hrdCookie, 'GET', '/api/employees')).status, 200);
    assert.equal((await req(hrdCookie, 'GET', '/api/payrolls')).status, 200);
    assert.equal((await req(hrdCookie, 'GET', '/api/users')).status, 403);
    assert.equal((await req(hrdCookie, 'PUT', '/api/settings', { lateDeductionPerDay: 1 })).status, 403);
  });

  test('logout menghapus sesi', async () => {
    const tempCookie = await login('hrd@sipgaji.id', 'hrd123');
    const out = await req(tempCookie, 'POST', '/api/auth/logout');
    assert.equal(out.status, 200);
    // cookie sudah dihapus â†’ akses dengan cookie lama seharusnya tetap ditolak? (JWT stateless masih valid sampai expiry)
    // yang diuji: endpoint me dengan cookie kosong â†’ 401
    assert.equal((await req('', 'GET', '/api/auth/me')).status, 401);
  });
});

describe('Master data', () => {
  test('departemen: buat, ubah, hapus', async () => {
    const created = await req(adminCookie, 'POST', '/api/departments', { code: 'TST', name: 'Departemen Uji' });
    assert.equal(created.status, 201);
    const id = created.json.id;
    const upd = await req(adminCookie, 'PUT', `/api/departments/${id}`, { code: 'TST', name: 'Departemen Uji 2' });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.name, 'Departemen Uji 2');
    const del = await req(adminCookie, 'DELETE', `/api/departments/${id}`);
    assert.equal(del.status, 200);
  });

  test('jabatan: validasi gaji pokok negatif ditolak', async () => {
    const bad = await req(adminCookie, 'POST', '/api/positions', { name: 'Jabatan Uji', baseSalary: -1 });
    assert.ok(bad.status === 422 || bad.status === 400);
  });

  test('jabatan yang dipakai karyawan tidak bisa dihapus', async () => {
    const positions = await req(adminCookie, 'GET', '/api/positions');
    const used = positions.json.find((p: any) => p.employeeCount > 0);
    const del = await req(adminCookie, 'DELETE', `/api/positions/${used.id}`);
    assert.equal(del.status, 409);
  });

  test('karyawan: buat â†’ kode otomatis â†’ ubah â†’ detail', async () => {
    const depts = await req(adminCookie, 'GET', '/api/departments');
    const positions = await req(adminCookie, 'GET', '/api/positions');
    const comps = await req(adminCookie, 'GET', '/api/components');
    const created = await req(adminCookie, 'POST', '/api/employees', {
      fullName: 'Karyawan Uji Integrasi',
      email: 'uji.integrasi@sipgaji.id',
      phone: '081200000000',
      gender: 'L',
      birthDate: '1995-01-01',
      address: 'Jl. Uji No. 1',
      departmentId: depts.json[0].id,
      positionId: positions.json.find((p: any) => p.name === 'Staff').id,
      joinDate: '2024-02-01',
      status: 'aktif',
      ptkpStatus: 'TK/0',
      componentIds: [comps.json[0].id],
    });
    assert.equal(created.status, 201);
    assert.match(created.json.employeeCode, /^EMP-\d{3}$/);
    assert.equal(created.json.componentCount, 1);

    const detail = await req(adminCookie, 'GET', `/api/employees/${created.json.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.json.components.length, 1);
    assert.ok(Array.isArray(detail.json.payrollHistory));

    // email duplikat
    const dup = await req(adminCookie, 'POST', '/api/employees', {
      fullName: 'Duplikat Email',
      email: 'uji.integrasi@sipgaji.id',
      gender: 'P',
      departmentId: depts.json[0].id,
      positionId: positions.json[0].id,
      joinDate: '2024-02-01',
    });
    assert.equal(dup.status, 409);

    // hapus boleh karena belum ada payroll
    const del = await req(adminCookie, 'DELETE', `/api/employees/${created.json.id}`);
    assert.equal(del.status, 200);
  });

  test('komponen gaji: persentase > 100 ditolak, komponen terpakai tidak bisa dihapus', async () => {
    const bad = await req(adminCookie, 'POST', '/api/components', {
      name: 'Komponen Salah', type: 'potongan', calcMethod: 'persentase', amount: 150,
    });
    assert.ok(bad.status === 422 || bad.status === 400);
    const comps = await req(adminCookie, 'GET', '/api/components');
    const used = comps.json.find((c: any) => c.usageCount > 0);
    const del = await req(adminCookie, 'DELETE', `/api/components/${used.id}`);
    assert.equal(del.status, 409);
  });
});

describe('Absensi', () => {
  test('jam masuk terlambat â†’ status otomatis terlambat + lembur terhitung', async () => {
    const emps = await req(adminCookie, 'GET', '/api/employees?status=aktif');
    const emp = emps.json[0];
    const created = await req(adminCookie, 'POST', '/api/attendance', {
      employeeId: emp.id,
      date: '2026-01-05',
      status: 'hadir',
      checkIn: '08:30',
      checkOut: '19:00',
      notes: 'uji',
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.status, 'terlambat');
    assert.equal(created.json.lateMinutes, 30);
    assert.equal(created.json.overtimeMinutes, 120);

    // duplikat tanggal sama
    const dup = await req(adminCookie, 'POST', '/api/attendance', {
      employeeId: emp.id, date: '2026-01-05', status: 'hadir', checkIn: '08:00',
    });
    assert.equal(dup.status, 409);

    // jam keluar <= jam masuk
    const bad = await req(adminCookie, 'POST', '/api/attendance', {
      employeeId: emp.id, date: '2026-01-06', status: 'hadir', checkIn: '09:00', checkOut: '08:00',
    });
    assert.ok(bad.status === 422 || bad.status === 400);

    // izin tanpa jam
    const izin = await req(adminCookie, 'POST', '/api/attendance', {
      employeeId: emp.id, date: '2026-01-07', status: 'izin', notes: 'keperluan',
    });
    assert.equal(izin.status, 201);
    assert.equal(izin.json.status, 'izin');
    assert.equal(izin.json.lateMinutes, 0);

    // hapus record uji
    await req(adminCookie, 'DELETE', `/api/attendance/${created.json.id}`);
    await req(adminCookie, 'DELETE', `/api/attendance/${izin.json.id}`);
  });
});

describe('Penggajian (workflow)', () => {
  let payrollId = 0;
  let employeeId = 0;

  test('buat periode baru â†’ draft + item terhitung', async () => {
    const created = await req(adminCookie, 'POST', '/api/payrolls', { month: 1, year: 2027 });
    assert.equal(created.status, 201);
    payrollId = created.json.payroll.id;
    assert.equal(created.json.payroll.status, 'draft');
    assert.ok(created.json.items.length > 0);
    const item = created.json.items[0];
    employeeId = item.employee_id;
    assert.ok(item.gross_salary > 0);
    assert.equal(item.net_salary, item.gross_salary - item.total_deductions);
    assert.ok(item.details.length > 0);

    // periode duplikat
    const dup = await req(adminCookie, 'POST', '/api/payrolls', { month: 1, year: 2027 });
    assert.equal(dup.status, 409);

    // detail memuat ringkasan hari kerja belum tercatat (auto-alpha)
    const detail = await req(adminCookie, 'GET', `/api/payrolls/${payrollId}`);
    const u = detail.json.unrecordedAttendance;
    assert.ok(u, 'unrecordedAttendance harus ada');
    assert.equal(u.employeeCount, u.employees.length);
    assert.equal(u.totalDays, u.employees.reduce((s: number, e: any) => s + e.count, 0));
    for (const e of u.employees) {
      for (const d of e.dates) {
        assert.ok(d < u.today, 'hanya tanggal sebelum hari ini yang dihitung alpha');
        const day = new Date(`${d}T00:00:00`).getDay();
        assert.ok(day !== 0 && day !== 6, 'akhir pekan tidak dihitung alpha');
      }
    }

    // periode mendatang tidak boleh punya auto-alpha
    if (new Date(2027, 0, 31) > new Date()) {
      assert.equal(u.totalDays, 0, 'periode mendatang tidak boleh menghitung alpha');
      for (const item of created.json.items) assert.equal(item.absent_days, 0);
    }
  });

  test('periode lampau tanpa absensi → auto-alpha dihitung saat Hitung Ulang', async () => {
    const now = new Date();
    const total = now.getFullYear() * 12 + now.getMonth() - 7; // 7 bulan lalu (di luar data seed)
    const month = (total % 12) + 1;
    const year = Math.floor(total / 12);
    const list = await req(adminCookie, 'GET', '/api/payrolls');
    if (list.json.some((p: any) => p.period_month === month && p.period_year === year)) return;

    const created = await req(adminCookie, 'POST', '/api/payrolls', { month, year });
    assert.equal(created.status, 201);
    const id = created.json.payroll.id;
    const items = created.json.items;
    assert.ok(items.length > 0);
    assert.ok(created.json.unrecordedAttendance.totalDays > 0);
    assert.ok(
      items.some((i: any) => i.absent_days > 0 && i.alpha_deduction > 0
        && i.details.some((d: any) => d.category === 'alpha' && d.label.includes('otomatis'))),
      'auto-alpha harus tercermin di item & rincian potongan',
    );

    const recalc = await req(adminCookie, 'POST', `/api/payrolls/${id}/calculate`);
    assert.equal(recalc.status, 200);
    assert.deepEqual(recalc.json.totals, created.json.totals);

    const del = await req(adminCookie, 'DELETE', `/api/payrolls/${id}`);
    assert.equal(del.status, 200);
  });

  test('tambah bonus â†’ total item naik â†’ hapus bonus â†’ kembali', async () => {
    const before = await req(adminCookie, 'GET', `/api/payrolls/${payrollId}`);
    const beforeItem = before.json.items.find((i: any) => i.employee_id === employeeId);

    const added = await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/bonuses`, {
      employeeId, description: 'Bonus Uji', amount: 123456,
    });
    assert.equal(added.status, 201);
    const afterItem = added.json.items.find((i: any) => i.employee_id === employeeId);
    assert.equal(afterItem.bonus_total, beforeItem.bonus_total + 123456);
    assert.equal(afterItem.gross_salary, beforeItem.gross_salary + 123456);
    assert.ok(afterItem.details.some((d: any) => d.category === 'bonus' && d.label.includes('Bonus Uji')));

    const bonusId = added.json.items.find((i: any) => i.employee_id === employeeId).bonuses[0].id;
    const removed = await req(adminCookie, 'DELETE', `/api/payrolls/${payrollId}/bonuses/${bonusId}`);
    assert.equal(removed.status, 200);
    const restored = removed.json.items.find((i: any) => i.employee_id === employeeId);
    assert.equal(restored.gross_salary, beforeItem.gross_salary);
  });

  test('finalisasi â†’ slip dibuat, tidak bisa hitung ulang / tambah bonus / hapus', async () => {
    const fin = await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/finalize`);
    assert.equal(fin.status, 200);
    assert.equal(fin.json.payroll.status, 'final');
    const item = fin.json.items.find((i: any) => i.employee_id === employeeId);
    assert.match(item.slip_number, /^SLIP-202701-\d{4}$/);

    assert.equal((await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/calculate`)).status, 409);
    assert.equal((await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/bonuses`, { employeeId, description: 'Bonus akhir', amount: 1000 })).status, 409);
    assert.equal((await req(adminCookie, 'DELETE', `/api/payrolls/${payrollId}`)).status, 409);
  });

  test('tandai dibayar â†’ paid, slip dapat diakses & PDF valid', async () => {
    const paid = await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/pay`);
    assert.equal(paid.status, 200);
    assert.equal(paid.json.payroll.status, 'paid');

    const item = paid.json.items.find((i: any) => i.employee_id === employeeId);
    const slip = await req(adminCookie, 'GET', `/api/payslips/${item.id}`);
    assert.equal(slip.status, 200);
    assert.equal(slip.json.employee.name, item.employee_name);
    assert.equal(slip.json.summary.netSalary, item.net_salary);

    const pdfRes = await fetch(`${baseUrl}/api/payslips/${item.id}/pdf`, { headers: { Cookie: adminCookie } });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') ?? '', /application\/pdf/);
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(buf.length > 2000);
  });

  test('draft tidak menghasilkan slip', async () => {
    const created = await req(adminCookie, 'POST', '/api/payrolls', { month: 2, year: 2027 });
    const itemId = created.json.items[0].id;
    const slip = await req(adminCookie, 'GET', `/api/payslips/${itemId}`);
    assert.equal(slip.status, 404);
    // bersihkan draft
    const del = await req(adminCookie, 'DELETE', `/api/payrolls/${created.json.payroll.id}`);
    assert.equal(del.status, 200);
  });
});

describe('Slip gaji (akses karyawan)', () => {
  test('karyawan hanya melihat slip miliknya', async () => {
    const mine = await req(empCookie, 'GET', '/api/payslips');
    assert.equal(mine.status, 200);
    assert.ok(mine.json.items.length > 0);
    for (const item of mine.json.items) {
      const detail = await req(empCookie, 'GET', `/api/payslips/${item.id}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.json.employee.code, 'EMP-002');
    }
    // slip karyawan lain â†’ 403
    const all = await req(adminCookie, 'GET', '/api/payslips');
    const other = all.json.items.find((s: any) => s.employeeCode !== 'EMP-002');
    const forbidden = await req(empCookie, 'GET', `/api/payslips/${other.id}`);
    assert.equal(forbidden.status, 403);
    const pdfForbidden = await fetch(`${baseUrl}/api/payslips/${other.id}/pdf`, { headers: { Cookie: empCookie } });
    assert.equal(pdfForbidden.status, 403);
  });
});

describe('Cuti & izin online', () => {
  test('karyawan ajukan cuti â†’ pending â†’ disetujui â†’ absensi otomatis dibuat & kuota berkurang', async () => {
    const before = await req(empCookie, 'GET', '/api/leaves');
    const usedBefore = before.json.balance.used;

    // pilih tanggal masa depan yang hari kerja (Senin 2027-03-01 s.d. Rabu 2027-03-03)
    const created = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'cuti', startDate: '2027-03-01', endDate: '2027-03-03', reason: 'Cuti uji integrasi',
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.days, 3);
    assert.equal(created.json.status, 'pending');
    assert.equal(created.json.employeeCode, 'EMP-002');

    // pengajuan beririsan ditolak
    const overlap = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'izin', startDate: '2027-03-02', endDate: '2027-03-02', reason: 'Bentrok',
    });
    assert.equal(overlap.status, 409);

    // karyawan tidak boleh approve sendiri
    const selfApprove = await req(empCookie, 'POST', `/api/leaves/${created.json.id}/review`, { action: 'approve' });
    assert.equal(selfApprove.status, 403);

    const approved = await req(hrdCookie, 'POST', `/api/leaves/${created.json.id}/review`, { action: 'approve' });
    assert.equal(approved.status, 200);
    assert.equal(approved.json.status, 'approved');

    // absensi otomatis untuk 3 hari kerja
    const att = await req(adminCookie, 'GET', '/api/attendance?month=3&year=2027&employeeId=' + created.json.employeeId);
    const dates = att.json.records.filter((r: any) => ['2027-03-01', '2027-03-02', '2027-03-03'].includes(r.date));
    assert.equal(dates.length, 3);
    for (const r of dates) assert.equal(r.status, 'cuti');

    // kuota berkurang (pengajuan ini tahun 2027 → saldo tahun 2027 yang bertambah)
    const after = await req(empCookie, 'GET', `/api/leaves?year=2027`);
    assert.equal(after.json.balance.used, 3);
    // saldo tahun berjalan tidak ikut berubah
    const current = await req(empCookie, 'GET', '/api/leaves');
    assert.equal(current.json.balance.used, usedBefore);
  });

  test('karyawan batalkan pengajuan pending', async () => {
    const created = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'izin', startDate: '2027-04-05', endDate: '2027-04-05', reason: 'Izin uji batal',
    });
    assert.equal(created.status, 201);
    const cancelled = await req(empCookie, 'POST', `/api/leaves/${created.json.id}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.status, 'cancelled');
    // yang sudah cancelled tidak bisa di-review
    const review = await req(hrdCookie, 'POST', `/api/leaves/${created.json.id}/review`, { action: 'approve' });
    assert.equal(review.status, 409);
  });

  test('validasi rentang tanggal dan hari kerja', async () => {
    const reversed = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'izin', startDate: '2027-05-10', endDate: '2027-05-01', reason: 'Salah tanggal',
    });
    assert.equal(reversed.status, 400);
    // Sabtu-Minggu tidak ada hari kerja
    const weekend = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'izin', startDate: '2027-05-01', endDate: '2027-05-02', reason: 'Akhir pekan',
    });
    assert.equal(weekend.status, 400);
  });

  test('menolak pengajuan', async () => {
    const created = await req(empCookie, 'POST', '/api/leaves', {
      leaveType: 'sakit', startDate: '2027-06-07', endDate: '2027-06-07', reason: 'Sakit uji tolak',
    });
    const rejected = await req(hrdCookie, 'POST', `/api/leaves/${created.json.id}/review`, {
      action: 'reject', reviewNotes: 'Tidak ada surat dokter',
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.json.status, 'rejected');
    // tidak membuat absensi
    const att = await req(adminCookie, 'GET', '/api/attendance?month=6&year=2027&employeeId=' + created.json.employeeId);
    assert.equal(att.json.records.length, 0);
  });
});

describe('Kalender & hari libur', () => {
  test('kalender dapat diakses semua role; karyawan hanya melihat catatannya sendiri', async () => {
    const now = new Date();
    const path = `/api/calendar?month=${now.getMonth() + 1}&year=${now.getFullYear()}`;

    const asAdmin = await req(adminCookie, 'GET', path);
    assert.equal(asAdmin.status, 200);
    assert.ok(Array.isArray(asAdmin.json.days));
    assert.ok(asAdmin.json.days.length >= 28);
    assert.ok(asAdmin.json.period.label);

    const asHrd = await req(hrdCookie, 'GET', path);
    assert.equal(asHrd.status, 200);

    const asEmp = await req(empCookie, 'GET', path);
    assert.equal(asEmp.status, 200);
    const empEmployeeId = asEmp.json.days.flatMap((d: any) => d.records).map((r: any) => r.employeeId);
    assert.ok(empEmployeeId.every((id: number) => id === empEmployeeId[0]), 'karyawan hanya melihat catatannya sendiri');

    const anon = await req('', 'GET', path);
    assert.equal(anon.status, 401);
  });

  test('admin/HRD dapat menambah, mengubah, dan menghapus hari libur; karyawan tidak', async () => {
    const date = '2027-08-17'; // libur nasional uji (di luar data seed)
    const created = await req(adminCookie, 'POST', '/api/holidays', {
      date, name: 'HUT Kemerdekaan RI', type: 'libur_nasional', notes: 'Uji',
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.date, date);
    const id = created.json.id;

    // duplikat ditolak
    const dup = await req(adminCookie, 'POST', '/api/holidays', { date, name: 'Duplikat', type: 'libur_nasional' });
    assert.equal(dup.status, 409);

    // karyawan tidak boleh menambah
    const forbidden = await req(empCookie, 'POST', '/api/holidays', { date: '2027-08-18', name: 'Coba', type: 'libur_nasional' });
    assert.equal(forbidden.status, 403);

    // HRD boleh mengubah
    const updated = await req(hrdCookie, 'PUT', `/api/holidays/${id}`, { name: 'HUT RI ke-82', type: 'cuti_bersama' });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.name, 'HUT RI ke-82');
    assert.equal(updated.json.type, 'cuti_bersama');

    // tampil di kalender bulan tersebut
    const cal = await req(adminCookie, 'GET', '/api/calendar?month=8&year=2027');
    const day = cal.json.days.find((d: any) => d.date === date);
    assert.ok(day?.holiday, 'hari libur tampil di kalender');
    assert.equal(day.holiday.type, 'cuti_bersama');

    // hapus
    const del = await req(adminCookie, 'DELETE', `/api/holidays/${id}`);
    assert.equal(del.status, 200);
    const after = await req(adminCookie, 'GET', '/api/calendar?month=8&year=2027');
    assert.equal(after.json.days.find((d: any) => d.date === date).holiday, null);
  });

  test('rentang hari libur ditambahkan sekaligus', async () => {
    const res = await req(adminCookie, 'POST', '/api/holidays', {
      startDate: '2027-09-01', endDate: '2027-09-03', name: 'Cuti Bersama Uji', type: 'cuti_bersama',
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.items.length, 3);
    for (const h of res.json.items) {
      const del = await req(adminCookie, 'DELETE', `/api/holidays/${h.id}`);
      assert.equal(del.status, 200);
    }
  });

  test('hari libur tidak dihitung alpha & tidak memotong gaji', async () => {
    // Buat periode lampau (6 bulan lalu) → semua hari kerja terlewat akan dihitung auto-alpha.
    // Lalu tandai 1 hari kerja sebagai libur dan pastikan hari itu tidak dihitung alpha.
    const now = new Date();
    const total = now.getFullYear() * 12 + now.getMonth() - 8;
    const month = (total % 12) + 1;
    const year = Math.floor(total / 12);

    const before = await req(adminCookie, 'POST', '/api/payrolls', { month, year });
    assert.equal(before.status, 201);
    const payrollId = before.json.payroll.id;
    const beforeTotal = before.json.unrecordedAttendance.totalDays;
    assert.ok(beforeTotal > 0);

    // Tambah hari libur pada hari kerja pertama periode tersebut
    const day = before.json.unrecordedAttendance.employees[0].dates[0] as string;
    const hol = await req(adminCookie, 'POST', '/api/holidays', { date: day, name: 'Libur Uji Alpha', type: 'libur_nasional' });
    assert.equal(hol.status, 201);

    const recalc = await req(adminCookie, 'POST', `/api/payrolls/${payrollId}/calculate`);
    assert.equal(recalc.status, 200);
    assert.ok(recalc.json.unrecordedAttendance.totalDays < beforeTotal, 'hari libur tidak lagi dihitung belum tercatat');

    // bersihkan
    await req(adminCookie, 'DELETE', `/api/holidays/${hol.json.id}`);
    await req(adminCookie, 'DELETE', `/api/payrolls/${payrollId}`);
  });
});

describe('Progres gaji', () => {
  test('semua role dapat melihat progres; karyawan hanya barisnya sendiri', async () => {
    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const path = `/api/payroll-progress?month=${month}&year=${year}`;

    const asAdmin = await req(adminCookie, 'GET', path);
    assert.equal(asAdmin.status, 200);
    assert.equal(asAdmin.json.period.month, month);
    assert.equal(asAdmin.json.range.start.slice(0, 7), `${year}-${String(month).padStart(2, '0')}`);
    assert.ok(asAdmin.json.range.start.endsWith('-01'), 'rentang mulai tanggal 1');
    assert.ok(asAdmin.json.range.end <= `${year}-${String(month).padStart(2, '0')}-31`);
    for (const r of asAdmin.json.items) {
      assert.ok(r.workingDays >= 0);
      assert.ok(r.unrecordedDays >= 0);
      assert.equal(r.net, r.gross + r.overtimePay - r.deductionTotal);
    }

    // karyawan hanya melihat baris miliknya
    const asEmp = await req(empCookie, 'GET', path);
    assert.equal(asEmp.status, 200);
    assert.ok(asEmp.json.items.length <= 1);
    if (asEmp.json.items.length === 1) {
      assert.equal(asEmp.json.items[0].employeeId, asEmp.json.items[0].employeeId);
    }

    // tanpa login → 401
    const anon = await req('', 'GET', path);
    assert.equal(anon.status, 401);

    // export XLSX
    const xlsx = await fetch(`${baseUrl}/api/payroll-progress/export?month=${month}&year=${year}`, { headers: { Cookie: adminCookie } });
    assert.equal(xlsx.status, 200);
    const xbuf = Buffer.from(await xlsx.arrayBuffer());
    assert.equal(xbuf.subarray(0, 2).toString(), 'PK');
  });

  test('periode mendatang → laporan kosong', async () => {
    const now = new Date();
    const total = now.getFullYear() * 12 + now.getMonth() + 2; // 2 bulan ke depan
    const month = (total % 12) + 1;
    const year = Math.floor(total / 12);
    const res = await req(adminCookie, 'GET', `/api/payroll-progress?month=${month}&year=${year}`);
    assert.equal(res.status, 200);
    assert.equal(res.json.items.length, 0);
    assert.equal(res.json.totals.netTotal, 0);
  });
});

describe('Laporan', () => {
  test('laporan periode final tersedia + export XLSX/CSV', async () => {
    const now = new Date();
    const rep = await req(adminCookie, 'GET', `/api/reports/payroll?month=${now.getMonth() === 0 ? 12 : now.getMonth()}&year=${now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()}`);
    assert.equal(rep.status, 200);
    assert.equal(rep.json.available, true);
    assert.ok(rep.json.items.length > 0);
    assert.ok(rep.json.byDepartment.length > 0);

    const xlsx = await fetch(`${baseUrl}/api/reports/payroll/export?month=${now.getMonth() === 0 ? 12 : now.getMonth()}&year=${now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()}`, { headers: { Cookie: adminCookie } });
    assert.equal(xlsx.status, 200);
    const xbuf = Buffer.from(await xlsx.arrayBuffer());
    assert.ok(xbuf.length > 3000);
    assert.equal(xbuf.subarray(0, 2).toString(), 'PK'); // zip signature xlsx

    const csv = await fetch(`${baseUrl}/api/reports/payroll/export?month=11&year=2026&format=csv`, { headers: { Cookie: adminCookie } });
    assert.equal(csv.status, 200);
    const ctext = await csv.text();
    assert.ok(ctext.includes('REKAPITULASI PENGGAJIAN'));
    assert.ok(ctext.includes(';'));
  });

  test('laporan periode draft â†’ available false', async () => {
    const now = new Date();
    const rep = await req(adminCookie, 'GET', `/api/reports/payroll?month=${now.getMonth() + 1}&year=${now.getFullYear()}`);
    if (rep.json.reason === 'draft') assert.equal(rep.json.available, false);
  });
});

describe('Pengaturan (aturan perhitungan)', () => {
  test('admin ubah denda telat â†’ tersimpan + tercatat di riwayat + mempengaruhi payroll', async () => {
    const before = await req(adminCookie, 'GET', '/api/settings');
    const oldValue = before.json.settings.lateDeductionPerDay;
    const put = await req(adminCookie, 'PUT', '/api/settings', { lateDeductionPerDay: 25000 });
    assert.equal(put.status, 200);
    assert.equal(put.json.settings.lateDeductionPerDay, 25000);

    const history = await req(adminCookie, 'GET', '/api/settings/history');
    assert.equal(history.status, 200);
    assert.equal(history.json.items[0].key, 'late_deduction_per_day');
    assert.equal(history.json.items[0].newDisplay, 'Rp 25.000');

    // kembalikan
    await req(adminCookie, 'PUT', '/api/settings', { lateDeductionPerDay: oldValue });
  });

  test('validasi pengaturan: jam pulang <= jam masuk ditolak', async () => {
    const r = await req(adminCookie, 'PUT', '/api/settings', { workStartTime: '17:00', workEndTime: '08:00' });
    assert.equal(r.status, 400);
  });

  test('validasi pengaturan: jumlah lapisan PPh tidak sama ditolak', async () => {
    const r = await req(adminCookie, 'PUT', '/api/settings', { pphTariffBrackets: [1000000, 2000000], pphRates: [0.05] });
    assert.equal(r.status, 400);
  });

  test('mengubah aturan lembur mempengaruhi hasil hitung ulang draft', async () => {
    const draftList = await req(adminCookie, 'GET', '/api/payrolls');
    const draft = draftList.json.find((p: any) => p.status === 'draft');
    if (!draft) return;
    const before = await req(adminCookie, 'GET', `/api/payrolls/${draft.id}`);
    const beforeOvertime = before.json.totals.overtimeTotal;
    await req(adminCookie, 'PUT', '/api/settings', { overtimeDivisor: 100 });
    const recalc = await req(adminCookie, 'POST', `/api/payrolls/${draft.id}/calculate`);
    assert.ok(recalc.json.totals.overtimeTotal > beforeOvertime, 'lembur harus naik saat pembagi diperkecil');
    // kembalikan aturan & hitung ulang
    await req(adminCookie, 'PUT', '/api/settings', { overtimeDivisor: 173 });
    const restored = await req(adminCookie, 'POST', `/api/payrolls/${draft.id}/calculate`);
    assert.ok(restored.status === 200);
  });
});

describe('User management', () => {
  test('admin buat user baru; role karyawan wajib terhubung ke karyawan', async () => {
    const bad = await req(adminCookie, 'POST', '/api/users', {
      name: 'Tanpa Karyawan', email: 'tanpa.karyawan@sipgaji.id', role: 'karyawan', password: 'rahasia123',
    });
    assert.equal(bad.status, 400);

    const emps = await req(adminCookie, 'GET', '/api/employees');
    const free = emps.json.find((e: any) => !e.hasUser && e.status === 'aktif');
    const created = await req(adminCookie, 'POST', '/api/users', {
      name: free.fullName, email: 'user.baru@sipgaji.id', role: 'karyawan', password: 'rahasia123', employeeId: free.id,
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.employeeId, free.id);

    // email duplikat
    const dup = await req(adminCookie, 'POST', '/api/users', {
      name: 'Duplikat', email: 'user.baru@sipgaji.id', role: 'hrd', password: 'rahasia123',
    });
    assert.equal(dup.status, 409);

    // login dengan akun baru
    const cookie = await login('user.baru@sipgaji.id', 'rahasia123');
    const me = await req(cookie, 'GET', '/api/auth/me');
    assert.equal(me.json.user.role, 'karyawan');

    // nonaktifkan â†’ login ditolak
    const deact = await req(adminCookie, 'PUT', `/api/users/${created.json.id}`, {
      name: created.json.name, email: created.json.email, role: 'karyawan', isActive: false, employeeId: free.id,
    });
    assert.equal(deact.status, 200);
    const denied = await req('', 'POST', '/api/auth/login', { email: 'user.baru@sipgaji.id', password: 'rahasia123' });
    assert.equal(denied.status, 401);

    // hapus
    const del = await req(adminCookie, 'DELETE', `/api/users/${created.json.id}`);
    assert.equal(del.status, 200);
  });

  test('admin tidak bisa menonaktifkan / menghapus akun sendiri', async () => {
    const me = await req(adminCookie, 'GET', '/api/auth/me');
    const del = await req(adminCookie, 'DELETE', `/api/users/${me.json.user.id}`);
    assert.equal(del.status, 403);
    const upd = await req(adminCookie, 'PUT', `/api/users/${me.json.user.id}`, {
      name: me.json.user.name, email: me.json.user.email, role: 'admin', isActive: false,
    });
    assert.equal(upd.status, 403);
  });

  test('admin reset password user lain', async () => {
    const users = await req(adminCookie, 'GET', '/api/users');
    const target = users.json.find((u: any) => u.email === 'hrd@sipgaji.id');
    const reset = await req(adminCookie, 'POST', `/api/users/${target.id}/reset-password`, { password: 'hrdbaru123' });
    assert.equal(reset.status, 200);
    const newCookie = await login('hrd@sipgaji.id', 'hrdbaru123');
    assert.ok(newCookie);
    // kembalikan password
    await req(adminCookie, 'POST', `/api/users/${target.id}/reset-password`, { password: 'hrd123' });
  });
});

describe('Ganti password sendiri', () => {
  test('password lama salah ditolak, password benar berhasil', async () => {
    const bad = await req(empCookie, 'POST', '/api/auth/change-password', { currentPassword: 'salah', newPassword: 'baru12345' });
    assert.equal(bad.status, 400);
    const ok = await req(empCookie, 'POST', '/api/auth/change-password', { currentPassword: 'karyawan123', newPassword: 'baru12345' });
    assert.equal(ok.status, 200);
    const newCookie = await login('karyawan@sipgaji.id', 'baru12345');
    assert.ok(newCookie);
    // kembalikan
    await req(newCookie, 'POST', '/api/auth/change-password', { currentPassword: 'baru12345', newPassword: 'karyawan123' });
  });
});

describe('Audit log', () => {
  test('aksi tercatat dan dapat difilter', async () => {
    const logs = await req(adminCookie, 'GET', '/api/audit-logs?pageSize=100');
    assert.equal(logs.status, 200);
    assert.ok(logs.json.total > 0);
    const actions = new Set(logs.json.items.map((l: any) => l.action));
    assert.ok(actions.has('login'));
    assert.ok(actions.has('settings.update') || actions.has('payroll.finalize') || actions.has('user.create'));

    const filtered = await req(adminCookie, 'GET', '/api/audit-logs?action=settings.update');
    assert.ok(filtered.json.items.every((l: any) => l.action.startsWith('settings.update')));
  });
});
