const { query, withTransaction } = require('../config/db');
const { getJakartaCurrentYear } = require('./cronService');
const {
  CATEGORY_LABELS,
  findBestEmployeeMatch,
  normalizeWhitespace,
} = require('./excelService');

async function resolveActiveFiscalYear(requestedYear, db = { query }) {
  if (requestedYear !== undefined && requestedYear !== null && String(requestedYear).trim() !== '') {
    const parsed = Number(requestedYear);
    if (Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100) {
      return parsed;
    }
  }

  const activeRes = await db.query(
    `SELECT MAX(fiscal_year) AS active_year
     FROM voucher_balances
     WHERE status = 'ACTIVE'`
  );
  if (activeRes.rows[0] && activeRes.rows[0].active_year) {
    return Number(activeRes.rows[0].active_year);
  }

  return getJakartaCurrentYear();
}

async function getAvailableFiscalYears(db = { query }) {
  const res = await db.query(
    `SELECT DISTINCT fiscal_year FROM (
       SELECT fiscal_year FROM voucher_balances
       UNION
       SELECT fiscal_year FROM tax_configs
     ) AS years
     ORDER BY fiscal_year DESC`
  );
  const years = res.rows.map((r) => Number(r.fiscal_year));
  const current = getJakartaCurrentYear();
  if (!years.includes(current)) {
    years.unshift(current);
  }
  return years;
}

async function getTaxConfigForYear(fiscalYear, db = { query }) {
  const res = await db.query(
    `SELECT fiscal_year, tax_name, default_percentage, deduction_trigger
     FROM tax_configs
     WHERE fiscal_year = $1`,
    [fiscalYear]
  );

  if (res.rows.length > 0) {
    return res.rows[0];
  }

  return {
    fiscal_year: fiscalYear,
    tax_name: 'Operasional & Pajak',
    default_percentage: 25.0,
    deduction_trigger: 'ON_ISSUE',
  };
}

async function getEmployeeBalanceDetail(employeeId, requestedYear) {
  const empRes = await query(
    `SELECT id, nip, full_name, employment_status, employment_type,
            department, job_function, hire_date, resign_date,
            monthly_voucher_amount, npwp, tax_rate, is_active
     FROM employees
     WHERE id = $1`,
    [employeeId]
  );

  if (empRes.rows.length === 0) {
    return null;
  }

  const employee = empRes.rows[0];
  const activeFiscalYear = await resolveActiveFiscalYear(requestedYear);
  const taxConfig = await getTaxConfigForYear(activeFiscalYear);

  const currentBalRes = await query(
    `SELECT id, employee_id, fiscal_year, total_gross, total_tax,
            total_net_allocated, total_used, remaining_balance, expired_amount,
            status, updated_at
     FROM voucher_balances
     WHERE employee_id = $1 AND fiscal_year = $2`,
    [employeeId, activeFiscalYear]
  );

  const currentBalance = currentBalRes.rows[0] || {
    employee_id: employee.id,
    fiscal_year: activeFiscalYear,
    total_gross: 0,
    total_tax: 0,
    total_net_allocated: 0,
    total_used: 0,
    remaining_balance: 0,
    expired_amount: 0,
    status: 'ACTIVE',
    updated_at: null,
  };

  const allocationsRes = await query(
    `SELECT id, fiscal_year, period_month, source_type, gross_amount,
            tax_percentage, tax_amount, net_amount, notes, created_at
     FROM voucher_allocations
     WHERE employee_id = $1 AND fiscal_year = $2
     ORDER BY created_at DESC, id DESC`,
    [employeeId, activeFiscalYear]
  );

  const transactionsRes = await query(
    `SELECT vt.id, vt.fiscal_year, vt.reference_code, vt.merchant_name,
            vt.amount_spent, vt.notes, vt.transaction_date, u.username AS cashier_username
     FROM voucher_transactions vt
     LEFT JOIN users u ON u.id = vt.cashier_user_id
     WHERE vt.employee_id = $1 AND vt.fiscal_year = $2
     ORDER BY vt.transaction_date DESC, vt.id DESC`,
    [employeeId, activeFiscalYear]
  );

  const historicalBalancesRes = await query(
    `SELECT id, fiscal_year, total_gross, total_tax, total_net_allocated,
            total_used, remaining_balance, expired_amount, status, updated_at
     FROM voucher_balances
     WHERE employee_id = $1 AND fiscal_year <> $2
     ORDER BY fiscal_year DESC`,
    [employeeId, activeFiscalYear]
  );

  const recentAuditRes = await query(
    `SELECT id, fiscal_year, action_type, balance_before, balance_after, description, logged_at
     FROM voucher_audit_logs
     WHERE employee_id = $1
     ORDER BY logged_at DESC, id DESC
     LIMIT 30`,
    [employeeId]
  );

  return {
    employee: {
      ...employee,
      category_label: CATEGORY_LABELS[employee.employment_status] || employee.employment_status,
    },
    fiscal_year: activeFiscalYear,
    tax_config: taxConfig,
    current_balance: currentBalance,
    allocations: allocationsRes.rows,
    transactions: transactionsRes.rows,
    historical_years: historicalBalancesRes.rows,
    audit_logs: recentAuditRes.rows,
  };
}

