import React, { useEffect, useState } from 'react';
import {
  Search,
  Store,
  CreditCard,
  Printer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  UserCheck,
} from 'lucide-react';
import api from '../api/client';
import { CATEGORY_META, formatDateTime, formatRupiah } from '../utils/format';

const MERCHANT_UNITS = [
  'Minimarket UPJ',
  'Koperasi Sekolah UPJ',
  'Kantin UPJ',
  'Unit Produksi Jasa (UPJ)',
];

export default function MerchantPortalPage() {
  const [search, setSearch] = useState('');
  const [employees, setEmployees] = useState([]);
  const [loadingEmp, setLoadingEmp] = useState(true);
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [fiscalYear, setFiscalYear] = useState(2026);

  const [merchantName, setMerchantName] = useState(MERCHANT_UNITS[0]);
  const [amountSpent, setAmountSpent] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [receipt, setReceipt] = useState(null);
  const [history, setHistory] = useState([]);

  const fetchEmployees = async (term) => {
    setLoadingEmp(true);
    try {
      const res = await api.get('/transactions/employees', {
        params: { search: term.trim() || undefined },
      });
      setFiscalYear(res.data.fiscal_year);
      const list = res.data.employees || [];
      setEmployees(list);
      if (selectedEmp) {
        const updated = list.find((e) => e.employee_id === selectedEmp.employee_id);
        if (updated) setSelectedEmp(updated);
      }
    } catch (err) {
      console.error('Gagal memuat pegawai:', err);
    } finally {
      setLoadingEmp(false);
    }
  };

  const fetchHistory = async () => {
    try {
      const res = await api.get('/transactions/history', { params: { limit: 20 } });
      setHistory(res.data.transactions || []);
    } catch (err) {
      console.error('Gagal memuat riwayat kasir:', err);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => fetchEmployees(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    fetchHistory();
  }, []);

  const numericAmount = Number(amountSpent || 0);
  const currentBalance = Number(selectedEmp?.remaining_balance || 0);
  const projectedBalance = currentBalance - numericAmount;

  const handleRedeem = async (e) => {
    e.preventDefault();
    if (!selectedEmp) return;
    setError('');
    setSubmitting(true);

    try {
      const res = await api.post('/transactions/redeem', {
        employee_id: selectedEmp.employee_id,
        fiscal_year: fiscalYear,
        merchant_name: merchantName,
        amount_spent: numericAmount,
        notes: notes.trim() || undefined,
      });

      setReceipt(res.data.receipt);
      setAmountSpent('');
      setNotes('');
      await fetchEmployees(search);
      await fetchHistory();
    } catch (err) {
      setError(err.response?.data?.message || 'Transaksi gagal diproses.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReprintFromHistory = (tx) => {
    const balanceAfter = Number(tx.current_remaining_balance || 0);
    setReceipt({
      ...tx,
      employee_name: tx.full_name,
      balance_after: balanceAfter,
      balance_before: null,
    });
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="no-print flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Portal Kasir / Merchant (Unit Produksi &amp; Jasa)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Cari pegawai, periksa saldo voucher bersih aktif tahun {fiscalYear}, dan catat transaksi
            belanja.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
          <Store className="h-4 w-4" />
          <span>Tahun Anggaran Aktif: {fiscalYear}</span>
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kolom Kiri: Pencarian Pegawai */}
        <div className="no-print flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <h3 className="text-sm font-bold text-slate-900">1. Cari &amp; Pilih Pegawai</h3>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ketik nama pegawai atau NIP..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:bg-white"
            />
          </div>

          <div className="mt-3 max-h-[430px] flex-1 space-y-2 overflow-y-auto pr-1">
            {loadingEmp ? (
              <div className="flex items-center justify-center py-10 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-600" />
                Mencari pegawai...
              </div>
            ) : employees.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Pegawai tidak ditemukan.
              </p>
            ) : (
              employees.map((emp) => {
                const isSelected = selectedEmp?.employee_id === emp.employee_id;
                const catMeta = CATEGORY_META[emp.employment_status] || CATEGORY_META.PNS_PPPK;
                const hasBalance = Number(emp.remaining_balance) > 0;

                return (
                  <button
                    key={emp.employee_id}
                    type="button"
                    onClick={() => {
                      setSelectedEmp(emp);
                      setError('');
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/70 ring-2 ring-sky-500/20'
                        : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">{emp.full_name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {emp.nip} • {emp.department}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        {emp.is_active === false && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            NON-AKTIF
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                      <span className="text-slate-500">Saldo Bersih Aktif:</span>
                      <span
                        className={`font-extrabold ${
                          hasBalance ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {formatRupiah(emp.remaining_balance)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Kolom Kanan: Input Transaksi & Struk Bukti */}
        <div className="space-y-6 lg:col-span-7">
          {/* Form POS Kasir */}
          <form
            onSubmit={handleRedeem}
            className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h3 className="text-sm font-bold text-slate-900">2. Input Transaksi Belanja Voucher</h3>

            {!selectedEmp ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
                <UserCheck className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                Pilih pegawai dari daftar di sebelah kiri untuk memulai transaksi.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-medium text-emerald-700">Pegawai Terpilih</p>
                    <p className="text-base font-bold text-slate-900">{selectedEmp.full_name}</p>
                    <p className="text-xs text-slate-500">
                      {selectedEmp.nip} • {selectedEmp.category_label}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs font-medium text-emerald-700">Sisa Saldo Bersih Aktif</p>
                    <p className="text-2xl font-extrabold text-emerald-800">
                      {formatRupiah(currentBalance)}
                    </p>
                  </div>
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Unit Merchant / Kasir
                    </label>
                    <select
                      value={merchantName}
                      onChange={(e) => setMerchantName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-sky-500"
                    >
                      {MERCHANT_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Nominal Belanja (Rp)
                    </label>
                    <input
                      type="number"
                      min="500"
                      step="500"
                      required
                      value={amountSpent}
                      onChange={(e) => setAmountSpent(e.target.value)}
                      placeholder="Masukkan nominal..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[10000, 25000, 50000, 100000, 250000].map((val) => (
                    <button
                      key={val}
                      type="button"
                      disabled={val > currentBalance}
                      onClick={() => setAmountSpent(String(val))}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      {formatRupiah(val)}
                    </button>
                  ))}
                  {currentBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmountSpent(String(currentBalance))}
                      className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                    >
                      Gunakan Semua ({formatRupiah(currentBalance)})
                    </button>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Keterangan Belanja (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Belanja kebutuhan sembako / ATK"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                {numericAmount > 0 && (
                  <div
                    className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-semibold ${
                      projectedBalance < 0
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    <span>Sisa Saldo Setelah Transaksi:</span>
                    <span>
                      {projectedBalance < 0
                        ? 'Saldo Tidak Mencukupi!'
                        : formatRupiah(projectedBalance)}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    numericAmount <= 0 ||
                    projectedBalance < 0 ||
                    selectedEmp.balance_status !== 'ACTIVE' ||
                    selectedEmp.is_active === false
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  <span>Proses Pembayaran Voucher</span>
                </button>
              </div>
            )}
          </form>

          {/* Struk Bukti Transaksi */}
          {receipt && (
            <div className="print-only-card rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 shadow-sm">
              <div className="flex items-start justify-between border-b border-dashed border-slate-300 pb-4">
                <div>
                  <div className="flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="no-print h-4 w-4" />
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Struk Bukti Transaksi Voucher UPJ
                    </span>
                  </div>
                  <h4 className="mt-1 text-lg font-extrabold text-slate-900">
                    {receipt.merchant_name}
                  </h4>
                  <p className="text-xs text-slate-500">
                    No. Ref: <span className="font-mono font-bold">{receipt.reference_code}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Printer className="h-4 w-4" />
                  <span>Cetak Struk</span>
                </button>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Tanggal / Waktu</span>
                  <span className="font-medium text-slate-900">
                    {formatDateTime(receipt.transaction_date)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Nama Pegawai</span>
                  <span className="font-bold text-slate-900">{receipt.employee_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">NIP / Kategori</span>
                  <span className="text-slate-700">
                    {receipt.nip} ({receipt.category_label})
                  </span>
                </div>
                {receipt.notes && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Keterangan</span>
                    <span className="text-slate-700">{receipt.notes}</span>
                  </div>
                )}
                <div className="border-t border-dashed border-slate-300 pt-3 flex justify-between text-sm">
                  <span className="font-bold text-slate-800">Nominal Belanja</span>
                  <span className="font-extrabold text-rose-600">
                    {formatRupiah(receipt.amount_spent)}
                  </span>
                </div>
                {receipt.balance_before !== null && receipt.balance_before !== undefined && (
                  <div className="flex justify-between text-slate-500">
                    <span>Saldo Sebelum Belanja</span>
                    <span>{formatRupiah(receipt.balance_before)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-emerald-700">
                  <span>Sisa Saldo Aktif Saat Ini</span>
                  <span>{formatRupiah(receipt.balance_after)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Riwayat Transaksi Kasir Terbaru */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <Receipt className="h-4 w-4 text-sky-600" />
          <span>Riwayat Transaksi Kasir Terbaru</span>
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Referensi</th>
                <th className="px-3.5 py-2.5 font-semibold">Waktu</th>
                <th className="px-3.5 py-2.5 font-semibold">Pegawai</th>
                <th className="px-3.5 py-2.5 font-semibold">Merchant / Unit</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Nominal Belanja</th>
                <th className="px-3.5 py-2.5 text-center font-semibold">Struk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Belum ada transaksi belanja tercatat.
                  </td>
                </tr>
              ) : (
                history.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-800">
                      {tx.reference_code}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-500">
                      {formatDateTime(tx.transaction_date)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <p className="font-semibold text-slate-900">{tx.full_name}</p>
                      <p className="text-[11px] text-slate-400">{tx.category_label}</p>
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-700">{tx.merchant_name}</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-rose-600">
                      {formatRupiah(tx.amount_spent)}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleReprintFromHistory(tx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Struk</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
