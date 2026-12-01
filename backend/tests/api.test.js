const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const XLSX = require('xlsx');

const app = require('../src/app');
const { pool } = require('../src/config/db');

let server;
let baseUrl;
let hrToken;
let merchantToken;
let employeeToken;

async function requestJson(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, data: json, headers: res.headers };
}

async function uploadFile(urlPath, token, filePath, fields = {}) {
  const form = new FormData();
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.csv'
      ? 'text/csv'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([buf], { type: mime });
  form.append('file', blob, path.basename(filePath));
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, String(v));
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });

  const data = await res.json();
  return { status: res.status, data };
}

test.before(async () => {
  const schemaSql = fs.readFileSync(
    path.resolve(__dirname, '../database/schema.sql'),
    'utf8'
  );
  const seedSql = fs.readFileSync(
    path.resolve(__dirname, '../database/seed.sql'),
    'utf8'
  );

  await pool.query(schemaSql);
  await pool.query(seedSql);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await pool.end();
});

test('1. Health check, Autentikasi Multi-Role & Verifikasi Data Gabungan NIP', async () => {
  const health = await requestJson('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.database, 'connected');

  const badLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: 'hr_admin', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);

  const hrLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: 'hr_admin', password: 'admin123' },
  });
  assert.equal(hrLogin.status, 200);
  assert.equal(hrLogin.data.user.role, 'HR_FINANCE');
  hrToken = hrLogin.data.token;

  const merchLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: 'kasir_upj', password: 'kasir123' },
  });
  assert.equal(merchLogin.status, 200);
  merchantToken = merchLogin.data.token;

  const empLogin = await requestJson('/api/auth/login', {
    method: 'POST',
    body: { username: 'setyo_mastuti', password: 'pegawai123' },
  });
  assert.equal(empLogin.status, 200);
  assert.equal(empLogin.data.user.role, 'EMPLOYEE');
  assert.equal(empLogin.data.user.nip, '197306232008012008');
  employeeToken = empLogin.data.token;

  // Cek ringkasan dashboard hasil penggabungan NIP + Voucher
  const summaryRes = await requestJson('/api/dashboard/summary?fiscalYear=2026', {
    token: hrToken,
  });
  assert.equal(summaryRes.status, 200);
  assert.equal(summaryRes.data.totals.employee_count, 225);
  assert.equal(summaryRes.data.totals.active_employees_count, 201);
  assert.equal(summaryRes.data.totals.inactive_employees_count, 24);
  assert.equal(summaryRes.data.totals.total_gross, 135427000);
  assert.equal(summaryRes.data.totals.total_tax, 33856750);
  assert.equal(summaryRes.data.totals.remaining_balance, 101570250);
});

test('2. Verifikasi RBAC, Rincian Saldo Pegawai & Pegawai Non-Aktif Tanpa Voucher', async () => {
  const deniedSummary = await requestJson('/api/dashboard/summary', { token: employeeToken });
  assert.equal(deniedSummary.status, 403);

  const deniedOtherEmp = await requestJson('/api/vouchers/balance/2', { token: employeeToken });
  assert.equal(deniedOtherEmp.status, 403);

  const deniedMerchBal = await requestJson('/api/vouchers/balance/1', { token: merchantToken });
  assert.equal(deniedMerchBal.status, 403);

  // Pegawai lihat saldonya sendiri: Setyo Mastuti (NIP 197306232008012008, PNS_PPPK, 60rb/bln)
  const ownBal = await requestJson('/api/vouchers/balance/1', { token: employeeToken });
  assert.equal(ownBal.status, 200);
  assert.equal(ownBal.data.employee.nip, '197306232008012008');
  assert.equal(ownBal.data.employee.monthly_voucher_amount, 60000);
  assert.equal(ownBal.data.current_balance.total_gross, 4411000);
  assert.equal(ownBal.data.current_balance.total_tax, 1102750);
  assert.equal(ownBal.data.current_balance.remaining_balance, 3308250);
  assert.equal(ownBal.data.historical_years.length, 2);

  // Pegawai Non-Aktif tanpa voucher tetap muncul di /balances & punya rincian saldo Rp0
  const inactiveList = await requestJson('/api/vouchers/balances?fiscalYear=2026&activeFilter=INACTIVE', {
    token: hrToken,
  });
  assert.equal(inactiveList.status, 200);
  assert.equal(inactiveList.data.count, 24);
  const firstInactive = inactiveList.data.rows[0];
  assert.equal(firstInactive.is_active, false);
  assert.equal(firstInactive.remaining_balance, 0);

  // Rincian saldo pegawai Non-Aktif tetap dapat dibuka melalui /balance/:employeeId
  const inactiveDetail = await requestJson(`/api/vouchers/balance/${firstInactive.employee_id}`, {
    token: hrToken,
  });
  assert.equal(inactiveDetail.status, 200);
  assert.equal(inactiveDetail.data.employee.is_active, false);
  assert.equal(inactiveDetail.data.current_balance.remaining_balance, 0);
});

