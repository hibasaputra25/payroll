import { execute, query, queryOne, type RowDataPacket } from '../db.js';
import { badRequest, conflict, notFound } from '../http.js';
import { daysBetweenInclusive, isWeekend, isValidDateString } from '../utils/date.js';

export type HolidayType = 'libur_nasional' | 'cuti_bersama';

export interface HolidayRow extends RowDataPacket {
  id: number;
  date: string;
  name: string;
  type: HolidayType;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Holiday {
  id: number;
  date: string;
  name: string;
  type: HolidayType;
  notes: string;
}

const TYPE_LABEL: Record<HolidayType, string> = {
  libur_nasional: 'Libur Nasional',
  cuti_bersama: 'Cuti Bersama',
};

function mapHoliday(r: HolidayRow): Holiday {
  return {
    id: r.id,
    date: String(r.date).slice(0, 10),
    name: r.name,
    type: r.type,
    notes: r.notes ?? '',
  };
}

/** Daftar hari libur pada rentang tanggal (inklusif), urut tanggal. */
export async function listHolidays(from?: string, to?: string): Promise<Holiday[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (from) {
    where.push('date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('date <= ?');
    params.push(to);
  }
  const rows = await query<HolidayRow>(
    `SELECT * FROM holidays ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date ASC, id ASC`,
    params,
  );
  return rows.map(mapHoliday);
}

/** Set tanggal (YYYY-MM-DD) yang merupakan hari libur. Dipakai oleh aturan perhitungan. */
export async function getHolidayDates(from: string, to: string): Promise<Set<string>> {
  const rows = await query<RowDataPacket>('SELECT date FROM holidays WHERE date BETWEEN ? AND ?', [from, to]);
  return new Set(rows.map((r) => String(r.date).slice(0, 10)));
}

/**
 * Daftar tanggal hari kerja efektif (Senin–Jumat yang bukan hari libur) pada rentang.
 * Dipakai untuk validasi pengajuan cuti/izin.
 */
export async function getEffectiveWorkdays(start: string, end: string): Promise<string[]> {
  const holidays = await getHolidayDates(start, end);
  return daysBetweenInclusive(start, end).filter((d) => !isWeekend(d) && !holidays.has(d));
}

export async function getHolidayById(id: number): Promise<HolidayRow> {
  const row = await queryOne<HolidayRow>('SELECT * FROM holidays WHERE id = ?', [id]);
  if (!row) throw notFound('Hari libur tidak ditemukan');
  return row;
}

export async function createHoliday(args: {
  date: string;
  name: string;
  type: HolidayType;
  notes?: string;
}): Promise<Holiday> {
  if (!isValidDateString(args.date)) throw badRequest('Tanggal tidak valid');
  const name = args.name.trim();
  if (name.length < 2) throw badRequest('Nama hari libur minimal 2 karakter');
  const existing = await queryOne<RowDataPacket>('SELECT id FROM holidays WHERE date = ?', [args.date]);
  if (existing) throw conflict('Tanggal tersebut sudah ditandai sebagai hari libur');
  const res = await execute(
    'INSERT INTO holidays (date, name, type, notes) VALUES (?, ?, ?, ?)',
    [args.date, name, args.type, (args.notes ?? '').trim().slice(0, 255)],
  );
  return mapHoliday(await getHolidayById(res.insertId));
}

export async function updateHoliday(id: number, args: { date?: string; name?: string; type?: HolidayType; notes?: string }): Promise<Holiday> {
  const row = await getHolidayById(id);
  const date = args.date ?? String(row.date).slice(0, 10);
  if (!isValidDateString(date)) throw badRequest('Tanggal tidak valid');
  if (date !== String(row.date).slice(0, 10)) {
    const dup = await queryOne<RowDataPacket>('SELECT id FROM holidays WHERE date = ? AND id <> ?', [date, id]);
    if (dup) throw conflict('Tanggal tersebut sudah ditandai sebagai hari libur');
  }
  const name = (args.name ?? row.name).trim();
  if (name.length < 2) throw badRequest('Nama hari libur minimal 2 karakter');
  await execute('UPDATE holidays SET date = ?, name = ?, type = ?, notes = ? WHERE id = ?', [
    date,
    name,
    args.type ?? row.type,
    (args.notes ?? row.notes ?? '').trim().slice(0, 255),
    id,
  ]);
  return mapHoliday(await getHolidayById(id));
}

export async function deleteHoliday(id: number): Promise<void> {
  await getHolidayById(id);
  await execute('DELETE FROM holidays WHERE id = ?', [id]);
}

/** Tambah rentang tanggal sekaligus (untuk cuti bersama beberapa hari). */
export async function createHolidayRange(args: {
  startDate: string;
  endDate: string;
  name: string;
  type: HolidayType;
  notes?: string;
}): Promise<Holiday[]> {
  if (!isValidDateString(args.startDate) || !isValidDateString(args.endDate)) throw badRequest('Tanggal tidak valid');
  if (args.startDate > args.endDate) throw badRequest('Tanggal mulai harus sebelum tanggal selesai');
  const name = args.name.trim();
  if (name.length < 2) throw badRequest('Nama hari libur minimal 2 karakter');

  const created: Holiday[] = [];
  const cur = new Date(`${args.startDate}T00:00:00`);
  const last = new Date(`${args.endDate}T00:00:00`);
  while (cur <= last) {
    const date = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    const existing = await queryOne<RowDataPacket>('SELECT id FROM holidays WHERE date = ?', [date]);
    if (!existing) {
      created.push(await createHoliday({ date, name, type: args.type, notes: args.notes }));
    }
    cur.setDate(cur.getDate() + 1);
  }
  if (created.length === 0) throw conflict('Semua tanggal pada rentang tersebut sudah ditandai sebagai hari libur');
  return created;
}

export { TYPE_LABEL };
