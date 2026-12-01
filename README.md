# SIPVOUCHER — Sistem Pencatatan & Manajemen Voucher Belanja Guru & Karyawan

Aplikasi web **Full-Stack** untuk pengelolaan distribusi, migrasi saldo awal Excel multi-sheet, pemotongan operasional & pajak (25%), transaksi belanja kasir Unit Produksi & Jasa (UPJ), hingga cut-off reset tahunan otomatis pada pergantian tahun anggaran.

---

## 1. Tech Stack

- **Backend:** Node.js, Express.js, PostgreSQL (`pg`), SheetJS (`xlsx`), `multer`, `jsonwebtoken` (JWT), `bcrypt`, `node-cron`
- **Frontend:** React, Vite, Tailwind CSS, Lucide React, Axios
- **Database:** PostgreSQL dengan relasi penuh, trigger otomatis (`BEFORE INSERT`), dan stored procedure (`sp_yearly_voucher_reset`)

---

## 2. Struktur Direktori

```text
app-voucher/
├── backend/
│   ├── database/
│   │   ├── schema.sql               # Definisi 7 tabel, trigger otomatis, & stored procedure
│   │   └── seed.sql                 # Data awal pegawai, akun demo multi-role, & arsip 2024-2026
│   ├── sample-data/
│   │   ├── DATA MASTER NIP PEGAWAI.csv            # Master NIP & status kepegawaian (224 pegawai)
│   │   └── DATA SISA VOUCHER GURU & KARYAWAN.xlsx   # Contoh file Excel 3 sheet siap uji
│   ├── src/
│   │   ├── config/db.js
│   │   ├── middleware/auth.js       # Autentikasi JWT & RBAC (HR_FINANCE, MERCHANT, EMPLOYEE)
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── dashboardRoutes.js
│   │   │   ├── voucherRoutes.js
│   │   │   └── transactionRoutes.js
│   │   ├── services/
│   │   │   ├── cronService.js       # Jadwal node-cron reset tahunan 1 Jan 00:01 WIB
│   │   │   ├── excelService.js      # Parser Excel 3 sheet & generator laporan .xlsx
│   │   │   └── voucherService.js
│   │   ├── utils/
│   │   │   ├── generateSampleExcel.js
│   │   │   └── runSql.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   └── api.test.js              # Pengujian integrasi API, trigger DB, Excel import & reset
│   ├── .env.example
│   ├── .env
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/client.js
│   │   ├── components/
│   │   │   ├── hr/
│   │   │   │   ├── AuditResetTab.jsx
│   │   │   │   ├── BalancesTab.jsx
│   │   │   │   ├── DistributeTab.jsx
│   │   │   │   └── ImportExcelTab.jsx
│   │   │   ├── EmployeeDetailModal.jsx
│   │   │   ├── Navbar.jsx
│   │   │   └── StatCard.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── pages/
│   │   │   ├── EmployeePortalPage.jsx
│   │   │   ├── HrDashboardPage.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   └── MerchantPortalPage.jsx
│   │   ├── utils/format.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── index.html
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── package.json
└── README.md
```

---

## 3. Prasyarat & Instalasi

Pastikan perangkat Anda telah terpasang:
- **Node.js** v18+ (disarankan v20+ / v24)
- **PostgreSQL** 14+ (berjalan di `localhost:5432`)

### Langkah 1 — Buat Database PostgreSQL
```bash
createdb -U postgres db_voucher
```
*(Atau buat database bernama `db_voucher` melalui pgAdmin / psql: `CREATE DATABASE db_voucher;`)*

### Langkah 2 — Konfigurasi Environment Backend
Salin/sesuaikan file `backend/.env` dengan kredensial PostgreSQL lokal Anda:
```env
PORT=5000
NODE_ENV=development

DB_HOST=localhost
DB_PORT=5432
DB_NAME=db_voucher
DB_USER=postgres
DB_PASSWORD=password_postgres_anda

JWT_SECRET=ganti_dengan_secret_key_aman
JWT_EXPIRES_IN=24h
CORS_ORIGIN=http://localhost:5173
TZ=Asia/Jakarta
```

### Langkah 3 — Instalasi Dependensi & Migrasi SQL
```bash
# 1. Install dependensi backend
cd backend
npm install

# 2. Jalankan migrasi tabel, trigger, dan stored procedure
npm run db:migrate

# 3. Jalankan seeding data awal & akun demo
npm run db:seed

# (Opsional) Generate ulang file contoh Excel 3 sheet
npm run generate:sample-xlsx
```

*(Alternatif dengan `psql` langsung:)*
```bash
psql -U postgres -d voucher_db -f backend/database/schema.sql
psql -U postgres -d voucher_db -f backend/database/seed.sql
```

### Langkah 4 — Instalasi Dependensi Frontend
```bash
cd ../frontend
npm install
```

---

## 4. Menjalankan Aplikasi

Buka 2 terminal terpisah:

**Terminal 1 (Backend API — port 5000):**
```bash
cd backend
npm run dev
```

**Terminal 2 (Frontend Vite — port 5173):**
```bash
cd frontend
npm run dev
```

