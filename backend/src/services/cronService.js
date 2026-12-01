const cron = require('node-cron');
const { withTransaction, query } = require('../config/db');

let yearlyResetTask = null;

function getJakartaCurrentYear() {
  const nowStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
  }).format(new Date());
  return Number(nowStr);
}

/**
 * Eksekusi Stored Procedure sp_yearly_voucher_reset(p_closing_year, p_new_year)
 */
async function executeYearlyReset(closingYear, newYear) {
  return withTransaction(async (client) => {
    const beforeRes = await client.query(
      `SELECT
         COUNT(*)::INT AS active_accounts,
         COALESCE(SUM(remaining_balance), 0) AS total_expiring
       FROM voucher_balances
       WHERE fiscal_year = $1 AND status = 'ACTIVE'`,
      [closingYear]
    );

    const beforeStats = beforeRes.rows[0];

    await client.query('CALL sp_yearly_voucher_reset($1, $2)', [closingYear, newYear]);

    const afterRes = await client.query(
      `SELECT COUNT(*)::INT AS initialized_accounts
       FROM voucher_balances
       WHERE fiscal_year = $1`,
      [newYear]
    );

    return {
      closing_year: closingYear,
      new_year: newYear,
      reset_accounts: beforeStats.active_accounts,
      total_expired_amount: Number(beforeStats.total_expiring),
      new_year_accounts: afterRes.rows[0].initialized_accounts,
    };
  });
}

/**
 * Menjalankan cron reset akhir tahun setiap 1 Januari pukul 00:01 WIB (Asia/Jakarta).
 */
function startCronJobs() {
  if (yearlyResetTask) return yearlyResetTask;

  // Ekspresi cron: menit 1, jam 0, tanggal 1, bulan 1 (1 Januari 00:01 WIB)
  yearlyResetTask = cron.schedule(
    '1 0 1 1 *',
    async () => {
      const currentYear = getJakartaCurrentYear();
      console.log(`[Cron Yearly Reset] Memeriksa tahun anggaran aktif sebelum ${currentYear}...`);

      try {
        const activeYearsRes = await query(
          `SELECT DISTINCT fiscal_year
           FROM voucher_balances
           WHERE status = 'ACTIVE' AND fiscal_year < $1
           ORDER BY fiscal_year ASC`,
          [currentYear]
        );

        for (const row of activeYearsRes.rows) {
          const result = await executeYearlyReset(row.fiscal_year, currentYear);
          console.log('[Cron Yearly Reset] Berhasil reset:', result);
        }
      } catch (err) {
        console.error('[Cron Yearly Reset] Error:', err.message);
      }
    },
    {
      timezone: 'Asia/Jakarta',
    }
  );

  console.log('[Cron] Penjadwalan reset tahunan aktif: setiap 1 Januari pukul 00:01 WIB (Asia/Jakarta).');
  return yearlyResetTask;
}

function stopCronJobs() {
  if (yearlyResetTask) {
    yearlyResetTask.stop();
    yearlyResetTask = null;
  }
}

module.exports = {
  getJakartaCurrentYear,
  executeYearlyReset,
  startCronJobs,
  stopCronJobs,
};
