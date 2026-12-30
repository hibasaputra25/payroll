import { Router } from 'express';
import ExcelJS from 'exceljs';
import multer from 'multer';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction, type RowDataPacket } from '../db.js';
import { badRequest } from '../http.js';
import { auditLog } from '../services/audit.js';
import { isValidDateString, todayString } from '../utils/date.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
const NOTE_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };

const TEMPLATE_COLUMNS = [
  { header: 'Nama Lengkap*', key: 'fullName', width: 28 },
  { header: 'Email*', key: 'email', width: 30 },
  { header: 'No. Telepon', key: 'phone', width: 16 },
  { header: 'Jenis Kelamin (L/P)*', key: 'gender', width: 16 },
  { header: 'Tanggal Lahir (YYYY-MM-DD)', key: 'birthDate', width: 24 },
  { header: 'Alamat', key: 'address', width: 30 },
  { header: 'Departemen*', key: 'department', width: 22 },
  { header: 'Jabatan*', key: 'position', width: 22 },
  { header: 'Tanggal Bergabung (YYYY-MM-DD)*', key: 'joinDate', width: 28 },
  { header: 'Status (aktif/nonaktif)', key: 'status', width: 20 },
  { header: 'PTKP (TK/0, K/1, ...)', key: 'ptkpStatus', width: 20 },
  { header: 'Kode Komponen Gaji (pisah koma)', key: 'components', width: 30 },
];

const HEADERS = TEMPLATE_COLUMNS.map((c) => c.header);

async function buildTemplateWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SipGaji';
  const ws = wb.addWorksheet('Data Karyawan');
  ws.columns = TEMPLATE_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.getRow(1).eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  ws.getRow(1).height = 32;

  // Baris contoh
  const dept = await queryOne<RowDataPacket>('SELECT name FROM departments ORDER BY id ASC LIMIT 1');
  const pos = await queryOne<RowDataPacket>('SELECT name FROM positions ORDER BY id ASC LIMIT 1');
  ws.addRow({
    fullName: 'Contoh Karyawan',
    email: 'contoh.karyawan@example.com',
    phone: '081234567890',
    gender: 'L',
    birthDate: '1995-05-20',
    address: 'Jl. Contoh No. 1, Jakarta',
    department: dept?.name ?? 'Teknologi Informasi',
    position: pos?.name ?? 'Staff',
    joinDate: todayString(),
    status: 'aktif',
    ptkpStatus: 'TK/0',
    components: '',
  });

  // Sheet referensi
  const depts = await query<RowDataPacket>('SELECT id, code, name FROM departments ORDER BY name');
  const positions = await query<RowDataPacket>('SELECT id, name, base_salary FROM positions ORDER BY name');
  const components = await query<RowDataPacket>('SELECT id, name, type FROM components ORDER BY name');
  const wsRef = wb.addWorksheet('Referensi');
  wsRef.columns = [{ width: 6 }, { width: 12 }, { width: 30 }, { width: 26 }];
  wsRef.addRow(['DAFTAR NILAI YANG DIIZINKAN (pilih salah satu sesuai kolom template)']);
  wsRef.getCell('A1').font = { bold: true };
  wsRef.addRow([]);
  wsRef.addRow(['Kode', 'Nama', 'Keterangan', '']);
  wsRef.getCell('A3').font = { bold: true };
  wsRef.addRow(['# Departemen', '']);
  depts.forEach((d) => wsRef.addRow([d.id, `${d.code} — ${d.name}`, 'Isi nama atau kode departemen di kolom Departemen', '']));
  wsRef.addRow([]);
  wsRef.addRow(['# Jabatan']);
  positions.forEach((p) => wsRef.addRow([p.id, p.name, `Gaji pokok: ${Number(p.base_salary).toLocaleString('id-ID')}`, '']));
  wsRef.addRow([]);
  wsRef.addRow(['# Komponen Gaji']);
  wsRef.addRow([0, '(kosongkan)', 'Komponen diatur terpisah melalui tombol Atur Komponen di halaman Karyawan', '']);
  components.forEach((c) => wsRef.addRow([c.id, c.name, c.type, '']));
  wsRef.addRow([]);
  wsRef.getCell(`A${wsRef.rowCount + 1}`).value = 'Catatan: kolom bertanda * wajib diisi. Jenis kelamin L = Laki-laki, P = Perempuan.';
  wsRef.getCell(`A${wsRef.rowCount}`).fill = NOTE_FILL;

  return Buffer.from(await wb.xlsx.writeBuffer());
}

