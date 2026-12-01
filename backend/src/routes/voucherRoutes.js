const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { query, withTransaction } = require('../config/db');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { executeYearlyReset } = require('../services/cronService');
const {
  CATEGORY_LABELS,
  parseVoucherWorkbook,
  parseMasterNipFile,
  buildBalanceReportWorkbook,
} = require('../services/excelService');
const {
  resolveActiveFiscalYear,
  getTaxConfigForYear,
  getEmployeeBalanceDetail,
  annotateExcelPreview,
  commitExcelImport,
  mergeMasterNipEmployees,
  setEmployeeActiveStatus,
  deactivateEmployeesWithoutVoucher,
} = require('../services/voucherService');

const router = express.Router();

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.xlsx' && ext !== '.xls') {
      return cb(new Error('Format file harus Excel (.xlsx atau .xls).'));
    }
    return cb(null, true);
  },
});

const uploadMasterNip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
      return cb(new Error('Format file Master NIP harus .csv, .xlsx, atau .xls.'));
    }
    return cb(null, true);
  },
});

function wrapUpload(multerMiddleware) {
  return (req, res, next) => {
    multerMiddleware(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message || 'Gagal mengunggah file.' });
      }
      return next();
    });
  };
}

/**
 * GET /api/vouchers/balance/:employeeId
 * HR_FINANCE dapat melihat saldo pegawai mana pun (termasuk Non-Aktif); EMPLOYEE hanya miliknya sendiri.
 */
