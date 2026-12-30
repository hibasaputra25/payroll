import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:5173';
const shots = 'C:/payroll/scripts/screenshots';
mkdirSync(shots, { recursive: true });

const errors = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
page.on('response', (res) => {
  if (res.status() >= 500) errors.push(`[http ${res.status()}] ${res.url()}`);
});

async function shot(name) {
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
}

async function login(email, password) {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.click('button[type=submit]');
  await page.waitForURL(BASE + '/', { timeout: 15000 });
  await page.waitForLoadState('networkidle');
}

async function logout() {
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }));
}

const results = [];
async function visit(path, name, wait = 800) {
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(wait);
  const title = await page.title();
  const body = await page.locator('body').innerText();
  const ok = !body.includes('Terjadi kesalahan') && body.length > 50;
  results.push(`${ok ? 'OK ' : 'FAIL'} ${path} (${body.length} chars)`);
  await shot(name);
}

// ---------- LOGIN PAGE ----------
await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
await shot('01-login');
results.push('login page loaded');

// ---------- ADMIN ----------
await login('admin@sipgaji.id', 'admin123');
await page.waitForTimeout(1200);
await shot('02-dashboard-admin');
results.push('admin login OK');

await visit('/employees', '03-employees');
await visit('/employees/1', '04-employee-detail');
await visit('/positions', '05-positions');
await visit('/attendance', '06-attendance', 1200);
await visit('/components', '07-components');
await visit('/payrolls', '08-payrolls');
await visit('/payrolls/7', '09-payroll-detail', 1200);
await visit('/reports', '10-reports');
await visit('/payslips', '11-payslips');
await visit('/leaves', '12-leaves');
await visit('/users', '13-users');
await visit('/settings', '14-settings');
await visit('/audit-logs', '15-audit-logs');

// slip detail
await page.goto(BASE + '/payslips', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const slipLink = page.locator('a[href^="/payslips/"]').first();
if (await slipLink.count()) {
  await slipLink.click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  await shot('16-payslip-detail');
  results.push('slip detail opened');
} else {
  results.push('FAIL no slip link found');
}

// interaksi: buka modal tambah karyawan
await page.goto(BASE + '/employees', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.getByRole('button', { name: /Tambah Karyawan/i }).first().click();
await page.waitForTimeout(500);
await shot('17-employee-modal');
const modalVisible = await page.locator('[role=dialog]').count();
results.push(modalVisible ? 'employee modal opened' : 'FAIL employee modal not opened');
await page.keyboard.press('Escape');

await logout();

// ---------- HRD ----------
await login('hrd@sipgaji.id', 'hrd123');
await page.waitForTimeout(800);
await shot('18-dashboard-hrd');
results.push('hrd login OK');
const hrdSidebar = await page.locator('aside').innerText();
results.push(hrdSidebar.includes('Data Karyawan') ? 'hrd sidebar has Data Karyawan' : 'FAIL hrd sidebar');
results.push(!hrdSidebar.includes('Audit Log') ? 'hrd sidebar hides Audit Log' : 'FAIL hrd sees Audit Log');
await visit('/payrolls', '19-hrd-payrolls');
await logout();

// ---------- KARYAWAN ----------
await login('karyawan@sipgaji.id', 'karyawan123');
await page.waitForTimeout(1500);
await shot('20-dashboard-karyawan');
results.push('karyawan login OK');
const empSidebar = await page.locator('aside').innerText();
results.push(empSidebar.includes('Slip Gaji') && empSidebar.includes('Cuti & Izin') ? 'karyawan sidebar OK' : 'FAIL karyawan sidebar');
const empMenuText = empSidebar.replace(/Sistem Informasi Penggajian/gi, '');
results.push(!empMenuText.includes('Data Karyawan') && !empMenuText.includes('Komponen Gaji') && !empMenuText.includes('Pengguna') ? 'karyawan sidebar hides admin menus' : 'FAIL karyawan sees admin menus');
await visit('/payslips', '21-karyawan-payslips');
await visit('/leaves', '22-karyawan-leaves');
await visit('/employees', '23-karyawan-forbidden');

await logout();
await browser.close();

console.log(results.join('\n'));
console.log('\n--- ERRORS (' + errors.length + ') ---');
console.log([...new Set(errors)].join('\n'));