test('3. Penambahan Voucher Bulanan (PNS & PPPK = 60rb, Selain Itu = 30rb) + Non-Aktif Dilewati', async () => {
  const monthlyPreview = await requestJson(
    '/api/vouchers/distribute/monthly-preview?fiscalYear=2026&periodMonth=12',
    { token: hrToken }
  );
  assert.equal(monthlyPreview.status, 200);
  assert.equal(monthlyPreview.data.active_pns_pppk, 120);
  assert.equal(monthlyPreview.data.active_other, 81); // 51 PPPK PW + 30 NON ASN
  assert.equal(monthlyPreview.data.inactive_skipped, 24);

  const distRes = await requestJson('/api/vouchers/distribute', {
    method: 'POST',
    token: hrToken,
    body: {
      mode: 'MONTHLY_TIERED',
      fiscal_year: 2026,
      period_month: 12,
      notes: 'Penambahan Bulanan Desember 2026',
    },
  });
  assert.equal(distRes.status, 201);
  assert.equal(distRes.data.recipient_count, 201);
  assert.equal(distRes.data.pns_pppk_count, 120);
  assert.equal(distRes.data.other_count, 81);
  assert.equal(distRes.data.skipped_inactive_count, 24);
  // Total bruto: (120 * 60.000) + (81 * 30.000) = 7.200.000 + 2.430.000 = 9.630.000
  assert.equal(distRes.data.total_gross, 9630000);
  assert.equal(distRes.data.total_tax, 2407500);
  assert.equal(distRes.data.total_net, 7222500);

  // Setyo Mastuti (PNS) harus bertambah +45.000 netto (60.000 - 25%) => 3.308.250 + 45.000 = 3.353.250
  const setyoAfter = await requestJson('/api/vouchers/balance/1?fiscalYear=2026', { token: hrToken });
  assert.equal(setyoAfter.data.current_balance.remaining_balance, 3353250);

  // Nursetyoadi (PPPK PW, id=3) harus bertambah +22.500 netto (30.000 - 25%) => 956.250 + 22.500 = 978.750
  const nurAfter = await requestJson('/api/vouchers/balance/3?fiscalYear=2026', { token: hrToken });
  assert.equal(nurAfter.data.current_balance.remaining_balance, 978750);
});

test('4. Toggle Status Non-Aktifkan Pegawai & Pertahankan Rincian Saldo + Import Excel/Master NIP', async () => {
  // Non-aktifkan Gunaryoko (id=2) secara manual — rincian saldo harus tetap utuh!
  const toggleRes = await requestJson('/api/vouchers/employees/2/status', {
    method: 'PATCH',
    token: hrToken,
    body: { is_active: false, fiscal_year: 2026, reason: 'Cuti / Non-Aktif sementara' },
  });
  assert.equal(toggleRes.status, 200);
  assert.equal(toggleRes.data.is_active, false);

  const gunaryokoDetail = await requestJson('/api/vouchers/balance/2?fiscalYear=2026', { token: hrToken });
  assert.equal(gunaryokoDetail.data.employee.is_active, false);
  assert.ok(gunaryokoDetail.data.current_balance.remaining_balance > 0);

  // Aktifkan kembali Gunaryoko agar bisa diuji lanjut
  await requestJson('/api/vouchers/employees/2/status', {
    method: 'PATCH',
    token: hrToken,
    body: { is_active: true, fiscal_year: 2026 },
  });

  // Preview Excel 3 sheet harus mencocokkan 201 / 201 pegawai yang sudah ter-merge NIP-nya (0 duplikat baru!)
  const sampleExcelPath = path.resolve(
    __dirname,
    '../sample-data/DATA SISA VOUCHER GURU & KARYAWAN.xlsx'
  );
  const previewRes = await uploadFile('/api/vouchers/import-excel/preview', hrToken, sampleExcelPath, {
    fiscal_year: 2026,
  });
  assert.equal(previewRes.status, 200);
  assert.equal(previewRes.data.grand_totals.total_employees, 201);
  assert.equal(previewRes.data.match_summary.existing_employees, 201);
  assert.equal(previewRes.data.match_summary.new_employees, 0);

  // Cek Master NIP CSV merge endpoint
  const sampleNipCsv = path.resolve(__dirname, '../sample-data/DATA MASTER NIP PEGAWAI.csv');
  const mergeNipRes = await uploadFile('/api/vouchers/import-master-nip', hrToken, sampleNipCsv, {
    fiscal_year: 2026,
    deactivate_without_voucher: true,
  });
  assert.equal(mergeNipRes.status, 200);
  assert.equal(mergeNipRes.data.total_processed, 224);

  // Cek Export Excel menghasilkan workbook 4 sheet valid dengan kolom lengkap (225 pegawai termasuk Non-Aktif)
  const exportRes = await fetch(`${baseUrl}/api/vouchers/export-excel?fiscalYear=2026`, {
    headers: { Authorization: `Bearer ${hrToken}` },
  });
  assert.equal(exportRes.status, 200);
  const exportBuf = Buffer.from(await exportRes.arrayBuffer());
  const wb = XLSX.read(exportBuf, { type: 'buffer' });
  assert.deepEqual(wb.SheetNames, ['Ringkasan', 'PNS & PPPK', 'PPPK PW', 'NON ASN']);
});