function buildNipGenerator(existingNips, fiscalYear) {
  const prefixMap = {
    PNS_PPPK: 'PNS',
    PPPK_PW: 'PW',
    NON_ASN: 'NA',
  };
  const counters = {
    PNS_PPPK: 1,
    PPPK_PW: 1,
    NON_ASN: 1,
  };

  return (status, excelNo) => {
    const prefix = prefixMap[status] || 'EMP';
    const suffixNum =
      excelNo && /^\d+$/.test(String(excelNo).trim()) ? String(excelNo).trim().padStart(4, '0') : null;

    if (suffixNum) {
      const candidate = `MIG-${prefix}-${fiscalYear}-${suffixNum}`;
      if (!existingNips.has(candidate)) {
        existingNips.add(candidate);
        return candidate;
      }
    }

    while (true) {
      const seq = String(counters[status]++).padStart(4, '0');
      const candidate = `MIG-${prefix}-${fiscalYear}-${seq}`;
      if (!existingNips.has(candidate)) {
        existingNips.add(candidate);
        return candidate;
      }
    }
  };
}

async function annotateExcelPreview(parsed) {
  const empRes = await query('SELECT id, nip, full_name, employment_status, is_active FROM employees');
  const existingEmployees = empRes.rows;

  let matchedCount = 0;
  let newCount = 0;

  const annotatedSheets = parsed.sheets.map((sheet) => ({
    ...sheet,
    rows: sheet.rows.map((row) => {
      const existing = findBestEmployeeMatch(row.full_name, row.employment_status, existingEmployees);
      if (existing) {
        matchedCount++;
      } else {
        newCount++;
      }

      return {
        ...row,
        match_status: existing ? 'EXISTING' : 'NEW',
        matched_employee_id: existing ? existing.id : null,
        matched_nip: existing ? existing.nip : null,
        matched_is_active: existing ? existing.is_active : true,
      };
    }),
  }));

  return {
    ...parsed,
    sheets: annotatedSheets,
    match_summary: {
      existing_employees: matchedCount,
      new_employees: newCount,
    },
  };
}

