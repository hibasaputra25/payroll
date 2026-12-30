import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const log = [];
function ok(msg) { log.push('OK   ' + msg); }
function fail(msg) { log.push('FAIL ' + msg); }

await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
await page.fill('input[type=email]', 'admin@sipgaji.id');
await page.fill('input[type=password]', 'admin123');
await page.click('button[type=submit]');
await page.waitForURL(BASE + '/', { timeout: 15000 });

// ---------- 1. Buat periode payroll baru: November 2027 (belum ada) ----------
await page.goto(BASE + '/payrolls', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.getByRole('button', { name: /Buat Periode Baru/i }).click();
await page.waitForTimeout(400);
// pilih bulan 11, tahun 2027
const dlg = page.locator('[role=dialog]');
const sels = dlg.locator('select');
const yearTexts = await sels.nth(1).locator('option').allTextContents();
if (yearTexts.includes('2027')) {
  await sels.nth(0).selectOption('11');
  await sels.nth(1).selectOption('2027');
  ok('form periode terisi Nov 2027');
} else {
  fail(' tahun 2027 tidak ada di dropdown: ' + yearTexts.join(','));
}
await dlg.getByRole('button', { name: /Buat & Hitung/i }).click();
await page.waitForURL(/\/payrolls\/\d+$/, { timeout: 20000 });
await page.waitForTimeout(1200);
const url = page.url();
ok('diarahkan ke detail payroll: ' + url.replace(BASE, ''));
const body = await page.locator('body').innerText();
ok(body.includes('November 2027') ? 'detail periode tampil' : 'FAIL periode tidak tampil');

// ---------- 2. Buka modal rincian item + tambah bonus ----------
await page.locator('tbody tr').first().click();
await page.waitForTimeout(500);
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/40-item-detail.png' });
const itemDlg = page.locator('[role=dialog]');
const itemTitle = await itemDlg.locator('h2').first().innerText();
ok('modal rincian terbuka: ' + itemTitle.slice(0, 50));

await itemDlg.getByRole('button', { name: /Kelola Bonus/i }).click();
await page.waitForTimeout(400);
const bonusDlg = page.locator('[role=dialog]');
await bonusDlg.locator('input').first().fill('Bonus Uji E2E');
await bonusDlg.locator('input[type=number]').fill('250000');
await bonusDlg.getByRole('button', { name: /Tambah Bonus/i }).click();
await page.waitForTimeout(1200);
const afterBonus = await page.locator('body').innerText();
ok(afterBonus.includes('Bonus Uji E2E') ? 'bonus berhasil ditambahkan & tampil' : 'FAIL bonus tidak muncul');
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/41-bonus-added.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ---------- 3. Finalisasi ----------
await page.getByRole('button', { name: /^Finalisasi$/i }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Ya, finalisasi/i }).click();
await page.waitForTimeout(1500);
const afterFin = await page.locator('body').innerText();
ok(afterFin.includes('SLIP-202711') ? 'finalisasi sukses, slip number terbit' : (afterFin.includes('Final') ? 'status Final tampil' : 'FAIL finalisasi'));
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/42-finalized.png' });

// ---------- 4. Tandai dibayar ----------
await page.getByRole('button', { name: /Tandai Sudah Dibayar/i }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Ya, tandai dibayar/i }).click();
await page.waitForTimeout(1500);
const afterPaid = await page.locator('body').innerText();
ok(afterPaid.includes('Sudah Dibayar') ? 'status berubah menjadi Sudah Dibayar' : 'FAIL tandai dibayar');
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/43-paid.png' });

// ---------- 5. Cek laporan Nov 2027 tersedia ----------
await page.goto(BASE + '/reports', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
// pilih Nov 2027
const monthSel = page.locator('select').nth(0);
const yearSel = page.locator('select').nth(1);
await monthSel.selectOption('11');
await yearSel.selectOption('2027');
await page.waitForTimeout(1200);
const repBody = await page.locator('body').innerText();
ok(repBody.includes('November 2027') && repBody.includes('TOTAL') ? 'laporan Nov 2027 tersedia' : 'FAIL laporan');
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/44-report-nov2027.png' });

// ---------- 6. Ubah pengaturan lalu simpan & cek riwayat ----------
await page.goto(BASE + '/settings', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.getByRole('button', { name: /Potongan Keterlambatan/ }).click();
await page.waitForTimeout(400);
const numberInputs = page.locator('input[type=number]');
const beforeVal = await numberInputs.nth(0).inputValue(); // lateDeductionPerDay
await numberInputs.nth(0).fill('12500');
await page.waitForTimeout(200);
const saveBtn = page.getByRole('button', { name: /Simpan Pengaturan/i });
await saveBtn.click();
await page.waitForTimeout(1500);
const sBody = await page.locator('body').innerText();
ok(sBody.includes('Riwayat Perubahan') ? 'riwayat tampil' : '');
const historyHas = await page.locator('table tbody tr').count();
ok('baris riwayat: ' + historyHas + ' | nilai lama input: ' + beforeVal);

// kembalikan ke 10000 lewat API agar data bersih
await page.evaluate(async () => {
  await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lateDeductionPerDay: 10000 }) });
});
await page.screenshot({ path: 'C:/payroll/scripts/screenshots/45-settings-history.png' });

await browser.close();
console.log(log.join('\n'));
console.log('\nERRORS:', errors.length ? [...new Set(errors)] : 'none');
