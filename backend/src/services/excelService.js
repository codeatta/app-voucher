const XLSX = require('xlsx');

const CATEGORY_LABELS = {
  PNS_PPPK: 'PNS & PPPK',
  PPPK_PW: 'PPPK PW',
  NON_ASN: 'NON ASN',
};

const ACADEMIC_DEGREE_TOKENS = new Set([
  's', 'pd', 'spd', 'pdd', 'pdi', 'spdi', 'm', 'mpd', 'mmpd', 'kom', 'skom',
  't', 'st', 'si', 'ssi', 'ag', 'sag', 'se', 'sh', 'shi', 'ss', 'sst', 'gr',
  'psi', 'spsi', 'sn', 'ssn', 'tr', 'str', 'li', 'mli', 'amd', 'md', 'sos',
  'ssos', 'ip', 'sip', 'pust', 'ipust', 'ap', 'sap', 'tp', 'stp', 'eng',
  'meng', 'mt', 'dr', 'dra', 'drs', 'ir', 'h', 'hj',
]);

const EXPLICIT_NAME_ALIASES = {
  'nurhasanah rohim': 'nur hasanah',
  'nur hasanah': 'nurhasanah rohim',
};

function normalizeWhitespace(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function normalizeNameKey(name) {
  return normalizeWhitespace(name).toLowerCase();
}

function stripAcademicTitles(name) {
  const cleaned = normalizeNameKey(name)
    .replace(/\./g, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned
    .split(' ')
    .filter((token) => token && !ACADEMIC_DEGREE_TOKENS.has(token))
    .join(' ');
}

function phoneticNormalize(str) {
  return str
    .replace(/oe/g, 'u')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/ch/g, 'k')
    .replace(/kh/g, 'k')
    .replace(/tj/g, 'c')
    .replace(/dj/g, 'j')
    .replace(/z/g, 's')
    .replace(/y/g, 'i')
    .replace(/v/g, 'f')
    .replace(/\b(muhammad|mohammad|muhamad|moch|muh)\b/g, 'mhd');
}

function levenshteinScore(a, b) {
  if (a === b) return 100;
  if (!a || !b) return 0;
  const na = phoneticNormalize(a);
  const nb = phoneticNormalize(b);
  if (na === nb) return 96;

  const m = na.length;
  const n = nb.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (na[i - 1] === nb[j - 1] ? 0 : 1)
      );
    }
  }
  const maxLen = Math.max(m, n);
  return Math.round(((maxLen - dp[m][n]) / maxLen) * 100);
}

/**
 * Mencocokkan nama pegawai dari sheet voucher / CSV NIP ke daftar pegawai DB
 * secara akurat (exact name -> core name tanpa gelar -> alias -> kemiripan fonetik).
 */
function findBestEmployeeMatch(targetName, targetCategory, existingEmployees) {
  const norm = normalizeNameKey(targetName);
  const core = stripAcademicTitles(targetName);
  const aliasCore = EXPLICIT_NAME_ALIASES[core] || null;

  // 1. Exact full name + category
  const exactCat = existingEmployees.find(
    (e) => normalizeNameKey(e.full_name) === norm && (!targetCategory || e.employment_status === targetCategory)
  );
  if (exactCat) return exactCat;

  // 2. Exact full name
  const exactAny = existingEmployees.find((e) => normalizeNameKey(e.full_name) === norm);
  if (exactAny) return exactAny;

  // 3. Exact core name tanpa gelar + category compatibility
  const sameTierCheck = (e) => {
    if (!targetCategory) return true;
    if (targetCategory === 'PNS_PPPK') return e.employment_status === 'PNS_PPPK';
    return e.employment_status !== 'PNS_PPPK';
  };

  for (const emp of existingEmployees) {
    if (!sameTierCheck(emp)) continue;
    const empCore = stripAcademicTitles(emp.full_name);
    if (empCore === core || (aliasCore && empCore === aliasCore)) {
      return emp;
    }
  }

  // 4. Fuzzy phonetic matching dalam tier yang kompatibel (skor >= 82)
  let bestMatch = null;
  let bestScore = 0;
  for (const emp of existingEmployees) {
    if (!sameTierCheck(emp)) continue;
    const empCore = stripAcademicTitles(emp.full_name);
    let score = levenshteinScore(core, empCore);
    if (score < 82) {
      const cParts = core.split(' ');
      const eParts = empCore.split(' ');
      if (
        cParts.length >= 2 &&
        eParts.length >= 2 &&
        levenshteinScore(cParts[0], eParts[0]) >= 85 &&
        levenshteinScore(cParts[1], eParts[1]) >= 85
      ) {
        score = Math.max(score, 85);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = emp;
    }
  }

  return bestScore >= 82 ? bestMatch : null;
}

function parseCurrencyValue(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
  }

  let str = String(val).trim();
  if (!str) return 0;

  str = str.replace(/rp/gi, '').replace(/\s+/g, '');

  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(str)) {
    str = str.replace(/,/g, '');
  } else if (/^-?\d+,\d+$/.test(str)) {
    str = str.replace(',', '.');
  }

  const parsed = Number(str);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