test('5. Transaksi Kasir Merchant (Validasi Saldo & Pegawai Non-Aktif)', async () => {
  // Pegawai Non-Aktif (misal dari list inactive) harus ditolak transaksi belanjanya
  const inactiveList = await requestJson('/api/vouchers/balances?fiscalYear=2026&activeFilter=INACTIVE', {
    token: hrToken,
  });
  const inactiveId = inactiveList.data.rows[0].employee_id;

  const inactiveRedeem = await requestJson('/api/transactions/redeem', {
    method: 'POST',
    token: merchantToken,
    body: {
      employee_id: inactiveId,
      fiscal_year: 2026,
      merchant_name: 'Minimarket UPJ',
      amount_spent: 10000,
    },
  });
  assert.equal(inactiveRedeem.status, 400);
  assert.match(inactiveRedeem.data.message, /Non-Aktif/i);

  // Nominal melebihi saldo ditolak trigger DB
  const overSpend = await requestJson('/api/transactions/redeem', {
    method: 'POST',
    token: merchantToken,
    body: {
      employee_id: 1,
      fiscal_year: 2026,
      merchant_name: 'Minimarket UPJ',
      amount_spent: 999999999,
    },
  });
  assert.equal(overSpend.status, 400);
  assert.match(overSpend.data.message, /tidak mencukupi/i);

  // Transaksi valid untuk Setyo Mastuti
  const validRedeem = await requestJson('/api/transactions/redeem', {
    method: 'POST',
    token: merchantToken,
    body: {
      employee_id: 1,
      fiscal_year: 2026,
      merchant_name: 'Koperasi Sekolah UPJ',
      amount_spent: 50000,
      notes: 'Belanja kertas & ATK',
    },
  });
  assert.equal(validRedeem.status, 201);
  assert.ok(validRedeem.data.receipt.reference_code.startsWith('UPJ-'));
  assert.equal(
    validRedeem.data.receipt.balance_before - 50000,
    validRedeem.data.receipt.balance_after
  );
});

test('6. Reset Tahunan (Cut-Off 2026 -> 2027 ke Rp0) untuk Semua Pegawai (Aktif & Non-Aktif)', async () => {
  const resetRes = await requestJson('/api/vouchers/yearly-reset', {
    method: 'POST',
    token: hrToken,
    body: { closing_year: 2026, new_year: 2027 },
  });
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.data.reset_accounts, 225);
  assert.equal(resetRes.data.new_year_accounts, 225);

  const bal2026 = await requestJson('/api/vouchers/balance/1?fiscalYear=2026', { token: hrToken });
  assert.equal(bal2026.data.current_balance.status, 'EXPIRED_RESET');
  assert.equal(bal2026.data.current_balance.remaining_balance, 0);

  const bal2027 = await requestJson('/api/vouchers/balance/1?fiscalYear=2027', { token: hrToken });
  assert.equal(bal2027.data.current_balance.status, 'ACTIVE');
  assert.equal(bal2027.data.current_balance.remaining_balance, 0);

  // Distribusi bulanan baru di 2027 berjalan normal pada 201 pegawai aktif saja
  const dist2027 = await requestJson('/api/vouchers/distribute', {
    method: 'POST',
    token: hrToken,
    body: {
      mode: 'MONTHLY_TIERED',
      fiscal_year: 2027,
      period_month: 1,
    },
  });
  assert.equal(dist2027.status, 201);
  assert.equal(dist2027.data.recipient_count, 201);
  assert.equal(dist2027.data.skipped_inactive_count, 24);
});