async function commitExcelImport({ parsed, fiscalYear, notes, createdBy }) {
  return withTransaction(async (client) => {
    const targetYear = await resolveActiveFiscalYear(fiscalYear, client);
    const taxConfig = await getTaxConfigForYear(targetYear, client);
    const taxPercentage = Number(parsed.tax_percentage ?? taxConfig.default_percentage ?? 25);

    await client.query(
      `INSERT INTO tax_configs (fiscal_year, tax_name, default_percentage, deduction_trigger)
       VALUES ($1, $2, $3, 'ON_ISSUE')
       ON CONFLICT (fiscal_year) DO NOTHING`,
      [targetYear, taxConfig.tax_name || 'Operasional & Pajak', taxPercentage]
    );

    const existingEmpRes = await client.query(
      'SELECT id, nip, full_name, employment_status, is_active FROM employees'
    );
    const existingEmployees = existingEmpRes.rows;
    const existingNips = new Set(existingEmployees.map((e) => e.nip));
    const generateNip = buildNipGenerator(existingNips, targetYear);

    let createdEmployees = 0;
    let matchedEmployees = 0;
    let allocationsInserted = 0;
    let zeroBalanceInitialized = 0;
    let totalGrossImported = 0;
    let totalTaxImported = 0;
    let totalNetImported = 0;

    for (const row of parsed.rows) {
      let employee = findBestEmployeeMatch(row.full_name, row.employment_status, existingEmployees);

      if (!employee) {
        const generatedNip = generateNip(row.employment_status, row.excel_no);
        const empType = row.employment_status === 'PNS_PPPK' ? 'PPPK' : 'PTT';
        const deptLabel =
          row.employment_status === 'PNS_PPPK'
            ? 'Guru'
            : row.employment_status === 'PPPK_PW'
            ? 'PPPK Paruh Waktu'
            : 'Tenaga Non ASN';

        const insertedEmp = await client.query(
          `INSERT INTO employees (
             nip, full_name, employment_status, employment_type,
             department, job_function, tax_rate, is_active
           )
           VALUES ($1, $2, $3, $4, $5, $5, $6, TRUE)
           RETURNING id, nip, full_name, employment_status, is_active`,
          [generatedNip, normalizeWhitespace(row.full_name), row.employment_status, empType, deptLabel, taxPercentage]
        );

        employee = insertedEmp.rows[0];
        existingEmployees.push(employee);
        createdEmployees++;
      } else {
        matchedEmployees++;
        // Pastikan kategori voucher di master sesuai dengan sheet (mis. PPPK_PW vs NON_ASN)
        if (employee.employment_status !== row.employment_status) {
          await client.query(
            'UPDATE employees SET employment_status = $1, updated_at = NOW() WHERE id = $2',
            [row.employment_status, employee.id]
          );
          employee.employment_status = row.employment_status;
        }
      }

      if (row.gross_amount > 0) {
        const rowNote = [
          notes || 'Migrasi Saldo Awal Excel',
          `Sheet: ${row.sheet_name}`,
          row.excel_no ? `No: ${row.excel_no}` : null,
        ]
          .filter(Boolean)
          .join(' | ');

        const allocRes = await client.query(
          `INSERT INTO voucher_allocations (
             employee_id, fiscal_year, period_month, source_type,
             gross_amount, tax_percentage, notes, created_by
           ) VALUES ($1, $2, NULL, 'HISTORICAL_IMPORT', $3, $4, $5, $6)
           RETURNING gross_amount, tax_amount, net_amount`,
          [employee.id, targetYear, row.gross_amount, taxPercentage, rowNote, createdBy || null]
        );

        const inserted = allocRes.rows[0];
        allocationsInserted++;
        totalGrossImported += Number(inserted.gross_amount);
        totalTaxImported += Number(inserted.tax_amount);
        totalNetImported += Number(inserted.net_amount);
      } else {
        await client.query(
          `INSERT INTO voucher_balances (
             employee_id, fiscal_year, total_gross, total_tax,
             total_net_allocated, total_used, remaining_balance, expired_amount, status, updated_at
           ) VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW())
           ON CONFLICT (employee_id, fiscal_year) DO NOTHING`,
          [employee.id, targetYear]
        );
        zeroBalanceInitialized++;
      }
    }

    return {
      fiscal_year: targetYear,
      tax_percentage: taxPercentage,
      total_rows_processed: parsed.rows.length,
      created_employees: createdEmployees,
      matched_employees: matchedEmployees,
      allocations_inserted: allocationsInserted,
      zero_balance_initialized: zeroBalanceInitialized,
      total_gross_imported: Math.round(totalGrossImported * 100) / 100,
      total_tax_imported: Math.round(totalTaxImported * 100) / 100,
      total_net_imported: Math.round(totalNetImported * 100) / 100,
    };
  });
}

