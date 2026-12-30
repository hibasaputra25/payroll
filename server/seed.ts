import { execute, query, queryOne, withTransaction, type RowDataPacket } from './db.js';
import { hashPassword } from './auth.js';
import { addMonths, datesInMonth, isWeekend, monthBounds, nowDateTime, pad2, periodLabel, todayString, toDateString } from './utils/date.js';
import { seedDefaultSettings } from './services/settings.js';
import {
  addBonus,
  calculateEmployeePayroll,
  createPayroll,
  finalizePayroll,
  markPayrollPaid,
  type PayrollRow,
} from './services/payrollService.js';
import { getSettings } from './services/settings.js';
import { deriveAttendance } from './services/attendanceRules.js';

// PRNG deterministik agar data contoh konsisten
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEPARTMENTS = [
  { code: 'TI', name: 'Teknologi Informasi' },
  { code: 'HRD', name: 'Sumber Daya Manusia' },
  { code: 'KEU', name: 'Keuangan' },
  { code: 'MKT', name: 'Pemasaran' },
  { code: 'OPS', name: 'Operasional' },
];

const POSITIONS = [
  { name: 'Manajer', baseSalary: 15000000, description: 'Memimpin departemen dan bertanggung jawab atas target unit' },
  { name: 'Supervisor', baseSalary: 10500000, description: 'Mengawasi tim operasional harian' },
  { name: 'Senior Staff', baseSalary: 8500000, description: 'Staf senior dengan tanggung jawab proyek' },
  { name: 'Staff', baseSalary: 6000000, description: 'Staf pelaksana' },
  { name: 'Admin Support', baseSalary: 5000000, description: 'Administrasi dan dukungan operasional' },
];

const COMPONENTS = [
  { name: 'Tunjangan Transport', type: 'tunjangan', calcMethod: 'nominal', amount: 600000, description: 'Tunjangan transportasi harian' },
  { name: 'Tunjangan Makan', type: 'tunjangan', calcMethod: 'nominal', amount: 750000, description: 'Tunjangan makan siang' },
  { name: 'Tunjangan Kesehatan', type: 'tunjangan', calcMethod: 'nominal', amount: 400000, description: 'Tunjangan kesehatan bulanan' },
  { name: 'Tunjangan Komunikasi', type: 'tunjangan', calcMethod: 'nominal', amount: 350000, description: 'Tunjangan pulsa/komunikasi' },
  { name: 'BPJS Kesehatan', type: 'potongan', calcMethod: 'persentase', amount: 1, description: 'Iuran BPJS Kesehatan 1% dari gaji pokok' },
  { name: 'BPJS Ketenagakerjaan', type: 'potongan', calcMethod: 'persentase', amount: 2, description: 'Iuran JHT/JP 2% dari gaji pokok' },
  { name: 'Koperasi Karyawan', type: 'potongan', calcMethod: 'nominal', amount: 150000, description: 'Iuran koperasi karyawan' },
];

type EmpSeed = {
  fullName: string;
  email: string;
  phone: string;
  gender: 'L' | 'P';
  birthDate: string;
  address: string;
  dept: string;
  pos: string;
  joinDate: string;
  status: 'aktif' | 'nonaktif';
  ptkp: string;
  comps: string[];
};

