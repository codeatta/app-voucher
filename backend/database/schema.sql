-- =============================================================================
-- Schema Database: Sistem Pencatatan & Manajemen Voucher Belanja Guru & Karyawan
-- Database Engine: PostgreSQL
-- =============================================================================

DROP TRIGGER IF EXISTS trg_before_insert_voucher_allocation ON voucher_allocations;
DROP TRIGGER IF EXISTS trg_before_insert_voucher_transaction ON voucher_transactions;
DROP TRIGGER IF EXISTS trg_before_upsert_employee_monthly_rate ON employees;
DROP FUNCTION IF EXISTS fn_before_insert_voucher_allocation();
DROP FUNCTION IF EXISTS fn_before_insert_voucher_transaction();
DROP FUNCTION IF EXISTS fn_sync_employee_monthly_rate();
DROP PROCEDURE IF EXISTS sp_yearly_voucher_reset(INT, INT);

DROP TABLE IF EXISTS voucher_audit_logs CASCADE;
DROP TABLE IF EXISTS voucher_transactions CASCADE;
DROP TABLE IF EXISTS voucher_balances CASCADE;
DROP TABLE IF EXISTS voucher_allocations CASCADE;
DROP TABLE IF EXISTS tax_configs CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS employees CASCADE;

-- =============================================================================
-- 1. TABEL MASTER PEGAWAI (employees)
-- =============================================================================
CREATE TABLE employees (
    id                     SERIAL PRIMARY KEY,
    nip                    VARCHAR(50) UNIQUE NOT NULL,
    full_name              VARCHAR(200) NOT NULL,
    employment_status      VARCHAR(20) NOT NULL
                           CHECK (employment_status IN ('PNS_PPPK', 'PPPK_PW', 'NON_ASN')),
    employment_type        VARCHAR(20) NOT NULL DEFAULT 'PNS'
                           CHECK (employment_type IN ('PNS', 'PPPK', 'GTT', 'PTT')),
    department             VARCHAR(150) NOT NULL DEFAULT 'Guru',
    job_function           VARCHAR(100) NOT NULL DEFAULT 'Guru',
    hire_date              DATE,
    resign_date            DATE,
    monthly_voucher_amount NUMERIC(15,2) NOT NULL DEFAULT 60000.00,
    npwp                   VARCHAR(30),
    tax_rate               NUMERIC(5,2) NOT NULL DEFAULT 25.00
                           CHECK (tax_rate >= 0 AND tax_rate <= 100),
    is_active              BOOLEAN NOT NULL DEFAULT TRUE,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_employees_status ON employees (employment_status);
CREATE INDEX idx_employees_active ON employees (is_active);
CREATE INDEX idx_employees_norm_name
    ON employees (LOWER(REGEXP_REPLACE(TRIM(full_name), '\s+', ' ', 'g')));

-- Trigger otomatis sinkronisasi jatah bulanan: PNS & PPPK = Rp60.000, selain itu = Rp30.000
CREATE OR REPLACE FUNCTION fn_sync_employee_monthly_rate()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.employment_status = 'PNS_PPPK' THEN
        NEW.monthly_voucher_amount := 60000.00;
    ELSE
        NEW.monthly_voucher_amount := 30000.00;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_before_upsert_employee_monthly_rate
BEFORE INSERT OR UPDATE OF employment_status ON employees
FOR EACH ROW
EXECUTE FUNCTION fn_sync_employee_monthly_rate();

-- =============================================================================
-- 2. TABEL PENGGUNA & RBAC (users)
-- =============================================================================
CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    employee_id   INT NULL REFERENCES employees(id) ON DELETE SET NULL,
    username      VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(20) NOT NULL
                  CHECK (role IN ('HR_FINANCE', 'MERCHANT', 'EMPLOYEE')),
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_employee ON users (employee_id);

-- =============================================================================
-- 3. TABEL KONFIGURASI PAJAK & OPERASIONAL PER TAHUN ANGGARAN (tax_configs)
-- =============================================================================
CREATE TABLE tax_configs (
    id                 SERIAL PRIMARY KEY,
    fiscal_year        INT UNIQUE NOT NULL,
    tax_name           VARCHAR(150) NOT NULL DEFAULT 'Operasional & Pajak',
    default_percentage NUMERIC(5,2) NOT NULL DEFAULT 25.00
                       CHECK (default_percentage >= 0 AND default_percentage <= 100),
    deduction_trigger  VARCHAR(20) NOT NULL DEFAULT 'ON_ISSUE'
                       CHECK (deduction_trigger IN ('ON_ISSUE', 'ON_REDEEM')),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 4. TABEL ALOKASI & MIGRASI VOUCHER (voucher_allocations)
-- =============================================================================
CREATE TABLE voucher_allocations (
    id             SERIAL PRIMARY KEY,
    employee_id    INT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    fiscal_year    INT NOT NULL,
    period_month   INT NULL CHECK (period_month IS NULL OR (period_month BETWEEN 1 AND 12)),
    source_type    VARCHAR(30) NOT NULL
                   CHECK (source_type IN ('REGULAR', 'HISTORICAL_IMPORT')),
    gross_amount   NUMERIC(15,2) NOT NULL CHECK (gross_amount >= 0),
    tax_percentage NUMERIC(5,2) NULL CHECK (tax_percentage IS NULL OR (tax_percentage >= 0 AND tax_percentage <= 100)),
    tax_amount     NUMERIC(15,2) NOT NULL DEFAULT 0,
    net_amount     NUMERIC(15,2) NOT NULL DEFAULT 0,
    notes          TEXT,
    created_by     INT NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_allocations_emp_year ON voucher_allocations (employee_id, fiscal_year);
CREATE INDEX idx_allocations_year_source ON voucher_allocations (fiscal_year, source_type);

-- =============================================================================
-- 5. TABEL SALDO VOUCHER PER PEGAWAI & TAHUN ANGGARAN (voucher_balances)
-- =============================================================================
CREATE TABLE voucher_balances (
    id                  SERIAL PRIMARY KEY,
    employee_id         INT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    fiscal_year         INT NOT NULL,
    total_gross         NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_tax           NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_net_allocated NUMERIC(15,2) NOT NULL DEFAULT 0,
    total_used          NUMERIC(15,2) NOT NULL DEFAULT 0,
    remaining_balance   NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (remaining_balance >= 0),
    expired_amount      NUMERIC(15,2) NOT NULL DEFAULT 0,
    status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                        CHECK (status IN ('ACTIVE', 'EXPIRED_RESET')),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, fiscal_year)
);

CREATE INDEX idx_balances_year_status ON voucher_balances (fiscal_year, status);

-- =============================================================================
-- 6. TABEL TRANSAKSI BELANJA VOUCHER (voucher_transactions)
-- =============================================================================
CREATE TABLE voucher_transactions (
    id               SERIAL PRIMARY KEY,
    employee_id      INT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    fiscal_year      INT NOT NULL,
    reference_code   VARCHAR(80) UNIQUE NOT NULL,
    merchant_name    VARCHAR(150) NOT NULL,
    amount_spent     NUMERIC(15,2) NOT NULL CHECK (amount_spent > 0),
    notes            TEXT,
    cashier_user_id  INT NULL REFERENCES users(id) ON DELETE SET NULL,
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transactions_emp_year ON voucher_transactions (employee_id, fiscal_year);
CREATE INDEX idx_transactions_date ON voucher_transactions (transaction_date DESC);

-- =============================================================================
-- 7. TABEL AUDIT TRAIL MUTASI VOUCHER (voucher_audit_logs)
-- =============================================================================
CREATE TABLE voucher_audit_logs (
    id             SERIAL PRIMARY KEY,
    employee_id    INT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    fiscal_year    INT NOT NULL,
    action_type    VARCHAR(40) NOT NULL,
    balance_before NUMERIC(15,2) NOT NULL DEFAULT 0,
    balance_after  NUMERIC(15,2) NOT NULL DEFAULT 0,
    description    TEXT,
    logged_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_emp_year ON voucher_audit_logs (employee_id, fiscal_year);
CREATE INDEX idx_audit_logged_at ON voucher_audit_logs (logged_at DESC);
CREATE INDEX idx_audit_action_type ON voucher_audit_logs (action_type);

-- =============================================================================
-- TRIGGER 1: BEFORE INSERT ON voucher_allocations
-- =============================================================================
CREATE OR REPLACE FUNCTION fn_before_insert_voucher_allocation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_tax_pct         NUMERIC(5,2);
    v_emp_tax_rate    NUMERIC(5,2);
    v_cfg_tax_rate    NUMERIC(5,2);
    v_existing_status VARCHAR(20);
    v_balance_before  NUMERIC(15,2);
    v_balance_after   NUMERIC(15,2);
    v_action_type     VARCHAR(40);
BEGIN
    IF NEW.fiscal_year IS NULL THEN
        NEW.fiscal_year := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::INT;
    END IF;

    SELECT status, remaining_balance
    INTO v_existing_status, v_balance_before
    FROM voucher_balances
    WHERE employee_id = NEW.employee_id
      AND fiscal_year = NEW.fiscal_year
    FOR UPDATE;

    IF FOUND AND v_existing_status = 'EXPIRED_RESET' THEN
        RAISE EXCEPTION 'Tahun anggaran % untuk pegawai ID % sudah ditutup (EXPIRED_RESET). Alokasi baru harus masuk tahun aktif.',
            NEW.fiscal_year, NEW.employee_id;
    END IF;

    v_balance_before := COALESCE(v_balance_before, 0);

    IF NEW.tax_percentage IS NOT NULL THEN
        v_tax_pct := NEW.tax_percentage;
    ELSE
        SELECT default_percentage INTO v_cfg_tax_rate
        FROM tax_configs
        WHERE fiscal_year = NEW.fiscal_year;

        SELECT tax_rate INTO v_emp_tax_rate
        FROM employees
        WHERE id = NEW.employee_id;

        v_tax_pct := COALESCE(v_cfg_tax_rate, v_emp_tax_rate, 25.00);
        NEW.tax_percentage := v_tax_pct;
    END IF;

    NEW.tax_amount := ROUND(NEW.gross_amount * (v_tax_pct / 100.0), 2);
    NEW.net_amount := NEW.gross_amount - NEW.tax_amount;

    INSERT INTO voucher_balances (
        employee_id,
        fiscal_year,
        total_gross,
        total_tax,
        total_net_allocated,
        total_used,
        remaining_balance,
        expired_amount,
        status,
        updated_at
    ) VALUES (
        NEW.employee_id,
        NEW.fiscal_year,
        NEW.gross_amount,
        NEW.tax_amount,
        NEW.net_amount,
        0,
        NEW.net_amount,
        0,
        'ACTIVE',
        NOW()
    )
    ON CONFLICT (employee_id, fiscal_year) DO UPDATE SET
        total_gross         = voucher_balances.total_gross + EXCLUDED.total_gross,
        total_tax           = voucher_balances.total_tax + EXCLUDED.total_tax,
        total_net_allocated = voucher_balances.total_net_allocated + EXCLUDED.total_net_allocated,
        remaining_balance   = voucher_balances.remaining_balance + EXCLUDED.remaining_balance,
        updated_at          = NOW()
    RETURNING remaining_balance INTO v_balance_after;

    v_action_type := CASE
        WHEN NEW.source_type = 'HISTORICAL_IMPORT' THEN 'HISTORICAL_IMPORT'
        ELSE 'ALLOCATION_REGULAR'
    END;

    INSERT INTO voucher_audit_logs (
        employee_id,
        fiscal_year,
        action_type,
        balance_before,
        balance_after,
        description
    ) VALUES (
        NEW.employee_id,
        NEW.fiscal_year,
        v_action_type,
        v_balance_before,
        v_balance_after,
        format(
            '%s | Bruto: Rp%s | Pajak/Ops (%s%%): Rp%s | Netto: Rp%s%s',
            CASE WHEN NEW.source_type = 'HISTORICAL_IMPORT' THEN 'Migrasi Saldo Awal (Excel/Historis)' ELSE 'Distribusi Voucher Reguler' END,
            TO_CHAR(NEW.gross_amount, 'FM999,999,999,990.00'),
            TO_CHAR(NEW.tax_percentage, 'FM990.00'),
            TO_CHAR(NEW.tax_amount, 'FM999,999,999,990.00'),
            TO_CHAR(NEW.net_amount, 'FM999,999,999,990.00'),
            CASE WHEN COALESCE(TRIM(NEW.notes), '') <> '' THEN ' | Catatan: ' || NEW.notes ELSE '' END
        )
    );

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_before_insert_voucher_allocation
BEFORE INSERT ON voucher_allocations
FOR EACH ROW
EXECUTE FUNCTION fn_before_insert_voucher_allocation();

-- =============================================================================
-- TRIGGER 2: BEFORE INSERT ON voucher_transactions
-- =============================================================================
CREATE OR REPLACE FUNCTION fn_before_insert_voucher_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_bal            RECORD;
    v_balance_before NUMERIC(15,2);
    v_balance_after  NUMERIC(15,2);
BEGIN
    IF NEW.fiscal_year IS NULL THEN
        NEW.fiscal_year := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::INT;
    END IF;

    IF NEW.amount_spent IS NULL OR NEW.amount_spent <= 0 THEN
        RAISE EXCEPTION 'Nominal belanja harus lebih dari Rp0';
    END IF;

    IF COALESCE(TRIM(NEW.reference_code), '') = '' THEN
        NEW.reference_code := 'TRX-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDDHH24MISS') || '-' ||
                              LPAD(FLOOR(RANDOM() * 100000)::INT::TEXT, 5, '0');
    END IF;

    SELECT id, remaining_balance, status
    INTO v_bal
    FROM voucher_balances
    WHERE employee_id = NEW.employee_id
      AND fiscal_year = NEW.fiscal_year
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Saldo voucher tahun anggaran % untuk pegawai ID % belum tersedia',
            NEW.fiscal_year, NEW.employee_id;
    END IF;

    IF v_bal.status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Saldo voucher tahun anggaran % sudah ditutup/hangus (status: %)',
            NEW.fiscal_year, v_bal.status;
    END IF;

    IF v_bal.remaining_balance < NEW.amount_spent THEN
        RAISE EXCEPTION 'Saldo voucher tidak mencukupi. Sisa saldo: Rp%, nominal belanja: Rp%',
            TO_CHAR(v_bal.remaining_balance, 'FM999,999,999,990.00'),
            TO_CHAR(NEW.amount_spent, 'FM999,999,999,990.00');
    END IF;

    v_balance_before := v_bal.remaining_balance;
    v_balance_after  := v_bal.remaining_balance - NEW.amount_spent;

    UPDATE voucher_balances
    SET total_used        = total_used + NEW.amount_spent,
        remaining_balance = v_balance_after,
        updated_at        = NOW()
    WHERE id = v_bal.id;

    INSERT INTO voucher_audit_logs (
        employee_id,
        fiscal_year,
        action_type,
        balance_before,
        balance_after,
        description
    ) VALUES (
        NEW.employee_id,
        NEW.fiscal_year,
        'REDEEM',
        v_balance_before,
        v_balance_after,
        format(
            'Transaksi belanja di %s (Ref: %s) sebesar Rp%s%s',
            NEW.merchant_name,
            NEW.reference_code,
            TO_CHAR(NEW.amount_spent, 'FM999,999,999,990.00'),
            CASE WHEN COALESCE(TRIM(NEW.notes), '') <> '' THEN ' | Catatan: ' || NEW.notes ELSE '' END
        )
    );

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_before_insert_voucher_transaction
BEFORE INSERT ON voucher_transactions
FOR EACH ROW
EXECUTE FUNCTION fn_before_insert_voucher_transaction();

-- =============================================================================
-- STORED PROCEDURE: sp_yearly_voucher_reset(p_closing_year, p_new_year)
-- =============================================================================
CREATE OR REPLACE PROCEDURE sp_yearly_voucher_reset(
    p_closing_year INT,
    p_new_year     INT
)
LANGUAGE plpgsql
AS $$
DECLARE
    rec RECORD;
BEGIN
    IF p_new_year <= p_closing_year THEN
        RAISE EXCEPTION 'Tahun anggaran baru (%) harus lebih besar dari tahun tutup (%)',
            p_new_year, p_closing_year;
    END IF;

    FOR rec IN
        SELECT id, employee_id, remaining_balance
        FROM voucher_balances
        WHERE fiscal_year = p_closing_year
          AND status = 'ACTIVE'
        FOR UPDATE
    LOOP
        UPDATE voucher_balances
        SET expired_amount    = expired_amount + rec.remaining_balance,
            remaining_balance = 0,
            status            = 'EXPIRED_RESET',
            updated_at        = NOW()
        WHERE id = rec.id;

        INSERT INTO voucher_audit_logs (
            employee_id,
            fiscal_year,
            action_type,
            balance_before,
            balance_after,
            description
        ) VALUES (
            rec.employee_id,
            p_closing_year,
            'YEARLY_RESET',
            rec.remaining_balance,
            0,
            format(
                'Cut-Off Akhir Tahun %s -> %s: sisa saldo Rp%s dipindahkan ke expired_amount (EXPIRED_RESET)',
                p_closing_year,
                p_new_year,
                TO_CHAR(rec.remaining_balance, 'FM999,999,999,990.00')
            )
        );
    END LOOP;

    INSERT INTO tax_configs (fiscal_year, tax_name, default_percentage, deduction_trigger)
    SELECT
        p_new_year,
        COALESCE(tc.tax_name, 'Operasional & Pajak'),
        COALESCE(tc.default_percentage, 25.00),
        COALESCE(tc.deduction_trigger, 'ON_ISSUE')
    FROM (SELECT 1) AS dummy
    LEFT JOIN tax_configs tc ON tc.fiscal_year = p_closing_year
    ON CONFLICT (fiscal_year) DO NOTHING;

    -- Inisialisasi saldo Rp0 pada tahun baru bagi seluruh pegawai (aktif maupun non-aktif agar rincian tetap tercatat)
    FOR rec IN
        SELECT id, is_active FROM employees
    LOOP
        INSERT INTO voucher_balances (
            employee_id,
            fiscal_year,
            total_gross,
            total_tax,
            total_net_allocated,
            total_used,
            remaining_balance,
            expired_amount,
            status,
            updated_at
        ) VALUES (
            rec.id, p_new_year, 0, 0, 0, 0, 0, 0, 'ACTIVE', NOW()
        )
        ON CONFLICT (employee_id, fiscal_year) DO NOTHING;

        IF FOUND THEN
            INSERT INTO voucher_audit_logs (
                employee_id,
                fiscal_year,
                action_type,
                balance_before,
                balance_after,
                description
            ) VALUES (
                rec.id,
                p_new_year,
                'NEW_YEAR_INIT',
                0,
                0,
                format(
                    'Inisialisasi saldo awal tahun %s sebesar Rp0 pasca cut-off tahun %s%s',
                    p_new_year,
                    p_closing_year,
                    CASE WHEN rec.is_active THEN '' ELSE ' (Pegawai Non-Aktif)' END
                )
            );
        END IF;
    END LOOP;
END;
$$;
