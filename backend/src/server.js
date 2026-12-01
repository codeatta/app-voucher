const dotenv = require('dotenv');
dotenv.config();

const app = require('./app');
const { pool } = require('./config/db');
const { startCronJobs, stopCronJobs } = require('./services/cronService');

const PORT = Number(process.env.PORT || 5000);

const server = app.listen(PORT, () => {
  console.log(`Server API Voucher Guru & Karyawan berjalan di http://localhost:${PORT}`);
  startCronJobs();
});

function gracefulShutdown(signal) {
  console.log(`\n[${signal}] Menutup server dengan aman...`);
  stopCronJobs();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