async function mergeMasterNipEmployees({ masterRows, deactivateWithoutVoucher = true, fiscalYear }) {
  return withTransaction(async (client) => {
    const targetYear = await resolveActiveFiscalYear(fiscalYear, client);
    const existingRes = await client.query(
      `SELECT e.id, e.nip, e.full_name, e.employment_status, e.is_active,
              COALESCE(vb.total_gross, 0) AS total_gross,
              COALESCE(vb.remaining_balance, 0) AS remaining_balance
       FROM employees e
       LEFT JOIN voucher_balances vb ON vb.employee_id = e.id AND vb.fiscal_year = $1`,
      [targetYear]
    );
    const existingEmployees = existingRes.rows;

    let updatedCount = 0;
    let createdCount = 0;
    let deactivatedCount = 0;

    for (const row of masterRows) {
      let existing = existingEmployees.find((e) => e.nip === row.nip);
      if (!existing) {
        existing = findBestEmployeeMatch(row.full_name, row.default_employment_status, existingEmployees);
      }

      if (existing) {
        const shouldBeInactive =
          Boolean(row.resign_date) ||
          (deactivateWithoutVoucher && Number(existing.total_gross || 0) === 0);

        const nextActive = shouldBeInactive ? false : existing.is_active;

        await client.query(
          `UPDATE employees
           SET nip = $1,
               full_name = $2,
               employment_type = $3,
               department = $4,
               job_function = $4,
               hire_date = COALESCE($5::DATE, hire_date),
               resign_date = $6::DATE,
               is_active = $7,
               updated_at = NOW()
           WHERE id = $8`,
          [
            row.nip,
            row.full_name,
            row.employment_type,
            row.job_function,
            row.hire_date,
            row.resign_date,
            nextActive,
            existing.id,
          ]
        );

        await client.query(
          `INSERT INTO voucher_balances (
             employee_id, fiscal_year, total_gross, total_tax,
             total_net_allocated, total_used, remaining_balance, expired_amount, status, updated_at
           ) VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW())
           ON CONFLICT (employee_id, fiscal_year) DO NOTHING`,
          [existing.id, targetYear]
        );

        if (existing.is_active && !nextActive) {
          deactivatedCount++;
        }
        updatedCount++;
      } else {
        const isActive = !row.resign_date && !deactivateWithoutVoucher;
        const inserted = await client.query(
          `INSERT INTO employees (
             nip, full_name, employment_status, employment_type,
             department, job_function, hire_date, resign_date, tax_rate, is_active
           ) VALUES ($1, $2, $3, $4, $5, $5, $6::DATE, $7::DATE, 25.00, $8)
           RETURNING id, nip, full_name, employment_status, is_active`,
          [
            row.nip,
            row.full_name,
            row.default_employment_status,
            row.employment_type,
            row.job_function,
            row.hire_date,
            row.resign_date,
            isActive,
          ]
        );

        const newEmp = inserted.rows[0];
        existingEmployees.push({ ...newEmp, total_gross: 0, remaining_balance: 0 });

        await client.query(
          `INSERT INTO voucher_balances (
             employee_id, fiscal_year, total_gross, total_tax,
             total_net_allocated, total_used, remaining_balance, expired_amount, status, updated_at
           ) VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW())
           ON CONFLICT (employee_id, fiscal_year) DO NOTHING`,
          [newEmp.id, targetYear]
        );

        if (!isActive) {
          deactivatedCount++;
          await client.query(
            `INSERT INTO voucher_audit_logs (
               employee_id, fiscal_year, action_type, balance_before, balance_after, description
             ) VALUES ($1, $2, 'STATUS_NON_AKTIF', 0, 0, $3)`,
            [
              newEmp.id,
              targetYear,
              row.resign_date
                ? `Import NIP Master: Non-Aktif (berhenti kerja ${row.resign_date}) dengan rincian saldo Rp0`
                : 'Import NIP Master: Pegawai tanpa voucher ditandai Non-Aktif dengan rincian saldo Rp0',
            ]
          );
        }
        createdCount++;
      }
    }

    return {
      fiscal_year: targetYear,
      total_processed: masterRows.length,
      updated_employees: updatedCount,
      created_employees: createdCount,
      deactivated_employees: deactivatedCount,
    };
  });
}