function round2(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

function resolveCategoryFromSheet(sheetName, rows) {
  const titleHint = rows && rows[0] ? normalizeWhitespace(rows[0].filter(Boolean).join(' ')) : '';
  const candidates = [normalizeWhitespace(sheetName), titleHint];

  for (const raw of candidates) {
    const upper = raw.toUpperCase();
    if (!upper) continue;
    if (upper.includes('NON ASN') || upper.includes('NON_ASN') || upper.includes('NON-ASN')) {
      return 'NON_ASN';
    }
    if (upper.includes('PARUH WAKTU') || upper.includes('PPPK PW') || upper.includes('PPPK_PW') || /\bPW\b/.test(upper)) {
      return 'PPPK_PW';
    }
    if (upper.includes('PNS')) {
      return 'PNS_PPPK';
    }
  }
  return null;
}

function detectColumnMapping(rows) {
  let headerRowIdx = -1;
  let mapping = null;

  const scanLimit = Math.min(rows.length, 6);
  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i] || [];
    const normalizedCells = row.map((c) => normalizeWhitespace(c).toLowerCase());
    const hasName = normalizedCells.some((c) => c === 'nama' || c.includes('nama'));
    const hasVoucherOrSaldo = normalizedCells.some(
      (c) => c.includes('sisa voucher') || c === 'saldo' || c.includes('operasional')
    );

    if (hasName && hasVoucherOrSaldo) {
      headerRowIdx = i;
      mapping = {
        noCol: -1,
        nameCol: -1,
        grossCol: -1,
        taxCol: -1,
        netCol: -1,
      };

      normalizedCells.forEach((cell, colIdx) => {
        if (!cell) return;
        if (mapping.noCol === -1 && /^no\.?$/.test(cell)) {
          mapping.noCol = colIdx;
        } else if (mapping.nameCol === -1 && cell.includes('nama')) {
          mapping.nameCol = colIdx;
        } else if (mapping.grossCol === -1 && (cell.includes('sisa voucher') || cell.includes('bruto'))) {
          mapping.grossCol = colIdx;
        } else if (mapping.taxCol === -1 && (cell.includes('operasional') || cell.includes('pajak'))) {
          mapping.taxCol = colIdx;
        } else if (mapping.netCol === -1 && cell.startsWith('saldo')) {
          mapping.netCol = colIdx;
        }
      });
      break;
    }
  }

  const dataStartIdx = headerRowIdx >= 0 ? Math.max(headerRowIdx + 1, 3) : 3;

  if (!mapping || mapping.nameCol === -1 || mapping.grossCol === -1) {
    mapping = { noCol: 0, nameCol: 1, grossCol: 2, taxCol: 4, netCol: 5 };
    for (let r = dataStartIdx; r < Math.min(rows.length, dataStartIdx + 5); r++) {
      const nonEmptyCols = [];
      (rows[r] || []).forEach((cell, idx) => {
        if (cell !== null && cell !== undefined && String(cell).trim() !== '') {
          nonEmptyCols.push(idx);
        }
      });
      if (nonEmptyCols.length >= 3) {
        mapping = {
          noCol: nonEmptyCols[0],
          nameCol: nonEmptyCols[1],
          grossCol: nonEmptyCols[2],
          taxCol: nonEmptyCols[3] ?? -1,
          netCol: nonEmptyCols[4] ?? -1,
        };
        break;
      }
    }
  }

  return { headerRowIdx, dataStartIdx, mapping };
}