const EMPLOYEES: EmpSeed[] = [
  { fullName: 'Siti Rahmawati', email: 'siti.rahmawati@sipgaji.id', phone: '081210001001', gender: 'P', birthDate: '1988-04-12', address: 'Jl. Melati No. 12, Jakarta Selatan', dept: 'HRD', pos: 'Manajer', joinDate: '2018-02-05', status: 'aktif', ptkp: 'K/1', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Rina Kartika', email: 'rina.kartika@sipgaji.id', phone: '081210001002', gender: 'P', birthDate: '1996-09-21', address: 'Jl. Kenanga No. 5, Depok', dept: 'KEU', pos: 'Staff', joinDate: '2021-06-14', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Andi Pratama', email: 'andi.pratama@sipgaji.id', phone: '081210001003', gender: 'L', birthDate: '1985-11-02', address: 'Jl. Anggrek No. 8, Tangerang', dept: 'TI', pos: 'Manajer', joinDate: '2019-01-14', status: 'aktif', ptkp: 'K/2', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Dewi Lestari', email: 'dewi.lestari@sipgaji.id', phone: '081210001004', gender: 'P', birthDate: '1990-07-19', address: 'Jl. Mawar No. 3, Bekasi', dept: 'TI', pos: 'Supervisor', joinDate: '2020-08-03', status: 'aktif', ptkp: 'K/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Fajar Nugroho', email: 'fajar.nugroho@sipgaji.id', phone: '081210001005', gender: 'L', birthDate: '1993-03-27', address: 'Jl. Flamboyan No. 2, Bogor', dept: 'TI', pos: 'Senior Staff', joinDate: '2021-11-01', status: 'aktif', ptkp: 'TK/1', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Maya Putri', email: 'maya.putri@sipgaji.id', phone: '081210001006', gender: 'P', birthDate: '1997-01-15', address: 'Jl. Cempaka No. 9, Jakarta Timur', dept: 'TI', pos: 'Staff', joinDate: '2022-04-11', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Bima Aditya', email: 'bima.aditya@sipgaji.id', phone: '081210001007', gender: 'L', birthDate: '1999-06-30', address: 'Jl. Dahlia No. 7, Depok', dept: 'TI', pos: 'Staff', joinDate: '2023-07-03', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Nurul Hidayah', email: 'nurul.hidayah@sipgaji.id', phone: '081210001008', gender: 'P', birthDate: '1991-12-09', address: 'Jl. Teratai No. 4, Jakarta Selatan', dept: 'KEU', pos: 'Supervisor', joinDate: '2021-02-01', status: 'aktif', ptkp: 'K/1', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Agus Setiawan', email: 'agus.setiawan@sipgaji.id', phone: '081210001009', gender: 'L', birthDate: '1989-08-17', address: 'Jl. Lili No. 11, Tangerang', dept: 'KEU', pos: 'Senior Staff', joinDate: '2020-09-15', status: 'aktif', ptkp: 'K/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Tika Purnamasari', email: 'tika.purnamasari@sipgaji.id', phone: '081210001010', gender: 'P', birthDate: '1998-02-05', address: 'Jl. Sakura No. 6, Bekasi', dept: 'KEU', pos: 'Staff', joinDate: '2022-10-10', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Hendra Wijaya', email: 'hendra.wijaya@sipgaji.id', phone: '081210001011', gender: 'L', birthDate: '1986-05-23', address: 'Jl. Palem No. 10, Jakarta Selatan', dept: 'MKT', pos: 'Manajer', joinDate: '2018-06-25', status: 'aktif', ptkp: 'K/2', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Putri Maharani', email: 'putri.maharani@sipgaji.id', phone: '081210001012', gender: 'P', birthDate: '1994-10-11', address: 'Jl. Pinus No. 13, Depok', dept: 'MKT', pos: 'Senior Staff', joinDate: '2021-03-08', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Rizky Ramadhan', email: 'rizky.ramadhan@sipgaji.id', phone: '081210001013', gender: 'L', birthDate: '1998-12-01', address: 'Jl. Beringin No. 15, Jakarta Timur', dept: 'MKT', pos: 'Staff', joinDate: '2023-02-13', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Bayu Saputra', email: 'bayu.saputra@sipgaji.id', phone: '081210001014', gender: 'L', birthDate: '1992-04-04', address: 'Jl. Akasia No. 17, Tangerang', dept: 'OPS', pos: 'Supervisor', joinDate: '2020-05-18', status: 'aktif', ptkp: 'K/1', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'Tunjangan Kesehatan', 'Tunjangan Komunikasi', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan'] },
  { fullName: 'Lestari Wulandari', email: 'lestari.wulandari@sipgaji.id', phone: '081210001015', gender: 'P', birthDate: '1996-03-18', address: 'Jl. Kamboja No. 20, Bogor', dept: 'OPS', pos: 'Admin Support', joinDate: '2022-08-22', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Dimas Kurniawan', email: 'dimas.kurniawan@sipgaji.id', phone: '081210001016', gender: 'L', birthDate: '2000-07-07', address: 'Jl. Tanjung No. 2, Bekasi', dept: 'OPS', pos: 'Staff', joinDate: '2024-01-08', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Intan Permata', email: 'intan.permata@sipgaji.id', phone: '081210001017', gender: 'P', birthDate: '1997-08-25', address: 'Jl. Wijaya No. 8, Jakarta Selatan', dept: 'HRD', pos: 'Staff', joinDate: '2023-09-04', status: 'aktif', ptkp: 'TK/0', comps: ['Tunjangan Transport', 'Tunjangan Makan', 'BPJS Kesehatan', 'BPJS Ketenagakerjaan', 'Koperasi Karyawan'] },
  { fullName: 'Yoga Prasetyo', email: 'yoga.prasetyo@sipgaji.id', phone: '081210001018', gender: 'L', birthDate: '1995-01-30', address: 'Jl. Merpati No. 4, Depok', dept: 'TI', pos: 'Staff', joinDate: '2021-04-05', status: 'nonaktif', ptkp: 'TK/0', comps: [] },
];

