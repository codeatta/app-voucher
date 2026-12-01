const crypto = require('crypto');
const express = require('express');
const { query, withTransaction } = require('../config/db');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { resolveActiveFiscalYear } = require('../services/voucherService');
const { CATEGORY_LABELS } = require('../services/excelService');

const router = express.Router();

function generateReferenceCode() {
  const now = new Date();
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `UPJ-${ymd}-${rand}`;
}

/**
 * GET /api/transactions/employees
 * Khusus MERCHANT: Pencarian pegawai (termasuk status Aktif / Non-Aktif) dan cek sisa saldo aktif.
 */
router.get(
  '/employees',
  authenticateToken,
  requireRoles('MERCHANT'),
  async (req, res, next) => {
    try {
      const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
      const search = String(req.query.search || '').trim();

      const params = [fiscalYear];
      let searchClause = '';
      if (search) {
        params.push(`%${search}%`);
        searchClause = `WHERE (e.full_name ILIKE $2 OR e.nip ILIKE $2 OR e.department ILIKE $2)`;
      }

      const result = await query(
        `SELECT
           e.id AS employee_id,
           e.nip,
           e.full_name,
           e.employment_status,
           e.employment_type,
           e.department,
           e.is_active,
           $1::INT AS fiscal_year,
           COALESCE(vb.remaining_balance, 0) AS remaining_balance,
           COALESCE(vb.total_used, 0) AS total_used,
           COALESCE(vb.status, 'ACTIVE') AS balance_status
         FROM employees e
         LEFT JOIN voucher_balances vb
           ON vb.employee_id = e.id AND vb.fiscal_year = $1
         ${searchClause}
         ORDER BY e.is_active DESC, COALESCE(vb.remaining_balance, 0) DESC, e.full_name ASC
         LIMIT 50`,
        params
      );

      return res.json({
        fiscal_year: fiscalYear,
        employees: result.rows.map((r) => ({
          ...r,
          category_label: CATEGORY_LABELS[r.employment_status] || r.employment_status,
        })),
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/transactions/history
 * Khusus MERCHANT: Riwayat transaksi belanja terbaru untuk cetak ulang struk.
 */
router.get(
  '/history',
  authenticateToken,
  requireRoles('MERCHANT'),
  async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 25), 1), 100);
      const result = await query(
        `SELECT
           vt.id,
           vt.employee_id,
           e.nip,
           e.full_name,
           e.employment_status,
           vt.fiscal_year,
           vt.reference_code,
           vt.merchant_name,
           vt.amount_spent,
           vt.notes,
           vt.transaction_date,
           COALESCE(vb.remaining_balance, 0) AS current_remaining_balance
         FROM voucher_transactions vt
         JOIN employees e ON e.id = vt.employee_id
         LEFT JOIN voucher_balances vb
           ON vb.employee_id = vt.employee_id AND vb.fiscal_year = vt.fiscal_year
         ORDER BY vt.transaction_date DESC, vt.id DESC
         LIMIT $1`,
        [limit]
      );

      return res.json({
        transactions: result.rows.map((r) => ({
          ...r,
          category_label: CATEGORY_LABELS[r.employment_status] || r.employment_status,
        })),
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * POST /api/transactions/redeem
 * Khusus MERCHANT: Input transaksi belanja voucher oleh kasir / Unit Produksi (UPJ).
 */
router.post(
  '/redeem',
  authenticateToken,
  requireRoles('MERCHANT'),
  async (req, res, next) => {
    try {
      const { employee_id, amount_spent, merchant_name, notes, fiscal_year } = req.body || {};

      const empId = Number(employee_id);
      const amount = Number(amount_spent);
      const merchant = String(merchant_name || 'Unit Produksi & Jasa (UPJ)').trim();

      if (!Number.isInteger(empId) || empId <= 0) {
        return res.status(400).json({ message: 'Pegawai wajib dipilih.' });
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ message: 'Nominal belanja harus lebih dari Rp0.' });
      }

      const receipt = await withTransaction(async (client) => {
        const targetYear = await resolveActiveFiscalYear(fiscal_year, client);

        const empRes = await client.query(
          `SELECT e.id, e.nip, e.full_name, e.employment_status, e.department, e.is_active,
                  COALESCE(vb.remaining_balance, 0) AS balance_before
           FROM employees e
           LEFT JOIN voucher_balances vb
             ON vb.employee_id = e.id AND vb.fiscal_year = $2
           WHERE e.id = $1`,
          [empId, targetYear]
        );

        if (empRes.rows.length === 0) {
          const err = new Error('Pegawai tidak ditemukan.');
          err.status = 404;
          throw err;
        }

        const emp = empRes.rows[0];
        if (!emp.is_active) {
          const err = new Error(
            `Pegawai "${emp.full_name}" berstatus Non-Aktif dan tidak dapat bertransaksi voucher.`
          );
          err.status = 400;
          throw err;
        }

        const referenceCode = generateReferenceCode();

        const txRes = await client.query(
          `INSERT INTO voucher_transactions (
             employee_id, fiscal_year, reference_code, merchant_name,
             amount_spent, notes, cashier_user_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, employee_id, fiscal_year, reference_code, merchant_name, amount_spent, notes, transaction_date`,
          [empId, targetYear, referenceCode, merchant, amount, notes || null, req.user.id]
        );

        const balAfterRes = await client.query(
          `SELECT remaining_balance, total_used
           FROM voucher_balances
           WHERE employee_id = $1 AND fiscal_year = $2`,
          [empId, targetYear]
        );

        const balAfter = balAfterRes.rows[0];

        return {
          ...txRes.rows[0],
          employee_name: emp.full_name,
          nip: emp.nip,
          employment_status: emp.employment_status,
          category_label: CATEGORY_LABELS[emp.employment_status] || emp.employment_status,
          department: emp.department,
          cashier_username: req.user.username,
          balance_before: Number(emp.balance_before),
          balance_after: Number(balAfter?.remaining_balance ?? 0),
          total_used_year: Number(balAfter?.total_used ?? amount),
        };
      });

      return res.status(201).json({
        message: 'Transaksi belanja voucher berhasil dicatat.',
        receipt,
      });
    } catch (err) {
      if (
        err.message &&
        (err.message.includes('Saldo voucher tidak mencukupi') ||
          err.message.includes('belum tersedia') ||
          err.message.includes('sudah ditutup') ||
          err.message.includes('harus lebih dari'))
      ) {
        return res.status(400).json({ message: err.message });
      }
      if (err.status) {
        return res.status(err.status).json({ message: err.message });
      }
      return next(err);
    }
  }
);

module.exports = router;
