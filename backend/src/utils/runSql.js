const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function main() {
  const targetArg = process.argv[2];
  if (!targetArg) {
    console.error('Pemakaian: node src/utils/runSql.js <path-ke-file.sql>');
    process.exit(1);
  }

  const sqlPath = path.resolve(process.cwd(), targetArg);
  if (!fs.existsSync(sqlPath)) {
    console.error(`File SQL tidak ditemukan: ${sqlPath}`);
    process.exit(1);
  }

  const sql = fs.readFileSync(sqlPath, 'utf8');
  console.log(`Menjalankan skrip SQL: ${sqlPath}`);

  try {
    await pool.query(sql);
    console.log('Eksekusi SQL selesai dengan sukses.');
  } catch (err) {
    console.error('Gagal mengeksekusi SQL:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
