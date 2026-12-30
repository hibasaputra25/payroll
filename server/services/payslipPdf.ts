import PDFDocument from 'pdfkit';
import type { PayslipDetail } from '../routes/payslips.js';
import type { AppSettings } from './settings.js';
import { formatDateID, formatRupiah } from '../utils/date.js';

const COLOR_PRIMARY = '#0f766e'; // emerald-700
const COLOR_DARK = '#0f172a';
const COLOR_MUTED = '#64748b';
const COLOR_BORDER = '#cbd5e1';
const COLOR_SOFT = '#f1f5f9';

const PAGE = { margin: 42, width: 595.28, height: 841.89 }; // A4 portrait
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;

/**
 * Membuat dokumen PDF slip gaji (A4) memakai PDFKit.
 * Mengembalikan dokumen yang siap di-pipe ke response.
 */
export function buildPayslipPdf(detail: PayslipDetail, settings: AppSettings): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, info: { Title: `Slip Gaji ${detail.employee.name}` } });
  let y = PAGE.margin;

  const line = (yPos: number, color = COLOR_BORDER, width = 1) => {
    doc.moveTo(PAGE.margin, yPos).lineTo(PAGE.width - PAGE.margin, yPos).strokeColor(color).lineWidth(width).stroke();
  };

  // ---------- Header perusahaan ----------
  doc.rect(PAGE.margin, y, 46, 46).fill(COLOR_PRIMARY);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(16).text(settings.companyLogoText.toUpperCase(), PAGE.margin, y + 14, { width: 46, align: 'center' });

  doc.fillColor(COLOR_DARK).font('Helvetica-Bold').fontSize(14).text(settings.companyName, PAGE.margin + 58, y + 2, { width: 300 });
  doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(8);
  doc.text(settings.companyAddress, PAGE.margin + 58, y + 20, { width: 300 });
  doc.text(`${settings.companyPhone}  •  ${settings.companyEmail}`, PAGE.margin + 58, y + 31, { width: 300 });

  doc.fillColor(COLOR_PRIMARY).font('Helvetica-Bold').fontSize(15).text('SLIP GAJI', PAGE.margin, y + 2, { width: CONTENT_WIDTH, align: 'right' });
  doc.fillColor(COLOR_DARK).font('Helvetica').fontSize(9);
  doc.text(`Periode ${detail.periodLabel}`, PAGE.margin, y + 21, { width: CONTENT_WIDTH, align: 'right' });
  doc.fillColor(COLOR_MUTED).fontSize(8);
  doc.text(`No. ${detail.slipNumber ?? '-'}`, PAGE.margin, y + 34, { width: CONTENT_WIDTH, align: 'right' });

  y += 58;
  line(y, COLOR_PRIMARY, 2);
  y += 12;

  // ---------- Data karyawan & kehadiran ----------
  const colLeft = PAGE.margin;
  const colRight = PAGE.margin + CONTENT_WIDTH / 2 + 8;
  const halfWidth = CONTENT_WIDTH / 2 - 8;

  const infoRow = (label: string, value: string, x: number, yy: number, w: number) => {
    doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(8).text(label, x, yy, { width: 78 });
    doc.fillColor(COLOR_DARK).font('Helvetica-Bold').fontSize(9).text(value, x + 80, yy - 1, { width: w - 80 });
  };

  const startInfoY = y;
  infoRow('Nama Karyawan', detail.employee.name, colLeft, y, halfWidth);
  y += 15;
  infoRow('NIK', detail.employee.code, colLeft, y, halfWidth);
  y += 15;
  infoRow('Jabatan', detail.employee.positionName, colLeft, y, halfWidth);
  y += 15;
  infoRow('Departemen', detail.employee.departmentName, colLeft, y, halfWidth);

  let ry = startInfoY;
  infoRow('Tanggal Bergabung', formatDateID(detail.employee.joinDate), colRight, ry, halfWidth);
  ry += 15;
  infoRow('Status PTKP', detail.employee.ptkpStatus, colRight, ry, halfWidth);
  ry += 15;
  const att = detail.attendance;
  const overtimeLabel = `${Math.floor(att.overtimeMinutes / 60)} jam ${att.overtimeMinutes % 60} menit`;
  infoRow('Kehadiran', `Hadir ${att.presentDays} • Telat ${att.lateDays} • Alpha ${att.absentDays}`, colRight, ry, halfWidth);
  ry += 15;
  infoRow('Lembur', overtimeLabel, colRight, ry, halfWidth);

  y = Math.max(y, ry) + 16;

  // ---------- Tabel pendapatan & potongan (2 kolom) ----------
  const gap = 16;
  const colW = (CONTENT_WIDTH - gap) / 2;
  const leftX = PAGE.margin;
  const rightX = PAGE.margin + colW + gap;
  const tableTop = y;

  const drawTableHeader = (x: number, title: string) => {
    doc.rect(x, tableTop, colW, 20).fill(COLOR_SOFT);
    doc.fillColor(COLOR_DARK).font('Helvetica-Bold').fontSize(9).text(title.toUpperCase(), x + 8, tableTop + 6, { width: colW - 16 });
  };

  drawTableHeader(leftX, 'Pendapatan');
  drawTableHeader(rightX, 'Potongan');

  const rowH = 16;
  const maxRows = Math.max(detail.earnings.length, detail.deductions.length, 1);

  const drawRows = (x: number, rows: { label: string; amount: number }[]) => {
    let cy = tableTop + 24;
    for (const r of rows) {
      doc.fillColor(COLOR_DARK).font('Helvetica').fontSize(8.5).text(r.label, x + 8, cy, { width: colW - 100, ellipsis: true, lineBreak: false });
      doc.text(formatRupiah(r.amount), x, cy, { width: colW - 8, align: 'right' });
      cy += rowH;
    }
    return cy;
  };

  const leftEnd = drawRows(leftX, detail.earnings);
  const rightEnd = drawRows(rightX, detail.deductions);
  y = Math.max(leftEnd, rightEnd, tableTop + 24 + maxRows * rowH);

  line(y + 2);
  y += 8;

  // Total per kolom
  doc.fillColor(COLOR_DARK).font('Helvetica-Bold').fontSize(9);
  doc.text('Total Pendapatan', leftX + 8, y, { width: colW - 100 });
  doc.text(formatRupiah(detail.summary.grossSalary), leftX, y, { width: colW - 8, align: 'right' });
  doc.text('Total Potongan', rightX + 8, y, { width: colW - 100 });
  doc.text(formatRupiah(detail.summary.totalDeductions), rightX, y, { width: colW - 8, align: 'right' });
  y += 20;
  line(y);
  y += 14;

  // ---------- Gaji bersih ----------
  doc.roundedRect(PAGE.margin, y, CONTENT_WIDTH, 42, 6).fill(COLOR_PRIMARY);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10).text('GAJI BERSIH (TAKE HOME PAY)', PAGE.margin + 14, y + 15);
  doc.fontSize(16).text(formatRupiah(detail.summary.netSalary), PAGE.margin, y + 12, { width: CONTENT_WIDTH - 14, align: 'right' });
  y += 58;

  // ---------- Rincian perhitungan ringkas ----------
  doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(8);
  const b = detail.breakdown;
  const summaryText =
    `Tunjangan tetap ${formatRupiah(b.fixedAllowanceTotal)}  •  Bonus ${formatRupiah(b.bonusTotal)}  •  Lembur ${formatRupiah(b.overtimePay)}  •  ` +
    `Potongan tetap ${formatRupiah(b.fixedDeductionTotal)}  •  Alpha ${formatRupiah(b.alphaDeduction)}  •  Keterlambatan ${formatRupiah(b.lateDeduction)}  •  PPh 21 ${formatRupiah(b.pph21Deduction)}`;
  doc.text(summaryText, PAGE.margin, y, { width: CONTENT_WIDTH });
  y += 26;

  // ---------- Tanda tangan ----------
  const signY = Math.min(y + 12, PAGE.height - 150);
  const signRightX = PAGE.margin + CONTENT_WIDTH - 190;

  doc.fillColor(COLOR_DARK).font('Helvetica').fontSize(9);
  doc.text('Diterima oleh,', PAGE.margin, signY);
  doc.moveTo(PAGE.margin, signY + 54).lineTo(PAGE.margin + 150, signY + 54).strokeColor(COLOR_BORDER).lineWidth(0.8).stroke();
  doc.font('Helvetica-Bold').text(detail.employee.name, PAGE.margin, signY + 58, { width: 160 });

  doc.font('Helvetica').text('Dibuat oleh,', signRightX, signY);
  doc.moveTo(signRightX, signY + 54).lineTo(signRightX + 170, signY + 54).strokeColor(COLOR_BORDER).lineWidth(0.8).stroke();
  doc.font('Helvetica-Bold').text(settings.signerName, signRightX, signY + 58, { width: 180 });
  doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(8).text(settings.signerTitle, signRightX, signY + 71, { width: 180 });

  // ---------- Footer ----------
  line(PAGE.height - 58);
  doc.fillColor(COLOR_MUTED).font('Helvetica').fontSize(7.5);
  doc.text(
    `Dokumen ini dibuat otomatis oleh sistem penggajian ${settings.companyName}. Data bersifat rahasia.`,
    PAGE.margin,
    PAGE.height - 50,
    { width: CONTENT_WIDTH, align: 'center' },
  );
  doc.text(
    `Status penggajian: ${detail.payrollStatus === 'paid' ? 'Sudah Dibayar' : 'Final'}${detail.paidAt ? ` • ${formatDateID(detail.paidAt)}` : ''}`,
    PAGE.margin,
    PAGE.height - 39,
    { width: CONTENT_WIDTH, align: 'center' },
  );

  return doc;
}