function isSummaryOrFooterRow(row, mapping) {
  const firstFew = (row || []).slice(0, 5).map((c) => normalizeWhitespace(c));
  if (firstFew.some((txt) => /^(jumlah|total|sub\s*total)\b/i.test(txt))) {
    return 'TOTAL_ROW';
  }

  const nameCell = mapping.nameCol >= 0 ? normalizeWhitespace(row[mapping.nameCol]) : '';
  const grossRaw = mapping.grossCol >= 0 ? row[mapping.grossCol] : null;
  const hasGrossValue = grossRaw !== null && grossRaw !== undefined && String(grossRaw).trim() !== '';

  if (
    !hasGrossValue &&
    nameCell &&
    (/^(ponorogo|admin\s+unit|mengetahui|kepala|bendahara|nip\.)/i.test(nameCell) ||
      /^\(\s*[a-z0-9\s.,'()-]+\s*\)$/i.test(nameCell))
  ) {
    return 'SIGNATURE_BLOCK';
  }

  return null;
}

function parseVoucherWorkbook(buffer, defaultTaxPercentage = 25) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const taxPct = Number(defaultTaxPercentage);

  const sheetsResult = [];
  const allEmployees = [];
  const warnings = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: null,
    });

    const employmentStatus = resolveCategoryFromSheet(sheetName, rows);
    if (!employmentStatus) {
      warnings.push(`Sheet "${sheetName}" dilewati karena tidak cocok dengan kategori (PNS & PPPK / PPPK PW / NON ASN).`);
      continue;
    }

    const { dataStartIdx, mapping } = detectColumnMapping(rows);
    const sheetRows = [];
    let sheetGrossTotal = 0;
    let sheetTaxTotal = 0;
    let sheetNetTotal = 0;
    let excelReportedTotals = null;

    for (let rIdx = dataStartIdx; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx] || [];
      const rowNumber = rIdx + 1;

      const footerType = isSummaryOrFooterRow(row, mapping);
      if (footerType === 'TOTAL_ROW') {
        excelReportedTotals = {
          gross: mapping.grossCol >= 0 ? parseCurrencyValue(row[mapping.grossCol]) : null,
          tax: mapping.taxCol >= 0 ? parseCurrencyValue(row[mapping.taxCol]) : null,
          net: mapping.netCol >= 0 ? parseCurrencyValue(row[mapping.netCol]) : null,
        };
        break;
      }
      if (footerType === 'SIGNATURE_BLOCK') {
        break;
      }

      const fullName = mapping.nameCol >= 0 ? normalizeWhitespace(row[mapping.nameCol]) : '';
      if (!fullName) {
        continue;
      }

      const rowNoRaw = mapping.noCol >= 0 ? normalizeWhitespace(row[mapping.noCol]) : '';
      const grossAmount = mapping.grossCol >= 0 ? parseCurrencyValue(row[mapping.grossCol]) : 0;
      const excelTaxAmount = mapping.taxCol >= 0 ? parseCurrencyValue(row[mapping.taxCol]) : null;
      const excelNetAmount = mapping.netCol >= 0 ? parseCurrencyValue(row[mapping.netCol]) : null;

      const computedTax = round2(grossAmount * (taxPct / 100));
      const computedNet = round2(grossAmount - computedTax);

      sheetGrossTotal = round2(sheetGrossTotal + grossAmount);
      sheetTaxTotal = round2(sheetTaxTotal + computedTax);
      sheetNetTotal = round2(sheetNetTotal + computedNet);

      const item = {
        sheet_name: sheetName,
        row_number: rowNumber,
        excel_no: rowNoRaw || null,
        full_name: fullName,
        normalized_name: normalizeNameKey(fullName),
        employment_status: employmentStatus,
        category_label: CATEGORY_LABELS[employmentStatus],
        gross_amount: grossAmount,
        tax_percentage: taxPct,
        tax_amount: computedTax,
        net_amount: computedNet,
        excel_tax_amount: excelTaxAmount,
        excel_net_amount: excelNetAmount,
      };

      sheetRows.push(item);
      allEmployees.push(item);
    }

    sheetsResult.push({
      sheet_name: sheetName,
      employment_status: employmentStatus,
      category_label: CATEGORY_LABELS[employmentStatus],
      row_count: sheetRows.length,
      non_zero_count: sheetRows.filter((r) => r.gross_amount > 0).length,
      totals: {
        gross: sheetGrossTotal,
        tax: sheetTaxTotal,
        net: sheetNetTotal,
      },
      excel_reported_totals: excelReportedTotals,
      rows: sheetRows,
    });
  }

  if (sheetsResult.length === 0) {
    throw new Error(
      'Tidak ditemukan sheet kategori pegawai yang valid. Pastikan nama sheet memuat: PNS & PPPK, PPPK PW, dan NON ASN.'
    );
  }

  const grandTotals = sheetsResult.reduce(
    (acc, s) => ({
      total_employees: acc.total_employees + s.row_count,
      non_zero_employees: acc.non_zero_employees + s.non_zero_count,
      gross: round2(acc.gross + s.totals.gross),
      tax: round2(acc.tax + s.totals.tax),
      net: round2(acc.net + s.totals.net),
    }),
    { total_employees: 0, non_zero_employees: 0, gross: 0, tax: 0, net: 0 }
  );

  return {
    tax_percentage: taxPct,
    sheets: sheetsResult,
    rows: allEmployees,
    grand_totals: grandTotals,
    warnings,
  };
}

