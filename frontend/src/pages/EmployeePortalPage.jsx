import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Percent,
  ShoppingBag,
  CheckCircle2,
  History,
  Receipt,
  Loader2,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import { CATEGORY_META, MONTH_NAMES, formatDateTime, formatRupiah } from '../utils/format';

export default function EmployeePortalPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user?.employee_id) {
      setError('Akun ini belum terhubung ke data pegawai.');
      setLoading(false);
      return;
    }

    setLoading(true);
    api
      .get(`/vouchers/balance/${user.employee_id}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Gagal memuat informasi saldo voucher.'))
      .finally(() => setLoading(false));
  }, [user?.employee_id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Memuat saldo voucher Anda...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error || 'Data saldo tidak tersedia.'}</span>
        </div>
      </div>
    );
  }

  const catMeta = CATEGORY_META[data.employee.employment_status] || CATEGORY_META.PNS_PPPK;
  const bal = data.current_balance;
  const taxPct = data.tax_config?.default_percentage ?? 25;

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Hero Saldo Aktif Bersih */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 p-6 text-white shadow-xl sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                Tahun Anggaran {data.fiscal_year}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-200">
                {catMeta.label} ({data.employee.employment_type || '-'}) • NIP: {data.employee.nip}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-amber-300">
                Hak Bulanan: {formatRupiah(data.employee.monthly_voucher_amount)}/bln
              </span>
            </div>
            <h2 className="text-2xl font-extrabold sm:text-3xl">{data.employee.full_name}</h2>
            <p className="text-xs text-slate-300">
              {data.employee.job_function || data.employee.department} • Keaktifan:{' '}
              <strong className={data.employee.is_active ? 'text-emerald-300' : 'text-rose-300'}>
                {data.employee.is_active ? 'AKTIF' : 'NON-AKTIF'}
              </strong>{' '}
              • Status Saldo: <strong className="text-emerald-300">{bal.status}</strong>
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-6 py-4 backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Saldo Aktif Siap Dibelanjakan (Netto)
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {formatRupiah(bal.remaining_balance)}
            </p>
            <p className="mt-1 text-[11px] text-slate-300">
              Hangus otomatis jika tidak dibelanjakan hingga 31 Desember {data.fiscal_year}
            </p>
          </div>
        </div>
      </div>

      {/* Rincian Bruto vs Pajak 25% */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Bruto (Sisa Voucher)"
          value={formatRupiah(bal.total_gross)}
          subtitle="Total nilai sebelum potongan"
          icon={Wallet}
          tone="slate"
        />
        <StatCard
          title={`Potongan Pajak & Ops (${taxPct}%)`}
          value={formatRupiah(bal.total_tax)}
          subtitle="Potongan operasional & pajak"
          icon={Percent}
          tone="amber"
        />
        <StatCard
          title="Saldo Bersih Diterima"
          value={formatRupiah(bal.total_net_allocated)}
          subtitle="Akumulasi hak belanja tahun berjalan"
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          title="Total Belanja UPJ"
          value={formatRupiah(bal.total_used)}
          subtitle={`${data.transactions.length} transaksi tercatat`}
          icon={ShoppingBag}
          tone="blue"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Riwayat Transaksi Belanja */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Receipt className="h-4 w-4 text-sky-600" />
            <span>Riwayat Transaksi Belanja ({data.fiscal_year})</span>
          </h3>

          {data.transactions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Anda belum memiliki transaksi belanja di tahun {data.fiscal_year}.
            </div>
          ) : (
            <div className="space-y-3">
              {data.transactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-start justify-between rounded-xl border border-slate-200 p-3.5 transition hover:bg-slate-50"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">{tx.merchant_name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      Ref: {tx.reference_code}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatDateTime(tx.transaction_date)}
                    </p>
                    {tx.notes && <p className="mt-1 text-xs text-slate-600">{tx.notes}</p>}
                  </div>
                  <span className="inline-flex items-center text-sm font-extrabold text-rose-600">
                    <ArrowDownRight className="mr-0.5 h-4 w-4" />
                    {formatRupiah(tx.amount_spent)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Rincian Alokasi & Migrasi */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wallet className="h-4 w-4 text-emerald-600" />
            <span>Rincian Alokasi &amp; Potongan Pajak ({data.fiscal_year})</span>
          </h3>

          {data.allocations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              Belum ada alokasi masuk di tahun {data.fiscal_year}.
            </div>
          ) : (
            <div className="space-y-3">
              {data.allocations.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200 p-3.5 transition hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        a.source_type === 'HISTORICAL_IMPORT'
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {a.source_type === 'HISTORICAL_IMPORT'
                        ? 'Migrasi Saldo Awal'
                        : `Distribusi ${a.period_month ? MONTH_NAMES[a.period_month - 1] : 'Reguler'}`}
                    </span>
                    <span className="inline-flex items-center text-sm font-extrabold text-emerald-700">
                      <ArrowUpRight className="mr-0.5 h-4 w-4" />
                      {formatRupiah(a.net_amount)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                    <span>Bruto: {formatRupiah(a.gross_amount)}</span>
                    <span className="text-right text-amber-700">
                      Pajak {a.tax_percentage}%: -{formatRupiah(a.tax_amount)}
                    </span>
                  </div>
                  {a.notes && <p className="mt-1 text-[11px] text-slate-400">{a.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Arsip Saldo Hangus Tahun-Tahun Sebelumnya */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <History className="h-4 w-4 text-rose-600" />
            <span>Arsip Saldo Tahun-Tahun Sebelumnya (Cut-Off 31 Desember)</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Catatan sisa voucher yang telah ditutup dan hangus pada pergantian tahun anggaran.
          </p>
        </div>

        {data.historical_years.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
            Belum ada arsip saldo tahun anggaran sebelumnya.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tahun Anggaran</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Bruto</th>
                  <th className="px-4 py-3 text-right font-semibold">Pajak &amp; Ops</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo Bersih</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Dibelanjakan</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo Hangus (Expired)</th>
                  <th className="px-4 py-3 text-center font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.historical_years.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-slate-900">{h.fiscal_year}</td>
                    <td className="px-4 py-3 text-right">{formatRupiah(h.total_gross)}</td>
                    <td className="px-4 py-3 text-right text-amber-700">
                      {formatRupiah(h.total_tax)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {formatRupiah(h.total_net_allocated)}
                    </td>
                    <td className="px-4 py-3 text-right text-sky-700">
                      {formatRupiah(h.total_used)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-rose-600">
                      {formatRupiah(h.expired_amount)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                        {h.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
