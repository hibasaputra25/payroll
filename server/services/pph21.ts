import type { AppSettings } from './settings.js';
import { round2 } from '../utils/date.js';

export interface Pph21Input {
  /** Penghasilan bruto sebulan (gaji pokok + tunjangan + bonus + lembur) */
  grossMonthly: number;
  /** Iuran/potongan yang dibayar karyawan (misal BPJS) — pengurang penghasilan bruto */
  employeeInsuranceMonthly: number;
  /** Kode PTKP, misal TK/0, K/1 */
  ptkpCode: string;
  settings: AppSettings;
}

export interface Pph21Result {
  /** Penghasilan bruto setahun */
  grossAnnual: number;
  biayaJabatan: number;
  insuranceAnnual: number;
  netAnnual: number;
  ptkpAnnual: number;
  taxableAnnual: number;
  taxAnnual: number;
  taxMonthly: number;
  breakdown: { bracketLabel: string; taxable: number; rate: number; tax: number }[];
}

import { getPtkpAnnual } from './settings.js';

/**
 * Perhitungan PPh 21 metode netto sederhana (per bulan, disetahunkan):
 *   1. Penghasilan bruto setahun = bruto sebulan x 12
 *   2. Biaya jabatan = min(bruto x persen, maksimal) — dipotong dari bruto
 *   3. Iuran karyawan setahun = iuran sebulan x 12
 *   4. Penghasilan neto = bruto - biaya jabatan - iuran
 *   5. PKP = max(0, penghasilan neto - PTKP), dibulatkan ke bawah ribuan
 *   6. Pajak setahun = tarif progresif x PKP; pajak sebulan = pajak setahun / 12
 */
export function calculatePph21(input: Pph21Input): Pph21Result {
  const { grossMonthly, employeeInsuranceMonthly, ptkpCode, settings } = input;
  const grossAnnual = round2(grossMonthly * 12);
  const maxBiaya = settings.pphBiayaJabatanMaxAnnual;
  const biayaJabatan = round2(Math.min((grossAnnual * settings.pphBiayaJabatanPercent) / 100, maxBiaya));
  const insuranceAnnual = round2(employeeInsuranceMonthly * 12);
  const netAnnual = round2(grossAnnual - biayaJabatan - insuranceAnnual);
  const ptkpAnnual = getPtkpAnnual(ptkpCode);
  let taxableAnnual = Math.max(0, netAnnual - ptkpAnnual);
  // PKP dibulatkan ke bawah ke ribuan penuh
  taxableAnnual = Math.floor(taxableAnnual / 1000) * 1000;

  const brackets = settings.pphTariffBrackets;
  const rates = settings.pphRates;
  const breakdown: Pph21Result['breakdown'] = [];
  let remaining = taxableAnnual;
  let lower = 0;
  let taxAnnual = 0;

  for (let i = 0; i < brackets.length && remaining > 0; i++) {
    const upper = brackets[i]! > 0 ? brackets[i]! : Number.POSITIVE_INFINITY;
    const width = upper - lower;
    const taxable = Math.min(remaining, width);
    if (taxable > 0) {
      const rate = rates[i] ?? 0;
      const tax = round2(taxable * rate);
      taxAnnual += tax;
      const label = Number.isFinite(upper)
        ? `s.d. ${(upper / 1000).toLocaleString('id-ID')} rb`
        : 'di atas lapisan tertinggi';
      breakdown.push({ bracketLabel: label, taxable, rate, tax });
      remaining -= taxable;
    }
    lower = upper;
  }

  const taxMonthly = Math.round(Math.max(0, taxAnnual) / 12);
  return {
    grossAnnual,
    biayaJabatan,
    insuranceAnnual,
    netAnnual,
    ptkpAnnual,
    taxableAnnual,
    taxAnnual: round2(taxAnnual),
    taxMonthly,
    breakdown,
  };
}