function parseDateFlexible(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const str = normalizeWhitespace(val);
  if (!str) return null;

  const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  return null;
}

/**
 * Mem-parsing CSV / Excel Master NIP Pegawai:
 * Kolom: NIP*, Nama*, Status Pegawai, Fungsi Jabatan, Tanggal Diterima Kerja*, Tanggal Berhenti Kerja
 */
function parseMasterNipFile(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', raw: true });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  if (!rawRows || rawRows.length === 0) {
    throw new Error('File Master NIP kosong atau tidak dapat dibaca.');
  }

  const parsed = [];
  for (const r of rawRows) {
    const keys = Object.keys(r);
    const findCol = (pattern) => {
      const k = keys.find((key) => pattern.test(key.toLowerCase()));
      return k ? r[k] : '';
    };

    const nip = normalizeWhitespace(findCol(/nip/));
    const fullName = normalizeWhitespace(findCol(/nama/));
    if (!nip || !fullName) continue;

    const rawType = normalizeWhitespace(findCol(/status\s*pegawai/)).toUpperCase();
    const employmentType = ['PNS', 'PPPK', 'GTT', 'PTT'].includes(rawType) ? rawType : 'PTT';
    const employmentStatus =
      employmentType === 'PNS' || employmentType === 'PPPK' ? 'PNS_PPPK' : 'NON_ASN';
    const jobFunction = normalizeWhitespace(findCol(/fungsi|jabatan/)) || 'Guru';
    const hireDate = parseDateFlexible(findCol(/diterima/));
    const resignDate = parseDateFlexible(findCol(/berhenti/));

    parsed.push({
      nip,
      full_name: fullName,
      employment_type: employmentType,
      default_employment_status: employmentStatus,
      job_function: jobFunction,
      hire_date: hireDate,
      resign_date: resignDate,
      monthly_voucher_amount: employmentStatus === 'PNS_PPPK' ? 60000 : 30000,
    });
  }

  if (parsed.length === 0) {
    throw new Error('Tidak ditemukan baris pegawai valid (kolom NIP* dan Nama* wajib ada).');
  }

  return parsed;
}

