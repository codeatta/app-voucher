import React, { useEffect, useState } from 'react';
import {
  Send,
  Users,
  User,
  CalendarCheck,
  Calculator,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import api from '../../api/client';
import { CATEGORY_META, MONTH_NAMES, formatRupiah } from '../../utils/format';

export default function DistributeTab({ fiscalYear, defaultTaxPct, onSuccess }) {
  const [mode, setMode] = useState('MONTHLY_TIERED');
  const [employees, setEmployees] = useState([]);
  const [employeeId, setEmployeeId] = useState('');
  const [employmentStatus, setEmploymentStatus] = useState('PNS_PPPK');
  const [targetYear, setTargetYear] = useState(fiscalYear);
  const [periodMonth, setPeriodMonth] = useState(String(new Date().getMonth() + 1));

  // Mode MONTHLY_TIERED: PNS & PPPK = 60.000, selain itu = 30.000
  const [pnsPppkAmount, setPnsPppkAmount] = useState('60000');
  const [otherAmount, setOtherAmount] = useState('30000');
  const [monthlyPreview, setMonthlyPreview] = useState(null);

  // Mode SINGLE / CATEGORY
  const [grossAmount, setGrossAmount] = useState('60000');
  const [taxPercentage, setTaxPercentage] = useState(String(defaultTaxPct ?? 25));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    setTargetYear(fiscalYear);
  }, [fiscalYear]);

  useEffect(() => {
    setTaxPercentage(String(defaultTaxPct ?? 25));
  }, [defaultTaxPct]);

  const loadEmployees = () => {
    api
      .get('/vouchers/employees')
      .then((res) => {
        const list = res.data.employees || [];
        setEmployees(list);
        const activeList = list.filter((e) => e.is_active);
        if (activeList.length > 0 && !employeeId) {
          setEmployeeId(String(activeList[0].id));
        }
      })
      .catch((err) => console.error('Gagal memuat daftar pegawai:', err));
  };

  useEffect(() => {
    loadEmployees();
  }, []);

  useEffect(() => {
    if (mode !== 'MONTHLY_TIERED') return;
    api
      .get('/vouchers/distribute/monthly-preview', {
        params: { fiscalYear: targetYear, periodMonth: periodMonth || undefined },
      })
      .then((res) => setMonthlyPreview(res.data))
      .catch(() => setMonthlyPreview(null));
  }, [mode, targetYear, periodMonth]);

  const numericTaxPct = Math.min(Math.max(Number(taxPercentage || 0), 0), 100);

  // Perhitungan simulasi berdasarkan mode
  const activeEmployees = employees.filter((e) => e.is_active);
  const inactiveEmployeesCount = employees.length - activeEmployees.length;

  const pnsCount = monthlyPreview?.active_pns_pppk ?? activeEmployees.filter((e) => e.employment_status === 'PNS_PPPK').length;
  const otherCount = monthlyPreview?.active_other ?? activeEmployees.filter((e) => e.employment_status !== 'PNS_PPPK').length;

  const numericPnsAmt = Math.max(Number(pnsPppkAmount || 0), 0);
  const numericOtherAmt = Math.max(Number(otherAmount || 0), 0);
  const numericGross = Math.max(Number(grossAmount || 0), 0);

  const pnsTaxEach = Math.round(numericPnsAmt * (numericTaxPct / 100));
  const pnsNetEach = numericPnsAmt - pnsTaxEach;
  const otherTaxEach = Math.round(numericOtherAmt * (numericTaxPct / 100));
  const otherNetEach = numericOtherAmt - otherTaxEach;

  const singleTax = Math.round(numericGross * (numericTaxPct / 100));
  const singleNet = numericGross - singleTax;

  const recipientCount =
    mode === 'MONTHLY_TIERED'
      ? pnsCount + otherCount
      : mode === 'SINGLE'
      ? employeeId
        ? 1
        : 0
      : employmentStatus === 'ALL'
      ? activeEmployees.length
      : activeEmployees.filter((e) => e.employment_status === employmentStatus).length;

  const totalBudgetGross =
    mode === 'MONTHLY_TIERED'
      ? pnsCount * numericPnsAmt + otherCount * numericOtherAmt
      : numericGross * recipientCount;
  const totalBudgetTax =
    mode === 'MONTHLY_TIERED'
      ? pnsCount * pnsTaxEach + otherCount * otherTaxEach
      : singleTax * recipientCount;
  const totalBudgetNet = totalBudgetGross - totalBudgetTax;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const payload =
        mode === 'MONTHLY_TIERED'
          ? {
              mode: 'MONTHLY_TIERED',
              fiscal_year: Number(targetYear),
              period_month: periodMonth ? Number(periodMonth) : null,
              pns_pppk_amount: numericPnsAmt,
              other_amount: numericOtherAmt,
              tax_percentage: numericTaxPct,
              notes:
                notes.trim() ||
                `Penambahan Voucher Bulanan ${MONTH_NAMES[Number(periodMonth || 1) - 1]} ${targetYear}`,
            }
          : {
              mode,
              employee_id: mode === 'SINGLE' ? Number(employeeId) : undefined,
              employment_status: mode === 'CATEGORY' ? employmentStatus : undefined,
              fiscal_year: Number(targetYear),
              period_month: periodMonth ? Number(periodMonth) : null,
              gross_amount: numericGross,
              tax_percentage: numericTaxPct,
              notes: notes.trim() || undefined,
            };

      const res = await api.post('/vouchers/distribute', payload);

      setFeedback({
        type: 'success',
        text: `${res.data.message} Total Netto masuk saldo aktif: ${formatRupiah(res.data.total_net)}.`,
      });
      setNotes('');
      onSuccess?.();
      if (mode === 'MONTHLY_TIERED') {
        api
          .get('/vouchers/distribute/monthly-preview', {
            params: { fiscalYear: targetYear, periodMonth: periodMonth || undefined },
          })
          .then((r) => setMonthlyPreview(r.data));
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal mendistribusikan voucher.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Form Input */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7"
      >
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Distribusi &amp; Penambahan Voucher Bulanan
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Otomatis membedakan jatah bulanan <strong>PNS &amp; PPPK (Rp60.000)</strong> dan{' '}
            <strong>PPPK PW / NON ASN (Rp30.000)</strong> untuk pegawai aktif.
          </p>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Mode Selector (3 Mode) */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setMode('MONTHLY_TIERED')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
              mode === 'MONTHLY_TIERED'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <CalendarCheck className="h-4 w-4 shrink-0" />
            <span>Bulanan (60rb / 30rb)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('SINGLE')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
              mode === 'SINGLE'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <User className="h-4 w-4 shrink-0" />
            <span>Perorangan</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('CATEGORY')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
              mode === 'CATEGORY'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="h-4 w-4 shrink-0" />
            <span>Per Kategori</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Tahun Anggaran
            </label>
            <input
              type="number"
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              min={2020}
              max={2099}
              required
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Periode Bulan
            </label>
            <select
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              {mode !== 'MONTHLY_TIERED' && <option value="">Tahunan / Non-Periodik</option>}
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Potongan Pajak (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              required
              value={taxPercentage}
              onChange={(e) => setTaxPercentage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {mode === 'MONTHLY_TIERED' && (
          <>
            {monthlyPreview?.existing_month_allocations > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Catatan: Bulan <strong>{MONTH_NAMES[Number(periodMonth) - 1]}</strong> tahun{' '}
                  {targetYear} sudah memiliki {monthlyPreview.existing_month_allocations} transaksi
                  distribusi reguler. Menyimpan lagi akan mengakumulasi tambahan baru.
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                <label className="mb-1 block text-xs font-bold text-blue-900">
                  PNS &amp; PPPK ({pnsCount} pegawai aktif)
                </label>
                <p className="mb-2 text-[11px] text-blue-700">Nominal bruto per bulan (Rp)</p>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  required
                  value={pnsPppkAmount}
                  onChange={(e) => setPnsPppkAmount(e.target.value)}
                  className="w-full rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
                />
              </div>

              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4">
                <label className="mb-1 block text-xs font-bold text-violet-900">
                  Selain PNS &amp; PPPK ({otherCount} pegawai aktif)
                </label>
                <p className="mb-2 text-[11px] text-violet-700">PPPK PW / NON ASN (GTT &amp; PTT)</p>
                <input
                  type="number"
                  min="1000"
                  step="1000"
                  required
                  value={otherAmount}
                  onChange={(e) => setOtherAmount(e.target.value)}
                  className="w-full rounded-lg border border-violet-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-violet-600"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              * {monthlyPreview?.inactive_skipped ?? inactiveEmployeesCount} pegawai berstatus{' '}
              <strong>Non-Aktif</strong> dilewati secara otomatis dalam penambahan bulanan.
            </p>
          </>
        )}

        {mode === 'SINGLE' && (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Pilih Pegawai Aktif
              </label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({CATEGORY_META[emp.employment_status]?.label} • NIP: {emp.nip})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nominal Bruto (Rp)
              </label>
              <input
                type="number"
                min="1000"
                step="1000"
                required
                value={grossAmount}
                onChange={(e) => setGrossAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-emerald-500"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[30000, 60000, 100000, 250000, 500000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGrossAmount(String(preset))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {formatRupiah(preset)}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {mode === 'CATEGORY' && (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Target Kategori Pegawai Aktif
              </label>
              <select
                value={employmentStatus}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmploymentStatus(val);
                  if (val === 'PNS_PPPK') setGrossAmount('60000');
                  else if (val === 'PPPK_PW' || val === 'NON_ASN') setGrossAmount('30000');
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                <option value="PNS_PPPK">
                  PNS &amp; PPPK ({activeEmployees.filter((e) => e.employment_status === 'PNS_PPPK').length} aktif)
                </option>
                <option value="PPPK_PW">
                  PPPK PW ({activeEmployees.filter((e) => e.employment_status === 'PPPK_PW').length} aktif)
                </option>
                <option value="NON_ASN">
                  NON ASN ({activeEmployees.filter((e) => e.employment_status === 'NON_ASN').length} aktif)
                </option>
                <option value="ALL">
                  Semua Pegawai Aktif ({activeEmployees.length} pegawai)
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nominal Bruto per Pegawai (Rp)
              </label>
              <input
                type="number"
                min="1000"
                step="1000"
                required
                value={grossAmount}
                onChange={(e) => setGrossAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-emerald-500"
              />
            </div>
          </>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Catatan Distribusi
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              mode === 'MONTHLY_TIERED'
                ? `Penambahan Voucher Bulan ${MONTH_NAMES[Number(periodMonth || 1) - 1]} ${targetYear}`
                : 'Keterangan distribusi voucher'
            }
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || recipientCount === 0}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span>
            {mode === 'MONTHLY_TIERED'
              ? `Jalankan Penambahan Bulanan (${recipientCount} Pegawai Aktif)`
              : 'Simpan & Distribusikan Voucher'}
          </span>
        </button>
      </form>

      {/* Simulasi Kalkulasi Otomatis 25% */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-slate-50 p-6 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-800">
            <Calculator className="h-5 w-5" />
            <h4 className="text-sm font-bold">
              Simulasi Potongan Operasional &amp; Pajak ({numericTaxPct}%)
            </h4>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Pratinjau rincian potongan dan saldo bersih sebelum disimpan ke PostgreSQL.
          </p>

          {mode === 'MONTHLY_TIERED' ? (
            <div className="mt-5 space-y-3">
              <div className="rounded-xl border border-blue-200 bg-white p-3.5 text-xs">
                <p className="font-bold text-blue-800">
                  1. Kategori PNS &amp; PPPK ({pnsCount} pegawai)
                </p>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Bruto / Pegawai</span>
                    <span className="font-semibold">{formatRupiah(numericPnsAmt)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>Pajak &amp; Ops ({numericTaxPct}%)</span>
                    <span>- {formatRupiah(pnsTaxEach)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>Netto Diterima / Pegawai</span>
                    <span>{formatRupiah(pnsNetEach)}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-violet-200 bg-white p-3.5 text-xs">
                <p className="font-bold text-violet-800">
                  2. Selain PNS &amp; PPPK ({otherCount} pegawai)
                </p>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Bruto / Pegawai</span>
                    <span className="font-semibold">{formatRupiah(numericOtherAmt)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>Pajak &amp; Ops ({numericTaxPct}%)</span>
                    <span>- {formatRupiah(otherTaxEach)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>Netto Diterima / Pegawai</span>
                    <span>{formatRupiah(otherNetEach)}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Nominal Bruto / Pegawai</span>
                <span className="font-semibold text-slate-900">{formatRupiah(numericGross)}</span>
              </div>
              <div className="flex items-center justify-between text-amber-700">
                <span>Potongan Ops &amp; Pajak ({numericTaxPct}%)</span>
                <span className="font-semibold">- {formatRupiah(singleTax)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-dashed border-slate-200 pt-3">
                <span className="font-bold text-slate-900">Saldo Bersih Diterima (Netto)</span>
                <span className="text-lg font-extrabold text-emerald-700">
                  {formatRupiah(singleNet)}
                </span>
              </div>
            </div>
          )}

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
            <p className="text-xs text-slate-300">
              Total Anggaran Distribusi ({recipientCount} Penerima Aktif)
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
              <div>
                <p className="text-slate-400">Total Bruto</p>
                <p className="mt-0.5 text-sm font-bold">{formatRupiah(totalBudgetGross)}</p>
              </div>
              <div>
                <p className="text-slate-400">Potongan {numericTaxPct}%</p>
                <p className="mt-0.5 text-sm font-bold text-amber-300">
                  {formatRupiah(totalBudgetTax)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Saldo Netto</p>
                <p className="mt-0.5 text-sm font-bold text-emerald-400">
                  {formatRupiah(totalBudgetNet)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