export function isSeededSql(): string {
  return 'SELECT COUNT(*) AS c FROM users';
}

/** Jalankan seed hanya jika database belum berisi data pengguna. */
export async function seedIfEmpty(): Promise<boolean> {
  const row = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM users');
  if (row && Number(row.c) > 0) return false;
  await seedDatabase();
  return true;
}

/** Hapus seluruh data lalu isi ulang dengan data contoh (dipakai `npm run seed`). */
export async function reseedDatabase(): Promise<void> {
  await withTransaction(async (conn) => {
    for (const table of [
      'payroll_item_details', 'payroll_bonuses', 'payroll_items', 'payrolls', 'leave_balances',
      'leave_requests', 'holidays', 'attendance', 'employee_components', 'components', 'users', 'employees',
      'positions', 'departments', 'settings_history', 'settings', 'audit_logs',
    ]) {
      await execute(`DELETE FROM ${table}`, [], conn);
    }
  });
  await resetAutoIncrement();
  await seedDatabase();
  // NOTE: AUTO_INCREMENT di-reset sebelum seed (lihat resetAutoIncrement) agar id rapi mulai 1.
}

async function resetAutoIncrement(): Promise<void> {
  for (const table of ['employees', 'users', 'positions', 'departments', 'components', 'attendance', 'payrolls', 'payroll_items', 'payroll_item_details', 'payroll_bonuses', 'leave_requests', 'leave_balances', 'holidays', 'audit_logs', 'settings_history']) {
    await execute(`ALTER TABLE ${table} AUTO_INCREMENT = 1`);
  }
}