function buildBalanceReportWorkbook(balances, fiscalYear) {
  const wb = XLSX.utils.book_new();
  const categories = ['PNS_PPPK', 'PPPK_PW', 'NON_ASN'];

  const summaryRows = [
    ['LAPORAN REKAPITULASI SALDO VOUCHER GURU & KARYAWAN'],
    [`Tahun Anggaran ${fiscalYear}`],
    [],
    [
      'Kategori Pegawai',
      'Total Pegawai',
      'Aktif',
      'Non-Aktif',
      'Total Bruto (Rp)',
      'Potongan Pajak/Ops (Rp)',
      'Saldo Netto (Rp)',
      'Total Terpakai (Rp)',
      'Sisa Saldo Aktif (Rp)',
      'Saldo Hangus (Rp)',
    ],
  ];

  let gCount = 0;
  let gActive = 0;
  let gInactive = 0;
  let gGross = 0;
  let gTax = 0;
  let gNet = 0;
  let gUsed = 0;
  let gRem = 0;
  let gExp = 0;

  for (const cat of categories) {
    const catRows = balances.filter((b) => b.employment_status === cat);
    const activeCnt = catRows.filter((b) => b.is_active !== false).length;
    const inactiveCnt = catRows.filter((b) => b.is_active === false).length;
    const tGross = round2(catRows.reduce((s, r) => s + Number(r.total_gross || 0), 0));
    const tTax = round2(catRows.reduce((s, r) => s + Number(r.total_tax || 0), 0));
    const tNet = round2(catRows.reduce((s, r) => s + Number(r.total_net_allocated || 0), 0));
    const tUsed = round2(catRows.reduce((s, r) => s + Number(r.total_used || 0), 0));
    const tRem = round2(catRows.reduce((s, r) => s + Number(r.remaining_balance || 0), 0));
    const tExp = round2(catRows.reduce((s, r) => s + Number(r.expired_amount || 0), 0));

    gCount += catRows.length;
    gActive += activeCnt;
    gInactive += inactiveCnt;
    gGross = round2(gGross + tGross);
    gTax = round2(gTax + tTax);
    gNet = round2(gNet + tNet);
    gUsed = round2(gUsed + tUsed);
    gRem = round2(gRem + tRem);
    gExp = round2(gExp + tExp);

    summaryRows.push([
      CATEGORY_LABELS[cat],
      catRows.length,
      activeCnt,
      inactiveCnt,
      tGross,
      tTax,
      tNet,
      tUsed,
      tRem,
      tExp,
    ]);
  }

  summaryRows.push(['TOTAL KESELURUHAN', gCount, gActive, gInactive, gGross, gTax, gNet, gUsed, gRem, gExp]);
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 22 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 18 },
    { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan');

  for (const cat of categories) {
    const catRows = balances.filter((b) => b.employment_status === cat);
    const aoa = [
      [`DATA SALDO VOUCHER ${CATEGORY_LABELS[cat]}`],
      [`Tahun Anggaran ${fiscalYear}`],
      [
        'No.',
        'NIP',
        'Nama Pegawai',
        'Status Pegawai',
        'Jabatan',
        'Hak/Bln (Rp)',
        'Keaktifan',
        'Sisa Voucher (Bruto)',
        'Operasional & Pajak',
        'Saldo Netto',
        'Total Terpakai',
        'Sisa Saldo Aktif',
        'Saldo Hangus',
        'Status Tahun',
      ],
    ];

    let sGross = 0;
    let sTax = 0;
    let sNet = 0;
    let sUsed = 0;
    let sRem = 0;
    let sExp = 0;

    catRows.forEach((r, idx) => {
      const gross = Number(r.total_gross || 0);
      const tax = Number(r.total_tax || 0);
      const net = Number(r.total_net_allocated || 0);
      const used = Number(r.total_used || 0);
      const rem = Number(r.remaining_balance || 0);
      const exp = Number(r.expired_amount || 0);

      sGross = round2(sGross + gross);
      sTax = round2(sTax + tax);
      sNet = round2(sNet + net);
      sUsed = round2(sUsed + used);
      sRem = round2(sRem + rem);
      sExp = round2(sExp + exp);

      aoa.push([
        idx + 1,
        r.nip,
        r.full_name,
        r.employment_type || '-',
        r.job_function || r.department,
        Number(r.monthly_voucher_amount || (cat === 'PNS_PPPK' ? 60000 : 30000)),
        r.is_active === false ? 'NON-AKTIF' : 'AKTIF',
        gross,
        tax,
        net,
        used,
        rem,
        exp,
        r.status || 'ACTIVE',
      ]);
    });

    aoa.push(['JUMLAH', '', '', '', '', '', '', sGross, sTax, sNet, sUsed, sRem, sExp, '']);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 }, { wch: 22 }, { wch: 36 }, { wch: 14 }, { wch: 16 },
      { wch: 14 }, { wch: 12 }, { wch: 20 }, { wch: 20 }, { wch: 18 },
      { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 15 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, CATEGORY_LABELS[cat]);
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  CATEGORY_LABELS,
  normalizeWhitespace,
  normalizeNameKey,
  findBestEmployeeMatch,
  parseCurrencyValue,
  parseVoucherWorkbook,
  parseMasterNipFile,
  buildBalanceReportWorkbook,
};