Buka browser di **`http://localhost:5173`**.

---

## 5. Daftar Akun Demo (Hasil Seeding)

Halaman Login juga menyediakan tombol **Quick Fill Demo Account** untuk mempercepat pengujian:

| Role | Username | Password | Deskripsi Akses |
| :--- | :--- | :--- | :--- |
| **HR_FINANCE** | `hr_admin` | `admin123-4` | Dashboard ringkasan per kategori, data saldo & export Excel, distribusi voucher (single/massal), import `.xlsx` 3 sheet, audit log, & cut-off reset tahunan |
| **MERCHANT** | `kasir_upj` | `kasir123-4` | Portal kasir UPJ: pencarian pegawai, cek saldo bersih aktif, input transaksi belanja, & cetak struk |
| **EMPLOYEE** | `setyo_mastuti` | `pegawai123-4` | Portal pegawai (`SETYO MASTUTI, S.Pd.`): cek saldo aktif, potongan pajak 25%, riwayat belanja, & arsip saldo hangus tahun 2024–2025 |
| **EMPLOYEE** | `nursetyoadi` | `pegawai123-4` | Portal pegawai kategori `PPPK PW` (`NURSETYOADI SETYATINIKA`) |
| **EMPLOYEE** | `rosiatima` | `pegawai123-4` | Portal pegawai kategori `NON ASN` (`ROSIATIMA,S.Pd`) |

---

## 6. Ringkasan Aturan Bisnis & Otomatisasi Database

1. **Penggabungan Master NIP & Data Sisa Voucher (`seed.sql` & `POST /api/vouchers/import-master-nip`):**
   - Master 224 pegawai (NIP, Nama, Status Pegawai `PNS`/`PPPK`/`GTT`/`PTT`, Fungsi Jabatan, Tanggal Diterima & Berhenti Kerja) digabungkan secara otomatis dengan data Sisa Voucher 3 sheet (225 pegawai total).
   - Pegawai yang tidak memiliki voucher ditandai sebagai **Non-Aktif** (`is_active = FALSE`), dilewati saat penambahan bulanan, namun **rincian saldo tetap tersimpan dan dapat dilihat/diekspor**.
   - Admin HR/Finance dapat mengaktifkan/menonaktifkan pegawai secara manual maupun massal (`Non-Aktifkan Saldo Rp0`).
2. **Penambahan Voucher Bulanan Otomatis (`PNS & PPPK` = Rp60.000/bulan, Selain itu = Rp30.000/bulan):**
   - Mode distribusi **`MONTHLY_TIERED`** di `POST /api/vouchers/distribute` otomatis mengalokasikan **Rp60.000/bulan** untuk `PNS & PPPK` aktif dan **Rp30.000/bulan** untuk `PPPK PW` & `NON ASN` (`GTT`/`PTT`) aktif.
3. **Import Excel Multi-Sheet (`POST /api/vouchers/import-excel`):**
   - Mendukung 3 sheet: `PNS & PPPK` (`PNS_PPPK`), `PPPK PW` (`PPPK_PW`), dan `NON ASN` (`NON_ASN`).
   - Membaca data mulai baris ke-4 (`No.`, `Nama`, `Sisa Voucher`, `Operasional & Pajak`, `Saldo`), mengabaikan kolom pemisah yang kosong, serta berhenti otomatis saat menemui baris `JUMLAH` maupun blok tanda tangan.
   - Saldo hasil impor masuk sebagai saldo `ACTIVE` tahun berjalan dengan penanda audit `HISTORICAL_IMPORT`.
2. **Potongan Operasional & Pajak 25% (`trg_before_insert_voucher_allocation`):**
   - Menghitung otomatis `tax_amount = gross_amount * (tax_percentage / 100)` dan `net_amount = gross_amount - tax_amount`.
   - Melakukan `UPSERT` akumulasi ke `voucher_balances` dalam tahun kalender yang sama dan mencatat ke `voucher_audit_logs`.
3. **Validasi Belanja Kasir (`trg_before_insert_voucher_transaction`):**
   - Memvalidasi status saldo `ACTIVE` serta kecukupan `remaining_balance >= amount_spent`, memotong saldo secara transaksional (`FOR UPDATE`), dan menulis log `REDEEM`.
4. **Reset Akhir Tahun (`sp_yearly_voucher_reset` & `node-cron`):**
   - Berjalan otomatis setiap **1 Januari pukul 00:01 WIB** (`1 0 1 1 *`, `Asia/Jakarta`), atau dapat dieksekusi manual oleh Admin HR/Finance melalui tombol **Cut-Off Reset Akhir Tahun**.
   - Memindahkan sisa `remaining_balance` tahun lama ke `expired_amount` (status `EXPIRED_RESET`) dan menginisialisasi seluruh pegawai aktif dengan saldo awal **Rp0** pada tahun baru.

---

## 7. Pengujian Endpoint API

Untuk menjalankan suite pengujian otomatis (`backend/tests/api.test.js`) terhadap database PostgreSQL uji (pastikan database test sesuai `.env` dapat diakses atau atur variabel lingkungan `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`):
```bash
cd backend
npm test
```