export async function seedDatabase(): Promise<void> {
  const now = new Date();
  const today = todayString(now);

  // ---------- 1. Departemen & Jabatan ----------
  const deptIds = new Map<string, number>();
  for (const d of DEPARTMENTS) {
    const r = await execute('INSERT INTO departments (code, name) VALUES (?, ?)', [d.code, d.name]);
    deptIds.set(d.code, r.insertId);
  }
  const posMap = new Map<string, { id: number; baseSalary: number }>();
  for (const p of POSITIONS) {
    const r = await execute('INSERT INTO positions (name, base_salary, description, is_active) VALUES (?, ?, ?, 1)', [p.name, p.baseSalary, p.description]);
    posMap.set(p.name, { id: r.insertId, baseSalary: p.baseSalary });
  }

  // ---------- 2. Komponen gaji ----------
  const compIds = new Map<string, number>();
  for (const c of COMPONENTS) {
    const r = await execute(
      'INSERT INTO components (name, type, calc_method, amount, description, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [c.name, c.type, c.calcMethod, c.amount, c.description],
    );
    compIds.set(c.name, r.insertId);
  }

  // ---------- 3. Karyawan ----------
  const empIds = new Map<string, number>(); // email -> id
  const empIdByCode = new Map<string, number>();
  for (let i = 0; i < EMPLOYEES.length; i++) {
    const e = EMPLOYEES[i]!;
    const deptCode = DEPARTMENTS.find((d) => d.code === e.dept)!.code;
    const code = `EMP-${String(i + 1).padStart(3, '0')}`;
    const r = await execute(
      `INSERT INTO employees (employee_code, full_name, email, phone, gender, birth_date, address, department_id, position_id, join_date, status, ptkp_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, e.fullName, e.email, e.phone, e.gender, e.birthDate, e.address, deptIds.get(deptCode)!, posMap.get(e.pos)!.id, e.joinDate, e.status, e.ptkp],
    );
    empIds.set(e.email.toLowerCase(), r.insertId);
    empIdByCode.set(code, r.insertId);
    for (const cname of e.comps) {
      await execute('INSERT INTO employee_components (employee_id, component_id) VALUES (?, ?)', [r.insertId, compIds.get(cname)!]);
    }
  }

  // ---------- 4. Pengguna demo ----------
  const adminRes = await execute(
    'INSERT INTO users (name, email, password_hash, role, is_active, employee_id) VALUES (?, ?, ?, ?, 1, NULL)',
    ['Admin Sistem', 'admin@sipgaji.id', await hashPassword('admin123'), 'admin'],
  );
  await execute(
    'INSERT INTO users (name, email, password_hash, role, is_active, employee_id) VALUES (?, ?, ?, ?, 1, ?)',
    ['Siti Rahmawati', 'hrd@sipgaji.id', await hashPassword('hrd123'), 'hrd', empIds.get('siti.rahmawati@sipgaji.id')!],
  );
  await execute(
    'INSERT INTO users (name, email, password_hash, role, is_active, employee_id) VALUES (?, ?, ?, ?, 1, ?)',
    ['Rina Kartika', 'karyawan@sipgaji.id', await hashPassword('karyawan123'), 'karyawan', empIds.get('rina.kartika@sipgaji.id')!],
  );
  const adminId = adminRes.insertId;

  // ---------- 5. Pengaturan default ----------
  await seedDefaultSettings(adminId);
  const settings = await getSettings();

  // ---------- 6. Absensi 6 bulan terakhir (termasuk bulan ini s.d. hari ini) ----------
  const rnd = mulberry32(20261228);
  const activeEmployees = await query<RowDataPacket>(
    `SELECT id, employee_code, join_date FROM employees WHERE status = 'aktif' ORDER BY id`,
  );

  // Rentang: awal bulan (bulan sekarang - 5) s.d. hari ini
  const startPeriod = addMonths(now.getFullYear(), now.getMonth() + 1, -5);
  const attendanceStart = `${startPeriod.year}-${pad2(startPeriod.month)}-01`;

  const timeFmt = (mins: number) => `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
  const workStart = 8 * 60; // 08:00
  const workEnd = 17 * 60; // 17:00

  // Precompute random values per (employee, date) supaya deterministik
  for (const emp of activeEmployees) {
    for (const date of iterateDates(attendanceStart, today)) {
      if (date < emp.join_date) continue;
      if (isWeekend(date)) continue;

      // Hari ini: pastikan ada variasi yang bagus untuk dashboard
      const isToday = date === today;
      const roll = rnd();
      let status: 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'cuti' | 'alpha' = 'hadir';
      let checkIn: string | null = null;
      let checkOut: string | null = null;
      let notes = '';

      if (isToday) {
        const idx = Number(String(emp.employee_code).slice(-3));
        if (idx === 4) { status = 'izin'; notes = 'Izin keperluan keluarga'; }
        else if (idx === 7) { status = 'sakit'; notes = 'Surat dokter terlampir'; }
        else if (idx === 10) { status = 'cuti'; notes = 'Cuti tahunan'; }
        else {
          const late = idx === 2 || idx === 9 || idx === 12;
          checkIn = timeFmt(workStart - 15 + (late ? 18 + idx : -idx % 10));
          checkOut = timeFmt(workEnd + (idx === 3 ? 90 : idx === 5 ? 45 : idx % 4 === 0 ? 30 : 5));
        }
      } else if (roll < 0.035) {
        status = 'izin'; notes = 'Izin keperluan pribadi';
      } else if (roll < 0.055) {
        status = 'sakit'; notes = 'Sakit';
      } else if (roll < 0.065) {
        status = 'cuti'; notes = 'Cuti tahunan';
      } else if (roll < 0.075) {
        status = 'alpha'; notes = 'Tanpa keterangan';
      } else {
        const isLate = roll < 0.2;
        if (isLate) {
          checkIn = timeFmt(workStart + 3 + Math.floor(rnd() * 35));
        } else {
          checkIn = timeFmt(workStart - 25 + Math.floor(rnd() * 25));
        }
        const otRoll = rnd();
        let overtime = 0;
        if (otRoll < 0.06) overtime = 60 + Math.floor(rnd() * 90);
        else if (otRoll < 0.16) overtime = 25 + Math.floor(rnd() * 30);
        else overtime = -5 + Math.floor(rnd() * 15);
        checkOut = timeFmt(workEnd + overtime);
      }

      if (checkIn) {
        const derived = deriveAttendance({ checkIn, checkOut, isPresent: true }, settings);
        await execute(
          `INSERT INTO attendance (employee_id, date, status, check_in, check_out, late_minutes, overtime_minutes, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [emp.id, date, derived.status, checkIn, checkOut, derived.lateMinutes, derived.overtimeMinutes, notes, adminId],
        );
      } else {
        await execute(
          `INSERT INTO attendance (employee_id, date, status, check_in, check_out, late_minutes, overtime_minutes, notes, created_by)
           VALUES (?, ?, ?, NULL, NULL, 0, 0, ?, ?)`,
          [emp.id, date, status, notes, adminId],
        );
      }
    }
  }

  // ---------- 7. Saldo cuti tahun berjalan ----------
  const curYear = now.getFullYear();
  for (const emp of activeEmployees) {
    await execute('INSERT INTO leave_balances (employee_id, year, quota, used) VALUES (?, ?, ?, 0)', [emp.id, curYear, settings.annualLeaveQuota]);
  }

  // ---------- 8. Pengajuan cuti contoh ----------
  // Approved: 2 hari cuti (Jumat 13 & Senin 16 Nov 2026) — dua hari kerja yang tidak berurutan
  const cutiStart = adjustToWeekday(dateOffset(today, -45), -1);
  const cutiEnd = adjustToWeekday(dateOffset(today, -41), 1);
  const rinaId = empIds.get('rina.kartika@sipgaji.id')!;
  const leaveDaysRange = iterateDates(cutiStart, cutiEnd).filter((d) => !isWeekend(d));
  // Hapus absensi yang sudah dibuat seed untuk tanggal cuti agar tidak bentrok (seed absensi sudah jalan sebelumnya)
  for (const d of leaveDaysRange) {
    await execute(`DELETE FROM attendance WHERE employee_id = ? AND date = ? AND status IN ('hadir','terlambat','alpha')`, [rinaId, d]);
    await execute(
      `INSERT IGNORE INTO attendance (employee_id, date, status, notes, created_by) VALUES (?, ?, 'cuti', 'Dari pengajuan cuti', ?)`,
      [rinaId, d, adminId],
    );
  }
  await execute(
    `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status, reviewed_by, reviewed_at, review_notes)
     VALUES (?, 'cuti', ?, ?, ?, ?, 'approved', ?, ?, 'Disetujui')`,
    [rinaId, cutiStart, cutiEnd, leaveDaysRange.length, 'Cuti tahunan bersama keluarga', adminId, nowDateTime(new Date(now.getTime() - 46 * 86400000))],
  );
  await execute('UPDATE leave_balances SET used = used + ? WHERE employee_id = ? AND year = ?', [leaveDaysRange.length, rinaId, curYear]);

  // Pending: 2 hari izin dari Maya Putri (tanggal depan)
  const mayaId = empIds.get('maya.putri@sipgaji.id')!;
  const izinStart = adjustToWeekday(dateOffset(today, 3), 1);
  const izinEnd = adjustToWeekday(dateOffset(today, 4), 1);
  const izinDays = iterateDates(izinStart, izinEnd).filter((d) => !isWeekend(d)).length;
  await execute(
    `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status)
     VALUES (?, 'izin', ?, ?, ?, 'Izin menghadiri acara keluarga', 'pending')`,
    [mayaId, izinStart, izinEnd, Math.max(1, izinDays)],
  );

  // Pending: 1 hari sakit dari Bima (hari acak mendatang)
  const bimaId = empIds.get('bima.aditya@sipgaji.id')!;
  const sakitDate = adjustToWeekday(dateOffset(today, 6), 1);
  await execute(
    `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status)
     VALUES (?, 'sakit', ?, ?, 1, 'Rencana kontrol kesehatan', 'pending')`,
    [bimaId, sakitDate, sakitDate],
  );

  // Rejected: cuti Farja ditolak (tanggal lampau)
  const fajarId = empIds.get('fajar.nugroho@sipgaji.id')!;
  const rejStart = adjustToWeekday(dateOffset(today, -20), -1);
  await execute(
    `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status, reviewed_by, reviewed_at, review_notes)
     VALUES (?, 'cuti', ?, ?, 1, 'Cuti pribadi', 'rejected', ?, ?, 'Bertepatan dengan jadwal rilis proyek')`,
    [fajarId, rejStart, rejStart, adminId, nowDateTime(new Date(now.getTime() - 18 * 86400000))],
  );

  // ---------- 9. Payroll 6 bulan lampau (5 paid + 1 final) + bulan ini draft ----------
  const BONUS_SEED: Record<number, { email: string; description: string; amount: number }[]> = {
    1: [
      { email: 'dewi.lestari@sipgaji.id', description: 'Bonus Proyek ERP', amount: 1000000 },
      { email: 'fajar.nugroho@sipgaji.id', description: 'Bonus Proyek ERP', amount: 1000000 },
      { email: 'putri.maharani@sipgaji.id', description: 'Bonus Kampanye', amount: 750000 },
    ],
    2: [
      { email: 'siti.rahmawati@sipgaji.id', description: 'Bonus Kinerja Semester', amount: 1500000 },
      { email: 'maya.putri@sipgaji.id', description: 'Bonus Inisiatif', amount: 500000 },
    ],
    3: [
      { email: 'agus.setiawan@sipgaji.id', description: 'Bonus Audit Internal', amount: 800000 },
      { email: 'tika.purnamasari@sipgaji.id', description: 'Bonus Lembur Proyek', amount: 400000 },
    ],
  };

  const payrollCreated: number[] = [];
  for (let offset = -6; offset <= -1; offset++) {
    const p = addMonths(now.getFullYear(), now.getMonth() + 1, offset);
    const payroll = await createPayroll(p.month, p.year, adminId, '');
    payrollCreated.push(payroll.id);
    const bonuses = BONUS_SEED[Math.abs(offset)] ?? [];
    for (const b of bonuses) {
      const empId = empIds.get(b.email);
      if (empId) {
        // addBonus otomatis recalculate setiap pemanggilan, tapi volume kecil jadi tidak masalah
        await addBonus(payroll.id, empId, b.description, b.amount, adminId);
      }
    }
    if (offset === -1) {
      // Bulan lalu: final (menunggu pembayaran)
      await finalizePayroll(payroll.id, adminId);
    } else {
      const finalized = await finalizePayroll(payroll.id, adminId);
      await markPayrollPaid(finalized.id, adminId);
      await execute('UPDATE payrolls SET paid_at = ? WHERE id = ?', [
        nowDateTime(new Date(p.year, p.month - 1, 25, 10, 0, 0).getTime() > Date.now() ? new Date() : new Date(p.year, p.month - 1, 25, 10, 0, 0)),
        finalized.id,
      ]);
    }
  }

  // Bulan ini: draft (dengan 1 bonus contoh)
  const cur = { month: now.getMonth() + 1, year: now.getFullYear() };
  const existingCurrent = await queryOne<RowDataPacket>(
    'SELECT id FROM payrolls WHERE period_month = ? AND period_year = ?',
    [cur.month, cur.year],
  );
  if (!existingCurrent) {
    const draft = await createPayroll(cur.month, cur.year, adminId, 'Draft — menunggu absensi akhir bulan');
    await addBonus(draft.id, empIds.get('bima.aditya@sipgaji.id')!, 'Bonus Go-Live', 500000, adminId);
  }

  // ---------- 10. Audit log contoh ----------
  await execute(
    `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, description, ip_address, created_at)
     VALUES (?, 'Admin Sistem', 'admin', 'seed', 'database', '', 'Seed data contoh dijalankan', '127.0.0.1', ?)`,
    [adminId, nowDateTime()],
  );
}

function iterateDates(start: string, end: string): string[] {
  const result: string[] = [];
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const cur = new Date(sy!, sm! - 1, sd!);
  const last = new Date(ey!, em! - 1, ed!);
  while (cur <= last) {
    result.push(toDateString(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

function dateOffset(today: string, days: number): string {
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d! + days);
  return toDateString(dt);
}

/** Geser tanggal ke hari kerja (dir: -1 mundur, 1 maju) */
function adjustToWeekday(date: string, dir: -1 | 1): string {
  let [y, m, d] = date.split('-').map(Number);
  let dt = new Date(y!, m! - 1, d!);
  while (isWeekend(toDateString(dt))) {
    dt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + dir);
  }
  return toDateString(dt);
}

export { periodLabel, monthBounds, datesInMonth, calculateEmployeePayroll, type PayrollRow };