interface ImportRowResult {
  row: number;
  fullName: string;
  status: 'ok' | 'error';
  message: string;
}

function cellToString(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v).trim();
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object' && 'text' in v) return String((v as { text: string }).text ?? '').trim();
  if (typeof v === 'object' && 'result' in v) return String((v as { result: unknown }).result ?? '').trim();
  return String(v).trim();
}

function normalizeDateCell(v: ExcelJS.CellValue): string {
  if (v instanceof Date) {
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, '0');
    const d = String(v.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = cellToString(v);
  if (!s) return '';
  // dukung format DD/MM/YYYY atau DD-MM-YYYY
  const m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return s;
}

const rowSchema = z.object({
  fullName: z.string().min(3, 'Nama lengkap minimal 3 karakter'),
  email: z.string().email('Format email tidak valid'),
  phone: z.string(),
  gender: z.enum(['L', 'P']).or(z.literal('')).transform((v) => (v ? v : 'L')),
  birthDate: z.string(),
  address: z.string(),
  department: z.string().min(1, 'Departemen wajib diisi'),
  position: z.string().min(1, 'Jabatan wajib diisi'),
  joinDate: z.string().min(1, 'Tanggal bergabung wajib diisi'),
  status: z.enum(['aktif', 'nonaktif']).or(z.literal('')).transform((v) => (v ? v : 'aktif')),
  ptkpStatus: z.string(),
  components: z.string(),
});

const PTKP_CODES = new Set(['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3']);

export function employeesExcelRouter(): Router {
  const router = Router();

  router.get('/template', async (_req, res) => {
    const buffer = await buildTemplateWorkbook();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="template-import-karyawan.xlsx"');
    res.send(buffer);
  });

  router.get('/export', async (_req, res) => {
    const rows = await query<RowDataPacket>(
      `SELECT e.employee_code, e.full_name, e.email, e.phone, e.gender, e.birth_date, e.address,
              e.join_date, e.status, e.ptkp_status, d.name AS department_name, p.name AS position_name, p.base_salary
       FROM employees e JOIN departments d ON d.id = e.department_id JOIN positions p ON p.id = e.position_id
       ORDER BY e.employee_code ASC`,
    );
    const compRows = await query<RowDataPacket>(
      `SELECT ec.employee_id, c.id, c.name FROM employee_components ec JOIN components c ON c.id = ec.component_id ORDER BY c.name`,
    );
    const compMap = new Map<number, string[]>();
    for (const c of compRows) {
      const list = compMap.get(c.employee_id) ?? [];
      list.push(c.name as string);
      compMap.set(c.employee_id, list);
    }
    const compByCode = await query<RowDataPacket>(
      `SELECT e.employee_code, c.name FROM employee_components ec
       JOIN components c ON c.id = ec.component_id JOIN employees e ON e.id = ec.employee_id ORDER BY c.name`,
    );
    const compsByCode = new Map<string, string[]>();
    for (const c of compByCode) {
      const list = compsByCode.get(c.employee_code) ?? [];
      list.push(c.name as string);
      compsByCode.set(c.employee_code, list);
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'SipGaji';
    const ws = wb.addWorksheet('Data Karyawan');
    ws.columns = [
      { header: 'Kode Karyawan', key: 'code', width: 14 },
      { header: 'Nama Lengkap', key: 'name', width: 28 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'No. Telepon', key: 'phone', width: 16 },
      { header: 'Jenis Kelamin', key: 'gender', width: 14 },
      { header: 'Tanggal Lahir', key: 'birthDate', width: 16 },
      { header: 'Alamat', key: 'address', width: 34 },
      { header: 'Departemen', key: 'department', width: 22 },
      { header: 'Jabatan', key: 'position', width: 22 },
      { header: 'Gaji Pokok', key: 'baseSalary', width: 16 },
      { header: 'Tanggal Bergabung', key: 'joinDate', width: 18 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'PTKP', key: 'ptkp', width: 10 },
      { header: 'Komponen Gaji', key: 'components', width: 40 },
    ];
    ws.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', wrapText: true };
    });
    ws.getRow(1).height = 26;
    rows.forEach((r) => {
      const row = ws.addRow({
        code: r.employee_code,
        name: r.full_name,
        email: r.email,
        phone: r.phone,
        gender: r.gender === 'P' ? 'Perempuan' : 'Laki-laki',
        birthDate: r.birth_date ?? '',
        address: r.address ?? '',
        department: r.department_name,
        position: r.position_name,
        baseSalary: Number(r.base_salary),
        joinDate: r.join_date,
        status: r.status,
        ptkp: r.ptkp_status,
        components: (compsByCode.get(r.employee_code) ?? []).join(', '),
      });
      row.getCell('baseSalary').numFmt = '#,##0';
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="data-karyawan-${todayString()}.xlsx"`);
    res.send(buffer);
  });

  router.post('/import', upload.single('file'), async (req, res) => {
    if (!req.file) throw badRequest('File Excel wajib diunggah');
    if (!req.file.originalname.toLowerCase().endsWith('.xlsx')) throw badRequest('Format file harus .xlsx');

    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
    } catch {
      throw badRequest('File Excel tidak dapat dibaca. Pastikan memakai template yang disediakan.');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw badRequest('File Excel kosong');

    // Cocokkan header
    const headerRow = ws.getRow(1);
    const colIndex = new Map<string, number>();
    headerRow.eachCell((cell, col) => {
      colIndex.set(cellToString(cell.value), col);
    });
    const missing = HEADERS.filter((h) => !colIndex.has(h));
    if (missing.length > 0) {
      throw badRequest(`Kolom template tidak sesuai. Kolom yang hilang: ${missing.join(', ')}. Gunakan template yang disediakan.`);
    }
    const col = (name: string) => colIndex.get(name)!;

    const depts = await query<RowDataPacket>('SELECT id, code, name FROM departments');
    const positions = await query<RowDataPacket>('SELECT id, name FROM positions');
    const comps = await query<RowDataPacket>('SELECT id, name FROM components');

    const findDept = (v: string) =>
      depts.find((d) => String(d.name).toLowerCase() === v.toLowerCase() || String(d.code).toLowerCase() === v.toLowerCase());
    const findPos = (v: string) => positions.find((p) => String(p.name).toLowerCase() === v.toLowerCase());
    const findComp = (v: string) => comps.find((c) => String(c.name).toLowerCase() === v.toLowerCase() || String(c.id) === v);

    const results: ImportRowResult[] = [];
    const seenEmails = new Set<string>();
    let imported = 0;

    const maxRow = ws.rowCount;
    for (let r = 2; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const rawName = cellToString(row.getCell(col('Nama Lengkap*')).value);
      const rawEmail = cellToString(row.getCell(col('Email*')).value);
      const rawDept = cellToString(row.getCell(col('Departemen*')).value);
      const rawPos = cellToString(row.getCell(col('Jabatan*')).value);
      const rawJoin = normalizeDateCell(row.getCell(col('Tanggal Bergabung (YYYY-MM-DD)*')).value);

      // lewati baris kosong
      const allEmpty = HEADERS.every((h) => cellToString(row.getCell(col(h)).value) === '');
      if (allEmpty) continue;

      const parseRes = rowSchema.safeParse({
        fullName: rawName,
        email: rawEmail,
        phone: cellToString(row.getCell(col('No. Telepon')).value),
        gender: cellToString(row.getCell(col('Jenis Kelamin (L/P)*')).value).toUpperCase(),
        birthDate: normalizeDateCell(row.getCell(col('Tanggal Lahir (YYYY-MM-DD)')).value),
        address: cellToString(row.getCell(col('Alamat')).value),
        department: rawDept,
        position: rawPos,
        joinDate: rawJoin,
        status: cellToString(row.getCell(col('Status (aktif/nonaktif)')).value).toLowerCase(),
        ptkpStatus: cellToString(row.getCell(col('PTKP (TK/0, K/1, ...)')).value).toUpperCase() || 'TK/0',
        components: cellToString(row.getCell(col('Kode Komponen Gaji (pisah koma)')).value),
      });
      if (!parseRes.success) {
        results.push({ row: r, fullName: rawName || '(kosong)', status: 'error', message: parseRes.error.issues[0]?.message ?? 'Data tidak valid' });
        continue;
      }
      const data = parseRes.data;
      const errors: string[] = [];

      if (data.birthDate && !isValidDateString(data.birthDate)) errors.push(`Tanggal lahir tidak valid: ${data.birthDate}`);
      if (!isValidDateString(data.joinDate)) errors.push(`Tanggal bergabung tidak valid: ${data.joinDate}`);
      if (!PTKP_CODES.has(data.ptkpStatus)) errors.push(`Status PTKP tidak dikenal: ${data.ptkpStatus}`);
      const dept = findDept(data.department);
      if (!dept) errors.push(`Departemen tidak found: ${data.department}`);
      const pos = findPos(data.position);
      if (!pos) errors.push(`Jabatan tidak ditemukan: ${data.position}`);

      const email = data.email.toLowerCase();
      if (seenEmails.has(email)) errors.push('Email duplikat di dalam file');
      const dupEmail = await queryOne<RowDataPacket>('SELECT id FROM employees WHERE email = ?', [email]);
      if (dupEmail) errors.push(`Email sudah terdaftar: ${email}`);

      const compIds: number[] = [];
      if (data.components) {
        for (const part of data.components.split(',').map((s) => s.trim()).filter(Boolean)) {
          const c = findComp(part);
          if (!c) errors.push(`Komponen gaji tidak ditemukan: ${part}`);
          else compIds.push(c.id as number);
        }
      }

      if (errors.length > 0) {
        results.push({ row: r, fullName: data.fullName, status: 'error', message: errors.join('; ') });
        continue;
      }
      seenEmails.add(email);

      try {
        await withTransaction(async (conn) => {
          const codeRow = await queryOne<RowDataPacket>(
            `SELECT MAX(CAST(SUBSTRING(employee_code, 5) AS UNSIGNED)) AS max_num FROM employees WHERE employee_code LIKE 'EMP-%'`,
            [],
            conn,
          );
          const next = (Number(codeRow?.max_num) || 0) + 1;
          const code = `EMP-${String(next).padStart(3, '0')}`;
          const insert = await execute(
            `INSERT INTO employees (employee_code, full_name, email, phone, gender, birth_date, address, department_id, position_id, join_date, status, ptkp_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              code, data.fullName, email, data.phone, data.gender, data.birthDate || null, data.address,
              dept!.id, pos!.id, data.joinDate, data.status, data.ptkpStatus,
            ],
            conn,
          );
          for (const cid of [...new Set(compIds)]) {
            await execute('INSERT INTO employee_components (employee_id, component_id) VALUES (?, ?)', [insert.insertId, cid], conn);
          }
        });
        imported += 1;
        results.push({ row: r, fullName: data.fullName, status: 'ok', message: 'Berhasil diimpor' });
      } catch (err) {
        results.push({ row: r, fullName: data.fullName, status: 'error', message: 'Gagal menyimpan ke database' });
      }
    }

    const failed = results.filter((r) => r.status === 'error').length;
    await auditLog({
      action: 'employee.import',
      entity: 'employee',
      description: `Import Excel karyawan: ${imported} berhasil, ${failed} gagal`,
    }, req);
    res.json({ imported, failed, total: results.length, results });
  });

  return router;
}

export {};
