import { Router } from 'express';
import ExcelJS from 'exceljs';
import { query, queryOne, type RowDataPacket } from '../db.js';
import { badRequest, notFound } from '../http.js';
import { getSettings } from '../services/settings.js';
import { calculateTotals, type PayrollItemRow, type PayrollRow } from '../services/payrollService.js';
import { formatDateID, formatRupiah, monthBounds, periodLabel } from '../utils/date.js';

interface ReportDeptRow {
  department: string;
  employeeCount: number;
  baseSalary: number;
  allowance: number;
  bonus: number;
  overtime: number;
  gross: number;
  deductions: number;
  net: number;
}

async function loadReport(month: number, year: number) {
  if (month < 1 || month > 12 || year < 2000 || year > 2100) throw badRequest('Periode tidak valid');
  const payroll = await queryOne<PayrollRow & RowDataPacket>(
    'SELECT * FROM payrolls WHERE period_month = ? AND period_year = ?',
    [month, year],
  );
  if (!payroll) {
    return { available: false as const, payroll: null, reason: 'no_payroll' as const, periodMonth: month, periodYear: year, periodLabel: periodLabel(month, year) };
  }
  if (payroll.status === 'draft') {
    return {
      available: false as const,
      payroll: { id: payroll.id, status: payroll.status },
      reason: 'draft' as const,
      periodMonth: month,
      periodYear: year,
      periodLabel: periodLabel(month, year),
    };
  }

  const items = await query<PayrollItemRow>(
    'SELECT * FROM payroll_items WHERE payroll_id = ? ORDER BY department_name ASC, employee_name ASC',
    [payroll.id],
  );
  const totals = calculateTotals(items);

  const deptMap = new Map<string, ReportDeptRow>();
  for (const i of items) {
    const d =
      deptMap.get(i.department_name) ??
      ({ department: i.department_name, employeeCount: 0, baseSalary: 0, allowance: 0, bonus: 0, overtime: 0, gross: 0, deductions: 0, net: 0 } as ReportDeptRow);
    d.employeeCount += 1;
    d.baseSalary += Number(i.base_salary);
    d.allowance += Number(i.fixed_allowance_total);
    d.bonus += Number(i.bonus_total);
    d.overtime += Number(i.overtime_pay);
    d.gross += Number(i.gross_salary);
    d.deductions += Number(i.total_deductions);
    d.net += Number(i.net_salary);
    deptMap.set(i.department_name, d);
  }
  const byDepartment = [...deptMap.values()].sort((a, b) => b.net - a.net);

  return {
    available: true as const,
    payroll: {
      id: payroll.id,
      status: payroll.status,
      finalizedAt: payroll.finalized_at,
      paidAt: payroll.paid_at,
    },
    periodMonth: month,
    periodYear: year,
    periodLabel: periodLabel(month, year),
    totals,
    byDepartment,
    items: items.map((i) => ({
      itemId: i.id,
      employeeId: i.employee_id,
      employeeCode: i.employee_code,
      employeeName: i.employee_name,
      positionName: i.position_name,
      departmentName: i.department_name,
      presentDays: Number(i.present_days),
      lateDays: Number(i.late_days),
      absentDays: Number(i.absent_days),
      baseSalary: Number(i.base_salary),
      allowance: Number(i.fixed_allowance_total),
      bonus: Number(i.bonus_total),
      overtime: Number(i.overtime_pay),
      gross: Number(i.gross_salary),
      alphaDeduction: Number(i.alpha_deduction),
      lateDeduction: Number(i.late_deduction),
      fixedDeduction: Number(i.fixed_deduction_total),
      pph21: Number(i.pph21_deduction),
      totalDeductions: Number(i.total_deductions),
      netSalary: Number(i.net_salary),
      slipNumber: i.slip_number,
    })),
  };
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
const SUB_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
const TOTAL_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
const MONEY_FMT = '#,##0';

async function buildExcel(month: number, year: number): Promise<{ buffer: Buffer; filename: string }> {
  const report = await loadReport(month, year);
  if (!report.available) throw notFound('Laporan belum tersedia untuk periode ini');
  const settings = await getSettings();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SipGaji';
  wb.created = new Date();
  const ws = wb.addWorksheet('Rekap Penggajian', { views: [{ state: 'frozen', ySplit: 7 }] });

  const cols = [
    { key: 'no', width: 5 },
    { key: 'code', width: 12 },
    { key: 'name', width: 26 },
    { key: 'dept', width: 20 },
    { key: 'position', width: 20 },
    { key: 'present', width: 8 },
    { key: 'late', width: 7 },
    { key: 'absent', width: 7 },
    { key: 'base', width: 15 },
    { key: 'allowance', width: 15 },
    { key: 'bonus', width: 14 },
    { key: 'overtime', width: 14 },
    { key: 'gross', width: 15 },
    { key: 'deduction', width: 15 },
    { key: 'pph21', width: 12 },
    { key: 'net', width: 16 },
    { key: 'slip', width: 18 },
  ];
  ws.columns = cols.filter((c) => c.key !== 'dept').map((c) => ({ key: c.key, width: c.width }));

  // Judul
  ws.mergeCells('A1:Q1');
  ws.getCell('A1').value = settings.companyName;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.mergeCells('A2:Q2');
  ws.getCell('A2').value = 'LAPORAN REKAPITULASI PENGGAJIAN BULANAN';
  ws.getCell('A2').font = { bold: true, size: 12 };
  ws.mergeCells('A3:Q3');
  ws.getCell('A3').value = `Periode: ${report.periodLabel}   |   Status: ${report.payroll.status === 'paid' ? 'Sudah Dibayar' : 'Final'}`;
  ws.getCell('A3').font = { color: { argb: 'FF475569' } };

  // Ringkasan
  const summary = [
    ['Jumlah Karyawan', report.totals.employeeCount],
    ['Total Gaji Pokok', report.totals.baseSalaryTotal],
    ['Total Tunjangan', report.totals.allowanceTotal],
    ['Total Bonus', report.totals.bonusTotal],
    ['Total Lembur', report.totals.overtimeTotal],
    ['Total Pendapatan Bruto', report.totals.grossTotal],
    ['Total Potongan', report.totals.deductionTotal],
    ['Total Gaji Bersih', report.totals.netTotal],
  ];
  const sumStartRow = 5;
  summary.forEach(([label, value], idx) => {
    const r = sumStartRow + idx;
    ws.getCell(`A${r}`).value = label as string;
    ws.mergeCells(`A${r}:C${r}`);
    ws.getCell(`A${r}`).font = { bold: true };
    ws.getCell(`D${r}`).value = value as number;
    if (typeof value === 'number' && idx > 0) ws.getCell(`D${r}`).numFmt = MONEY_FMT;
  });

  const headerRow = 14;
  ws.getRow(headerRow).values = [
    'No', 'NIK', 'Nama Karyawan', 'Jabatan', 'Departemen', 'Hadir', 'Telat', 'Alpha',
    'Gaji Pokok', 'Tunjangan', 'Bonus', 'Lembur', 'Pendapatan Bruto', 'Potongan', 'PPh 21', 'Gaji Bersih', 'No. Slip',
  ];
  ws.getRow(headerRow).eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
  });
  ws.getRow(headerRow).height = 28;

  let r = headerRow + 1;
  report.items.forEach((it, idx) => {
    const row = ws.getRow(r);
    row.values = [
      idx + 1, it.employeeCode, it.employeeName, it.positionName, it.departmentName,
      it.presentDays, it.lateDays, it.absentDays,
      it.baseSalary, it.allowance, it.bonus, it.overtime, it.gross, it.totalDeductions, it.pph21, it.netSalary, it.slipNumber ?? '-',
    ];
    for (let c = 9; c <= 16; c++) row.getCell(c).numFmt = MONEY_FMT;
    row.eachCell((cell) => {
      cell.border = { top: { style: 'hair' }, bottom: { style: 'hair' }, left: { style: 'hair' }, right: { style: 'hair' } };
    });
    r += 1;
  });

  // Total
  const totalRow = ws.getRow(r);
  totalRow.getCell(1).value = 'TOTAL';
  ws.mergeCells(`A${r}:E${r}`);
  totalRow.getCell(1).font = { bold: true };
  totalRow.getCell(6).value = report.items.reduce((a, b) => a + b.presentDays, 0);
  totalRow.getCell(7).value = report.items.reduce((a, b) => a + b.lateDays, 0);
  totalRow.getCell(8).value = report.items.reduce((a, b) => a + b.absentDays, 0);
  totalRow.getCell(9).value = report.totals.baseSalaryTotal;
  totalRow.getCell(10).value = report.totals.allowanceTotal;
  totalRow.getCell(11).value = report.totals.bonusTotal;
  totalRow.getCell(12).value = report.totals.overtimeTotal;
  totalRow.getCell(13).value = report.totals.grossTotal;
  totalRow.getCell(14).value = report.totals.deductionTotal;
  totalRow.getCell(15).value = report.totals.pph21Total;
  totalRow.getCell(16).value = report.totals.netTotal;
  for (let c = 9; c <= 16; c++) totalRow.getCell(c).numFmt = MONEY_FMT;
  for (let c = 1; c <= 17; c++) {
    totalRow.getCell(c).fill = TOTAL_FILL;
    totalRow.getCell(c).font = { bold: true };
  }

  // Sheet per departemen
  const ws2 = wb.addWorksheet('Per Departemen');
  ws2.columns = [
    { key: 'dept', width: 24 }, { key: 'count', width: 12 }, { key: 'base', width: 16 }, { key: 'allowance', width: 16 },
    { key: 'bonus', width: 14 }, { key: 'overtime', width: 14 }, { key: 'gross', width: 18 }, { key: 'deduction', width: 16 }, { key: 'net', width: 18 },
  ];
  ws2.mergeCells('A1:I1');
  ws2.getCell('A1').value = `Rekap per Departemen — ${report.periodLabel}`;
  ws2.getCell('A1').font = { bold: true, size: 13 };
  ws2.getRow(3).values = ['Departemen', 'Jumlah Karyawan', 'Gaji Pokok', 'Tunjangan', 'Bonus', 'Lembur', 'Pendapatan Bruto', 'Potongan', 'Gaji Bersih'];
  ws2.getRow(3).eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { wrapText: true, horizontal: 'center' };
  });
  let rr = 4;
  for (const d of report.byDepartment) {
    const row = ws2.getRow(rr);
    row.values = [d.department, d.employeeCount, d.baseSalary, d.allowance, d.bonus, d.overtime, d.gross, d.deductions, d.net];
    for (let c = 3; c <= 9; c++) row.getCell(c).numFmt = MONEY_FMT;
    rr += 1;
  }
  const row = ws2.getRow(rr);
  row.values = ['TOTAL', report.totals.employeeCount, report.totals.baseSalaryTotal, report.totals.allowanceTotal, report.totals.bonusTotal, report.totals.overtimeTotal, report.totals.grossTotal, report.totals.deductionTotal, report.totals.netTotal];
  for (let c = 3; c <= 9; c++) row.getCell(c).numFmt = MONEY_FMT;
  row.eachCell((cell) => {
    cell.fill = TOTAL_FILL;
    cell.font = { bold: true };
  });

  // Sheet info
  const ws3 = wb.addWorksheet('Info');
  ws3.columns = [{ width: 34 }, { width: 60 }];
  ws3.addRow(['Perusahaan', settings.companyName]);
  ws3.addRow(['Alamat', settings.companyAddress]);
  ws3.addRow(['Periode', report.periodLabel]);
  ws3.addRow(['Tanggal Cetak', formatDateID(new Date().toISOString().slice(0, 10))]);
  ws3.addRow(['Dibuat Oleh', 'Sistem SipGaji']);
  ws3.getColumn(1).font = { bold: true };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const filename = `rekap-penggajian-${year}-${String(month).padStart(2, '0')}.xlsx`;
  return { buffer, filename };
}

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildCsv(report: Extract<Awaited<ReturnType<typeof loadReport>>, { available: true }>): string {
  const rows: (string | number)[][] = [];
  rows.push(['REKAPITULASI PENGGAJIAN', report.periodLabel]);
  rows.push([]);
  rows.push(['No', 'NIK', 'Nama Karyawan', 'Jabatan', 'Departemen', 'Hadir', 'Telat', 'Alpha', 'Gaji Pokok', 'Tunjangan', 'Bonus', 'Lembur', 'Pendapatan Bruto', 'Potongan', 'PPh 21', 'Gaji Bersih', 'No. Slip']);
  report.items.forEach((it, idx) => {
    rows.push([
      idx + 1, it.employeeCode, it.employeeName, it.positionName, it.departmentName,
      it.presentDays, it.lateDays, it.absentDays,
      it.baseSalary, it.allowance, it.bonus, it.overtime, it.gross, it.totalDeductions, it.pph21, it.netSalary, it.slipNumber ?? '',
    ]);
  });
  rows.push([]);
  rows.push(['TOTAL', '', '', '', '', '', '', '', report.totals.baseSalaryTotal, report.totals.allowanceTotal, report.totals.bonusTotal, report.totals.overtimeTotal, report.totals.grossTotal, report.totals.deductionTotal, report.totals.pph21Total, report.totals.netTotal, '']);
  return '\uFEFF' + rows.map((r) => r.map(csvEscape).join(';')).join('\r\n');
}

export function reportsRouter(): Router {
  const router = Router();

  router.get('/payroll', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    const report = await loadReport(month, year);
    if (!report.available) {
      res.json(report);
      return;
    }
    res.json({
      ...report,
      formatted: {
        grossTotal: formatRupiah(report.totals.grossTotal),
        deductionTotal: formatRupiah(report.totals.deductionTotal),
        netTotal: formatRupiah(report.totals.netTotal),
      },
    });
  });

  router.get('/payroll/export', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    if (format === 'csv') {
      const report = await loadReport(month, year);
      if (!report.available) throw notFound('Laporan belum tersedia untuk periode ini');
      const csv = buildCsv(report as Extract<typeof report, { available: true }>);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="rekap-penggajian-${year}-${String(month).padStart(2, '0')}.csv"`);
      res.send(csv);
      return;
    }
    const { buffer, filename } = await buildExcel(month, year);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  });

  return router;
}

export { monthBounds };
