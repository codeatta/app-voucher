const express = require('express');
const { query } = require('../config/db');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const {
  resolveActiveFiscalYear,
  getAvailableFiscalYears,
  getTaxConfigForYear,
} = require('../services/voucherService');
const { CATEGORY_LABELS } = require('../services/excelService');

const router = express.Router();

/**
 * GET /api/dashboard/summary
 * Khusus HR_FINANCE: Statistik total bruto, total potongan pajak 25%,
 * total terpakai, sisa saldo, jumlah pegawai Aktif & Non-Aktif,
 * serta estimasi anggaran bulanan (Rp60.000 PNS & PPPK, Rp30.000 lainnya).
 */
router.get('/summary', authenticateToken, requireRoles('HR_FINANCE'), async (req, res, next) => {
  try {
    const fiscalYear = await resolveActiveFiscalYear(req.query.fiscalYear);
    const availableYears = await getAvailableFiscalYears();
    const taxConfig = await getTaxConfigForYear(fiscalYear);

    const categoryQuery = await query(
      `SELECT
         e.employment_status,
         COUNT(e.id)::INT AS employee_count,
         COUNT(e.id) FILTER (WHERE e.is_active = TRUE)::INT AS active_employees_count,
         COUNT(e.id) FILTER (WHERE e.is_active = FALSE)::INT AS inactive_employees_count,
         COUNT(vb.id) FILTER (WHERE COALESCE(vb.remaining_balance, 0) > 0)::INT AS active_holders_count,
         COALESCE(SUM(e.monthly_voucher_amount) FILTER (WHERE e.is_active = TRUE), 0) AS monthly_budget_estimate,
         COALESCE(SUM(vb.total_gross), 0) AS total_gross,
         COALESCE(SUM(vb.total_tax), 0) AS total_tax,
         COALESCE(SUM(vb.total_net_allocated), 0) AS total_net_allocated,
         COALESCE(SUM(vb.total_used), 0) AS total_used,
         COALESCE(SUM(vb.remaining_balance), 0) AS remaining_balance,
         COALESCE(SUM(vb.expired_amount), 0) AS expired_amount
       FROM employees e
       LEFT JOIN voucher_balances vb
         ON vb.employee_id = e.id AND vb.fiscal_year = $1
       GROUP BY e.employment_status`,
      [fiscalYear]
    );

    const statusOrder = ['PNS_PPPK', 'PPPK_PW', 'NON_ASN'];
    const rowMap = new Map(categoryQuery.rows.map((r) => [r.employment_status, r]));

    const categories = statusOrder.map((status) => {
      const row = rowMap.get(status);
      return {
        employment_status: status,
        label: CATEGORY_LABELS[status],
        monthly_rate: status === 'PNS_PPPK' ? 60000 : 30000,
        employee_count: Number(row?.employee_count || 0),
        active_employees_count: Number(row?.active_employees_count || 0),
        inactive_employees_count: Number(row?.inactive_employees_count || 0),
        active_holders_count: Number(row?.active_holders_count || 0),
        monthly_budget_estimate: Number(row?.monthly_budget_estimate || 0),
        total_gross: Number(row?.total_gross || 0),
        total_tax: Number(row?.total_tax || 0),
        total_net_allocated: Number(row?.total_net_allocated || 0),
        total_used: Number(row?.total_used || 0),
        remaining_balance: Number(row?.remaining_balance || 0),
        expired_amount: Number(row?.expired_amount || 0),
      };
    });

    const totals = categories.reduce(
      (acc, c) => ({
        employee_count: acc.employee_count + c.employee_count,
        active_employees_count: acc.active_employees_count + c.active_employees_count,
        inactive_employees_count: acc.inactive_employees_count + c.inactive_employees_count,
        active_holders_count: acc.active_holders_count + c.active_holders_count,
        monthly_budget_estimate: Math.round((acc.monthly_budget_estimate + c.monthly_budget_estimate) * 100) / 100,
        total_gross: Math.round((acc.total_gross + c.total_gross) * 100) / 100,
        total_tax: Math.round((acc.total_tax + c.total_tax) * 100) / 100,
        total_net_allocated: Math.round((acc.total_net_allocated + c.total_net_allocated) * 100) / 100,
        total_used: Math.round((acc.total_used + c.total_used) * 100) / 100,
        remaining_balance: Math.round((acc.remaining_balance + c.remaining_balance) * 100) / 100,
        expired_amount: Math.round((acc.expired_amount + c.expired_amount) * 100) / 100,
      }),
      {
        employee_count: 0,
        active_employees_count: 0,
        inactive_employees_count: 0,
        active_holders_count: 0,
        monthly_budget_estimate: 0,
        total_gross: 0,
        total_tax: 0,
        total_net_allocated: 0,
        total_used: 0,
        remaining_balance: 0,
        expired_amount: 0,
      }
    );

    const statusInfoRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'ACTIVE')::INT AS active_rows,
         COUNT(*) FILTER (WHERE status = 'EXPIRED_RESET')::INT AS expired_rows
       FROM voucher_balances
       WHERE fiscal_year = $1`,
      [fiscalYear]
    );

    const txStatsRes = await query(
      `SELECT COUNT(*)::INT AS total_transactions
       FROM voucher_transactions
       WHERE fiscal_year = $1`,
      [fiscalYear]
    );

    return res.json({
      fiscal_year: fiscalYear,
      available_years: availableYears,
      tax_config: taxConfig,
      year_status:
        Number(statusInfoRes.rows[0]?.expired_rows || 0) > 0 &&
        Number(statusInfoRes.rows[0]?.active_rows || 0) === 0
          ? 'EXPIRED_RESET'
          : 'ACTIVE',
      total_transactions: Number(txStatsRes.rows[0]?.total_transactions || 0),
      totals,
      categories,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