router.get(
  '/balance/:employeeId',
  authenticateToken,
  requireRoles('HR_FINANCE', 'EMPLOYEE'),
  async (req, res, next) => {
    try {
      const targetEmpId = Number(req.params.employeeId);
      if (!Number.isInteger(targetEmpId) || targetEmpId <= 0) {
        return res.status(400).json({ message: 'ID pegawai tidak valid.' });
      }

      if (
        req.user.role === 'EMPLOYEE' &&
        Number(req.user.employee_id) !== targetEmpId
      ) {
        return res.status(403).json({
          message: 'Akses ditolak. Pegawai hanya dapat melihat saldo miliknya sendiri.',
        });
      }

      const detail = await getEmployeeBalanceDetail(targetEmpId, req.query.fiscalYear);
      if (!detail) {
        return res.status(404).json({ message: 'Data pegawai tidak ditemukan.' });
      }

      return res.json(detail);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/balances
 * Khusus HR_FINANCE: Daftar saldo semua pegawai (Aktif & Non-Aktif) dengan pencarian & filter.
 */
router.get(
  '/balances',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
      const statusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const activeFilter = String(req.query.activeFilter || 'ALL').trim().toUpperCase();
      const search = String(req.query.search || '').trim();
      const onlyPositive = req.query.onlyPositive === 'true';

      const conditions = ['1=1'];
      const params = [fiscalYear];

      if (['PNS_PPPK', 'PPPK_PW', 'NON_ASN'].includes(statusFilter)) {
        params.push(statusFilter);
        conditions.push(`e.employment_status = $${params.length}`);
      }

      if (activeFilter === 'ACTIVE') {
        conditions.push('e.is_active = TRUE');
      } else if (activeFilter === 'INACTIVE') {
        conditions.push('e.is_active = FALSE');
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(e.full_name ILIKE $${params.length} OR e.nip ILIKE $${params.length} OR e.department ILIKE $${params.length} OR e.employment_type ILIKE $${params.length})`
        );
      }

      if (onlyPositive) {
        conditions.push('COALESCE(vb.remaining_balance, 0) > 0');
      }

      const sql = `
        SELECT
          e.id AS employee_id,
          e.nip,
          e.full_name,
          e.employment_status,
          e.employment_type,
          e.department,
          e.job_function,
          e.hire_date,
          e.resign_date,
          e.monthly_voucher_amount,
          e.tax_rate,
          e.is_active,
          $1::INT AS fiscal_year,
          COALESCE(vb.total_gross, 0) AS total_gross,
          COALESCE(vb.total_tax, 0) AS total_tax,
          COALESCE(vb.total_net_allocated, 0) AS total_net_allocated,
          COALESCE(vb.total_used, 0) AS total_used,
          COALESCE(vb.remaining_balance, 0) AS remaining_balance,
          COALESCE(vb.expired_amount, 0) AS expired_amount,
          COALESCE(vb.status, 'ACTIVE') AS status,
          vb.updated_at
        FROM employees e
        LEFT JOIN voucher_balances vb
          ON vb.employee_id = e.id AND vb.fiscal_year = $1
        WHERE ${conditions.join(' AND ')}
        ORDER BY
          e.is_active DESC,
          CASE e.employment_status
            WHEN 'PNS_PPPK' THEN 1
            WHEN 'PPPK_PW' THEN 2
            ELSE 3
          END,
          COALESCE(vb.remaining_balance, 0) DESC,
          e.full_name ASC
      `;

      const result = await query(sql, params);
      const rows = result.rows.map((r) => ({
        ...r,
        category_label: CATEGORY_LABELS[r.employment_status] || r.employment_status,
      }));

      return res.json({
        fiscal_year: fiscalYear,
        count: rows.length,
        rows,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/export-excel
 * Khusus HR_FINANCE: Export laporan saldo pegawai (termasuk Non-Aktif) ke file .xlsx 4 sheet.
 */
router.get(
  '/export-excel',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
      const statusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const activeFilter = String(req.query.activeFilter || 'ALL').trim().toUpperCase();
      const search = String(req.query.search || '').trim();

      const conditions = ['1=1'];
      const params = [fiscalYear];

      if (['PNS_PPPK', 'PPPK_PW', 'NON_ASN'].includes(statusFilter)) {
        params.push(statusFilter);
        conditions.push(`e.employment_status = $${params.length}`);
      }

      if (activeFilter === 'ACTIVE') {
        conditions.push('e.is_active = TRUE');
      } else if (activeFilter === 'INACTIVE') {
        conditions.push('e.is_active = FALSE');
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(`(e.full_name ILIKE $${params.length} OR e.nip ILIKE $${params.length})`);
      }

      const result = await query(
        `SELECT
           e.nip,
           e.full_name,
           e.employment_status,
           e.employment_type,
           e.department,
           e.job_function,
           e.monthly_voucher_amount,
           e.is_active,
           COALESCE(vb.total_gross, 0) AS total_gross,
           COALESCE(vb.total_tax, 0) AS total_tax,
           COALESCE(vb.total_net_allocated, 0) AS total_net_allocated,
           COALESCE(vb.total_used, 0) AS total_used,
           COALESCE(vb.remaining_balance, 0) AS remaining_balance,
           COALESCE(vb.expired_amount, 0) AS expired_amount,
           COALESCE(vb.status, 'ACTIVE') AS status
         FROM employees e
         LEFT JOIN voucher_balances vb
           ON vb.employee_id = e.id AND vb.fiscal_year = $1
         WHERE ${conditions.join(' AND ')}
         ORDER BY e.is_active DESC, e.employment_status, COALESCE(vb.remaining_balance, 0) DESC, e.full_name ASC`,
        params
      );

      const buffer = buildBalanceReportWorkbook(result.rows, fiscalYear);
      const filename = `LAPORAN_SALDO_VOUCHER_${fiscalYear}.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(buffer);
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/employees
 * Khusus HR_FINANCE: Daftar pegawai untuk dropdown distribusi & ringkasan status.
 */
router.get(
  '/employees',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const result = await query(
        `SELECT id, nip, full_name, employment_status, employment_type,
                department, job_function, monthly_voucher_amount, tax_rate, is_active
         FROM employees
         ORDER BY is_active DESC, full_name ASC`
      );
      return res.json({
        employees: result.rows.map((e) => ({
          ...e,
          category_label: CATEGORY_LABELS[e.employment_status] || e.employment_status,
        })),
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PATCH /api/vouchers/employees/:employeeId/status
 * Khusus HR_FINANCE: Ubah status pegawai Aktif <-> Non-Aktif dengan tetap mempertahankan rincian saldo.
 */
router.patch(
  '/employees/:employeeId/status',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const empId = Number(req.params.employeeId);
      if (!Number.isInteger(empId) || empId <= 0) {
        return res.status(400).json({ message: 'ID pegawai tidak valid.' });
      }
      if (typeof req.body?.is_active !== 'boolean') {
        return res.status(400).json({ message: 'Field is_active (boolean) wajib disertakan.' });
      }

      const result = await setEmployeeActiveStatus({
        employeeId: empId,
        isActive: req.body.is_active,
        fiscalYear: req.body.fiscal_year,
        reason: req.body.reason,
      });

      return res.json({
        message: `Pegawai ${result.full_name} berhasil diubah menjadi ${
          result.is_active ? 'Aktif' : 'Non-Aktif'
        } (rincian saldo tetap tersimpan).`,
        ...result,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/vouchers/employees/deactivate-no-voucher
 * Khusus HR_FINANCE: Non-aktifkan massal pegawai tanpa voucher / bersaldo Rp0 sambil mempertahankan rincian saldo.
 */
router.post(
  '/employees/deactivate-no-voucher',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const result = await deactivateEmployeesWithoutVoucher({
        fiscalYear: req.body?.fiscal_year,
        includeZeroRemaining: Boolean(req.body?.include_zero_remaining),
      });

      return res.json({
        message: `${result.deactivated_count} pegawai berhasil ditandai Non-Aktif (rincian saldo tetap tercatat).`,
        ...result,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/distribute/monthly-preview
 * Khusus HR_FINANCE: Pratinjau distribusi bulanan bertingkat (PNS & PPPK = 60rb, selain itu = 30rb).
 */
router.get(
  '/distribute/monthly-preview',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
      const periodMonth = req.query.periodMonth ? Number(req.query.periodMonth) : null;

      const countsRes = await query(
        `SELECT
           COUNT(*) FILTER (WHERE is_active = TRUE AND employment_status = 'PNS_PPPK')::INT AS active_pns_pppk,
           COUNT(*) FILTER (WHERE is_active = TRUE AND employment_status IN ('PPPK_PW', 'NON_ASN'))::INT AS active_other,
           COUNT(*) FILTER (WHERE is_active = FALSE)::INT AS inactive_skipped
         FROM employees`
      );

      let existingMonthCount = 0;
      if (periodMonth && Number.isInteger(periodMonth)) {
        const dupRes = await query(
          `SELECT COUNT(*)::INT AS cnt
           FROM voucher_allocations
           WHERE fiscal_year = $1 AND period_month = $2 AND source_type = 'REGULAR'`,
          [fiscalYear, periodMonth]
        );
        existingMonthCount = Number(dupRes.rows[0]?.cnt || 0);
      }

      const counts = countsRes.rows[0];
      return res.json({
        fiscal_year: fiscalYear,
        period_month: periodMonth,
        active_pns_pppk: Number(counts.active_pns_pppk || 0),
        active_other: Number(counts.active_other || 0),
        inactive_skipped: Number(counts.inactive_skipped || 0),
        pns_pppk_rate: 60000,
        other_rate: 30000,
        existing_month_allocations: existingMonthCount,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/vouchers/distribute
 * Khusus HR_FINANCE:
 * - mode: 'MONTHLY_TIERED' -> PNS & PPPK = Rp60.000, selain itu = Rp30.000 (pegawai aktif saja)
 * - mode: 'CATEGORY' -> nominal seragam per kategori pegawai aktif
 * - mode: 'SINGLE' -> distribusi perorangan (hanya pegawai aktif)
 */
router.post(
  '/distribute',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const {
        mode,
        employee_id,
        employment_status,
        fiscal_year,
        period_month,
        gross_amount,
        pns_pppk_amount,
        other_amount,
        tax_percentage,
        notes,
      } = req.body || {};

      const targetMode = mode || (employee_id ? 'SINGLE' : 'CATEGORY');

      const parsedPeriod =
        period_month !== undefined && period_month !== null && period_month !== ''
          ? Number(period_month)
          : null;
      if (parsedPeriod !== null && (!Number.isInteger(parsedPeriod) || parsedPeriod < 1 || parsedPeriod > 12)) {
        return res.status(400).json({ message: 'Bulan periode harus antara 1 sampai 12.' });
      }

      let parsedTaxPct = null;
      if (tax_percentage !== undefined && tax_percentage !== null && tax_percentage !== '') {
        parsedTaxPct = Number(tax_percentage);
        if (!Number.isFinite(parsedTaxPct) || parsedTaxPct < 0 || parsedTaxPct > 100) {
          return res.status(400).json({ message: 'Persentase pajak harus di antara 0 dan 100.' });
        }
      }

      const result = await withTransaction(async (client) => {
        const targetYear = await resolveActiveFiscalYear(fiscal_year, client);
        const yearTaxConfig = await getTaxConfigForYear(targetYear, client);
        const effectiveTaxPct =
          parsedTaxPct !== null ? parsedTaxPct : Number(yearTaxConfig.default_percentage ?? 25);

        await client.query(
          `INSERT INTO tax_configs (fiscal_year, tax_name, default_percentage, deduction_trigger)
           VALUES ($1, $2, $3, 'ON_ISSUE')
           ON CONFLICT (fiscal_year) DO NOTHING`,
          [targetYear, yearTaxConfig.tax_name || 'Operasional & Pajak', effectiveTaxPct]
        );

        // Daftar penerima & nominal bruto masing-masing
        const targets = [];
        let skippedInactiveCount = 0;

        if (targetMode === 'MONTHLY_TIERED') {
          const pnsRate =
            pns_pppk_amount !== undefined && pns_pppk_amount !== null && pns_pppk_amount !== ''
              ? Number(pns_pppk_amount)
              : 60000;
          const otherRate =
            other_amount !== undefined && other_amount !== null && other_amount !== ''
              ? Number(other_amount)
              : 30000;

          if (!Number.isFinite(pnsRate) || pnsRate <= 0 || !Number.isFinite(otherRate) || otherRate <= 0) {
            const err = new Error('Nominal bulanan PNS & PPPK dan non-PNS/PPPK harus lebih dari Rp0.');
            err.status = 400;
            throw err;
          }

          const empRes = await client.query(
            `SELECT id, full_name, employment_status, employment_type, is_active
             FROM employees
             ORDER BY id`
          );

          for (const emp of empRes.rows) {
            if (!emp.is_active) {
              skippedInactiveCount++;
              continue;
            }
            const amountForEmp = emp.employment_status === 'PNS_PPPK' ? pnsRate : otherRate;
            targets.push({ ...emp, gross_for_emp: amountForEmp });
          }

          if (targets.length === 0) {
            const err = new Error('Tidak ada pegawai aktif yang memenuhi syarat distribusi bulanan.');
            err.status = 404;
            throw err;
          }
        } else {
          const numericGross = Number(gross_amount);
          if (!Number.isFinite(numericGross) || numericGross <= 0) {
            const err = new Error('Nominal bruto (gross_amount) harus lebih dari Rp0.');
            err.status = 400;
            throw err;
          }

          if (targetMode === 'SINGLE') {
            const empId = Number(employee_id);
            if (!Number.isInteger(empId) || empId <= 0) {
              const err = new Error('Pilih pegawai yang valid untuk distribusi perorangan.');
              err.status = 400;
              throw err;
            }
            const empRes = await client.query(
              'SELECT id, full_name, employment_status, employment_type, is_active FROM employees WHERE id = $1',
              [empId]
            );
            if (empRes.rows.length === 0) {
              const err = new Error('Pegawai tidak ditemukan.');
              err.status = 404;
              throw err;
            }
            if (!empRes.rows[0].is_active) {
              const err = new Error(
                `Pegawai "${empRes.rows[0].full_name}" berstatus Non-Aktif. Aktifkan terlebih dahulu jika ingin menambah voucher.`
              );
              err.status = 400;
              throw err;
            }
            targets.push({ ...empRes.rows[0], gross_for_emp: numericGross });
          } else {
            const category = String(employment_status || '').trim().toUpperCase();
            if (!['PNS_PPPK', 'PPPK_PW', 'NON_ASN', 'ALL'].includes(category)) {
              const err = new Error(
                'Kategori pegawai harus salah satu dari: PNS_PPPK, PPPK_PW, NON_ASN, atau ALL.'
              );
              err.status = 400;
              throw err;
            }

            const empRes =
              category === 'ALL'
                ? await client.query(
                    'SELECT id, full_name, employment_status, employment_type, is_active FROM employees ORDER BY id'
                  )
                : await client.query(
                    'SELECT id, full_name, employment_status, employment_type, is_active FROM employees WHERE employment_status = $1 ORDER BY id',
                    [category]
                  );

            for (const emp of empRes.rows) {
              if (!emp.is_active) {
                skippedInactiveCount++;
                continue;
              }
              targets.push({ ...emp, gross_for_emp: numericGross });
            }

            if (targets.length === 0) {
              const err = new Error(`Tidak ada pegawai aktif pada kategori ${category}.`);
              err.status = 404;
              throw err;
            }
          }
        }

        let totalGross = 0;
        let totalTax = 0;
        let totalNet = 0;
        let pnsPppkCount = 0;
        let otherCount = 0;
        const allocations = [];

        for (const emp of targets) {
          if (emp.employment_status === 'PNS_PPPK') pnsPppkCount++;
          else otherCount++;

          const defaultNote =
            targetMode === 'MONTHLY_TIERED'
              ? `Penambahan Voucher Bulanan (${emp.employment_status === 'PNS_PPPK' ? 'PNS & PPPK Rp60rb' : 'Non-PNS/PPPK Rp30rb'})`
              : `Distribusi voucher ${targetMode === 'SINGLE' ? 'perorangan' : 'massal'}`;

          const insertRes = await client.query(
            `INSERT INTO voucher_allocations (
               employee_id, fiscal_year, period_month, source_type,
               gross_amount, tax_percentage, notes, created_by
             ) VALUES ($1, $2, $3, 'REGULAR', $4, $5, $6, $7)
             RETURNING id, employee_id, fiscal_year, period_month, gross_amount, tax_percentage, tax_amount, net_amount, created_at`,
            [
              emp.id,
              targetYear,
              parsedPeriod,
              emp.gross_for_emp,
              effectiveTaxPct,
              notes || defaultNote,
              req.user.id,
            ]
          );

          const row = insertRes.rows[0];
          allocations.push({
            ...row,
            full_name: emp.full_name,
            employment_status: emp.employment_status,
          });
          totalGross += Number(row.gross_amount);
          totalTax += Number(row.tax_amount);
          totalNet += Number(row.net_amount);
        }

        return {
          fiscal_year: targetYear,
          mode: targetMode,
          recipient_count: allocations.length,
          pns_pppk_count: pnsPppkCount,
          other_count: otherCount,
          skipped_inactive_count: skippedInactiveCount,
          tax_percentage: effectiveTaxPct,
          total_gross: Math.round(totalGross * 100) / 100,
          total_tax: Math.round(totalTax * 100) / 100,
          total_net: Math.round(totalNet * 100) / 100,
          allocations: allocations.slice(0, 20),
        };
      });

      return res.status(201).json({
        message: `Berhasil mendistribusikan voucher kepada ${result.recipient_count} pegawai aktif${
          result.skipped_inactive_count > 0
            ? ` (${result.skipped_inactive_count} pegawai Non-Aktif dilewati)`
            : ''
        }.`,
        ...result,
      });
    } catch (err) {
      if (err.message && err.message.includes('EXPIRED_RESET')) {
        return res.status(409).json({ message: err.message });
      }
      if (err.status) {
        return res.status(err.status).json({ message: err.message });
      }
      return next(err);
    }
  }
);

/**
 * POST /api/vouchers/import-excel/preview
 * Khusus HR_FINANCE: Preview hasil parsing Excel 3 sheet sebelum disimpan ke database.
 */
router.post(
  '/import-excel/preview',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  wrapUpload(uploadExcel.single('file')),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Silakan unggah file Excel (.xlsx).' });
      }

      const fiscalYear = await resolveActiveFiscalYear(req.body?.fiscal_year);
      const taxConfig = await getTaxConfigForYear(fiscalYear);
      const parsed = parseVoucherWorkbook(req.file.buffer, taxConfig.default_percentage);
      const annotated = await annotateExcelPreview(parsed);

      return res.json({
        filename: req.file.originalname,
        fiscal_year: fiscalYear,
        ...annotated,
      });
    } catch (err) {
      return res.status(400).json({
        message: err.message || 'Gagal mem-parsing file Excel.',
      });
    }
  }
);

/**
 * POST /api/vouchers/import-excel
 * Khusus HR_FINANCE: Unggah & simpan langsung file .xlsx 3 sheet ke database.
 */
router.post(
  '/import-excel',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  wrapUpload(uploadExcel.single('file')),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Silakan unggah file Excel (.xlsx).' });
      }

      const fiscalYear = await resolveActiveFiscalYear(req.body?.fiscal_year);
      const taxConfig = await getTaxConfigForYear(fiscalYear);
      const taxPercentage =
        req.body?.tax_percentage !== undefined && req.body?.tax_percentage !== ''
          ? Number(req.body.tax_percentage)
          : Number(taxConfig.default_percentage ?? 25);

      const parsed = parseVoucherWorkbook(req.file.buffer, taxPercentage);
      const summary = await commitExcelImport({
        parsed,
        fiscalYear,
        notes: req.body?.notes || `Import Excel (${req.file.originalname})`,
        createdBy: req.user.id,
      });

      return res.status(201).json({
        message: `Import berhasil: ${summary.total_rows_processed} pegawai diproses (${summary.created_employees} pegawai baru, ${summary.matched_employees} pegawai cocok).`,
        filename: req.file.originalname,
        sheets_summary: parsed.sheets.map((s) => ({
          sheet_name: s.sheet_name,
          employment_status: s.employment_status,
          category_label: s.category_label,
          row_count: s.row_count,
          totals: s.totals,
          excel_reported_totals: s.excel_reported_totals,
        })),
        warnings: parsed.warnings,
        ...summary,
      });
    } catch (err) {
      if (err.message && err.message.includes('EXPIRED_RESET')) {
        return res.status(409).json({ message: err.message });
      }
      if (err.message && err.message.includes('Tidak ditemukan sheet')) {
        return res.status(400).json({ message: err.message });
      }
      return next(err);
    }
  }
);

/**
 * POST /api/vouchers/import-master-nip
 * Khusus HR_FINANCE: Gabungkan Master NIP (.csv / .xlsx) & tandai pegawai tanpa voucher sebagai Non-Aktif.
 */
router.post(
  '/import-master-nip',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  wrapUpload(uploadMasterNip.single('file')),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'Silakan unggah file Master NIP (.csv / .xlsx).' });
      }

      const masterRows = parseMasterNipFile(req.file.buffer);
      const deactivateWithoutVoucher = req.body?.deactivate_without_voucher !== 'false';
      const result = await mergeMasterNipEmployees({
        masterRows,
        deactivateWithoutVoucher,
        fiscalYear: req.body?.fiscal_year,
      });

      return res.status(200).json({
        message: `Penggabungan Master NIP selesai: ${result.updated_employees} diperbarui, ${result.created_employees} ditambahkan, ${result.deactivated_employees} ditandai Non-Aktif.`,
        filename: req.file.originalname,
        ...result,
      });
    } catch (err) {
      return res.status(400).json({
        message: err.message || 'Gagal memproses file Master NIP.',
      });
    }
  }
);

/**
 * GET /api/vouchers/sample-excel
 * Khusus HR_FINANCE: Unduh file contoh DATA SISA VOUCHER GURU & KARYAWAN.xlsx
 */
router.get(
  '/sample-excel',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  (req, res, next) => {
    try {
      const samplePath = path.resolve(
        __dirname,
        '../../sample-data/DATA SISA VOUCHER GURU & KARYAWAN.xlsx'
      );
      if (!fs.existsSync(samplePath)) {
        return res.status(404).json({ message: 'File contoh Excel tidak ditemukan.' });
      }
      return res.download(samplePath, 'DATA SISA VOUCHER GURU & KARYAWAN.xlsx');
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/sample-master-nip
 * Khusus HR_FINANCE: Unduh file Master NIP CSV contoh.
 */
router.get(
  '/sample-master-nip',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  (req, res, next) => {
    try {
      const samplePath = path.resolve(
        __dirname,
        '../../sample-data/DATA MASTER NIP PEGAWAI.csv'
      );
      if (!fs.existsSync(samplePath)) {
        return res.status(404).json({ message: 'File Master NIP tidak ditemukan.' });
      }
      return res.download(samplePath, 'DATA MASTER NIP PEGAWAI.csv');
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/vouchers/yearly-reset
 * Khusus HR_FINANCE: Eksekusi manual Stored Procedure sp_yearly_voucher_reset
 */
router.post(
  '/yearly-reset',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const defaultClosing = await resolveActiveFiscalYear(req.body?.closing_year);
      const closingYear = Number(defaultClosing);
      const newYear = req.body?.new_year ? Number(req.body.new_year) : closingYear + 1;

      if (!Number.isInteger(closingYear) || !Number.isInteger(newYear) || newYear <= closingYear) {
        return res.status(400).json({
          message: 'Parameter closing_year dan new_year tidak valid (new_year harus > closing_year).',
        });
      }

      const result = await executeYearlyReset(closingYear, newYear);

      return res.json({
        message: `Reset tahunan berhasil dijalankan: Tahun ${closingYear} ditutup (EXPIRED_RESET) dan tahun ${newYear} diinisialisasi mulai Rp0.`,
        ...result,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/audit-logs
 * Khusus HR_FINANCE: Riwayat mutasi saldo (audit log).
 */
router.get(
  '/audit-logs',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = req.query.fiscalYear ? Number(req.query.fiscalYear) : null;
      const actionType = String(req.query.actionType || 'ALL').trim().toUpperCase();
      const search = String(req.query.search || '').trim();
      const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 500);

      const conditions = [];
      const params = [];

      if (fiscalYear) {
        params.push(fiscalYear);
        conditions.push(`al.fiscal_year = $${params.length}`);
      }

      if (actionType && actionType !== 'ALL') {
        params.push(actionType);
        conditions.push(`al.action_type = $${params.length}`);
      }

      if (search) {
        params.push(`%${search}%`);
        conditions.push(
          `(e.full_name ILIKE $${params.length} OR e.nip ILIKE $${params.length} OR al.description ILIKE $${params.length})`
        );
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit);

      const sql = `
        SELECT
          al.id,
          al.employee_id,
          e.nip,
          e.full_name,
          e.employment_status,
          al.fiscal_year,
          al.action_type,
          al.balance_before,
          al.balance_after,
          al.description,
          al.logged_at
        FROM voucher_audit_logs al
        JOIN employees e ON e.id = al.employee_id
        ${whereClause}
        ORDER BY al.logged_at DESC, al.id DESC
        LIMIT $${params.length}
      `;

      const result = await query(sql, params);
      return res.json({
        count: result.rows.length,
        logs: result.rows,
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/vouchers/tax-config & PUT /api/vouchers/tax-config
 * Khusus HR_FINANCE: Lihat & ubah persentase pajak per tahun anggaran.
 */
router.get(
  '/tax-config',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
      const config = await getTaxConfigForYear(fiscalYear);
      return res.json({ config });
    } catch (err) {
      return next(err);
    }
  }
);

router.put(
  '/tax-config',
  authenticateToken,
  requireRoles('HR_FINANCE'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.body?.fiscal_year);
      const pct = Number(req.body?.default_percentage);
      const taxName = String(req.body?.tax_name || 'Operasional & Pajak').trim();

      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        return res.status(400).json({ message: 'Persentase pajak harus di antara 0 dan 100.' });
      }

      const resConfig = await query(
        `INSERT INTO tax_configs (fiscal_year, tax_name, default_percentage, deduction_trigger, updated_at)
         VALUES ($1, $2, $3, 'ON_ISSUE', NOW())
         ON CONFLICT (fiscal_year) DO UPDATE SET
           tax_name = EXCLUDED.tax_name,
           default_percentage = EXCLUDED.default_percentage,
           updated_at = NOW()
         RETURNING fiscal_year, tax_name, default_percentage, deduction_trigger`,
        [fiscalYear, taxName, pct]
      );

      return res.json({
        message: `Konfigurasi pajak tahun ${fiscalYear} berhasil diperbarui (${pct}%).`,
        config: resConfig.rows[0],
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