async function setEmployeeActiveStatus({ employeeId, isActive, fiscalYear, reason }) {
  return withTransaction(async (client) => {
    const targetYear = await resolveActiveFiscalYear(fiscalYear, client);
    const empRes = await client.query(
      'SELECT id, nip, full_name, is_active FROM employees WHERE id = $1 FOR UPDATE',
      [employeeId]
    );
    if (empRes.rows.length === 0) {
      const err = new Error('Pegawai tidak ditemukan.');
      err.status = 404;
      throw err;
    }

    const emp = empRes.rows[0];

    await client.query(
      'UPDATE employees SET is_active = $1, updated_at = NOW() WHERE id = $2',
      [Boolean(isActive), employeeId]
    );

    await client.query(
      `INSERT INTO voucher_balances (
         employee_id, fiscal_year, total_gross, total_tax,
         total_net_allocated, total_used, remaining_balance, expired_amount, status, updated_at
       ) VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW())
       ON CONFLICT (employee_id, fiscal_year) DO NOTHING`,
      [employeeId, targetYear]
    );

    const balRes = await client.query(
      'SELECT remaining_balance FROM voucher_balances WHERE employee_id = $1 AND fiscal_year = $2',
      [employeeId, targetYear]
    );
    const curBal = Number(balRes.rows[0]?.remaining_balance || 0);

    await client.query(
      `INSERT INTO voucher_audit_logs (
         employee_id, fiscal_year, action_type, balance_before, balance_after, description
       ) VALUES ($1, $2, $3, $4, $4, $5)`,
      [
        employeeId,
        targetYear,
        isActive ? 'STATUS_AKTIF' : 'STATUS_NON_AKTIF',
        curBal,
        reason ||
          (isActive
            ? 'Status pegawai diaktifkan kembali oleh Admin HR/Finance'
            : 'Status pegawai diubah menjadi Non-Aktif (rincian saldo tetap dipertahankan)'),
      ]
    );

    return {
      employee_id: emp.id,
      nip: emp.nip,
      full_name: emp.full_name,
      is_active: Boolean(isActive),
      remaining_balance: curBal,
      fiscal_year: targetYear,
    };
  });
}

async function deactivateEmployeesWithoutVoucher({ fiscalYear, includeZeroRemaining = false }) {
  return withTransaction(async (client) => {
    const targetYear = await resolveActiveFiscalYear(fiscalYear, client);
    const condition = includeZeroRemaining
      ? 'COALESCE(vb.remaining_balance, 0) <= 0'
      : 'COALESCE(vb.total_gross, 0) <= 0 AND COALESCE(vb.remaining_balance, 0) <= 0';

    const targetsRes = await client.query(
      `SELECT e.id, e.full_name, COALESCE(vb.remaining_balance, 0) AS remaining_balance
       FROM employees e
       LEFT JOIN voucher_balances vb ON vb.employee_id = e.id AND vb.fiscal_year = $1
       WHERE e.is_active = TRUE AND ${condition}`,
      [targetYear]
    );

    for (const emp of targetsRes.rows) {
      await client.query(
        'UPDATE employees SET is_active = FALSE, updated_at = NOW() WHERE id = $1',
        [emp.id]
      );
      await client.query(
        `INSERT INTO voucher_balances (
           employee_id, fiscal_year, total_gross, total_tax,
           total_net_allocated, total_used, remaining_balance, expired_amount, status, updated_at
         ) VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW())
         ON CONFLICT (employee_id, fiscal_year) DO NOTHING`,
        [emp.id, targetYear]
      );
      await client.query(
        `INSERT INTO voucher_audit_logs (
           employee_id, fiscal_year, action_type, balance_before, balance_after, description
         ) VALUES ($1, $2, 'STATUS_NON_AKTIF', $3, $3, $4)`,
        [
          emp.id,
          targetYear,
          Number(emp.remaining_balance),
          includeZeroRemaining
            ? 'Dinonaktifkan massal karena sisa voucher Rp0 (rincian saldo tetap tersimpan)'
            : 'Dinonaktifkan massal karena tidak memiliki voucher (rincian saldo tetap tersimpan)',
        ]
      );
    }

    return {
      fiscal_year: targetYear,
      deactivated_count: targetsRes.rows.length,
    };
  });
}

module.exports = {
  resolveActiveFiscalYear,
  getAvailableFiscalYears,
  getTaxConfigForYear,
  getEmployeeBalanceDetail,
  annotateExcelPreview,
  commitExcelImport,
  mergeMasterNipEmployees,
  setEmployeeActiveStatus,
  deactivateEmployeesWithoutVoucher,
};
