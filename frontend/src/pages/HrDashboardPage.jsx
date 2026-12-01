import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Percent,
  CheckCircle,
  ShoppingBag,
  Users,
  Send,
  FileSpreadsheet,
  History,
  Settings,
  Loader2,
  Calendar,
} from 'lucide-react';
import api from '../api/client';
import StatCard from '../components/StatCard';
import EmployeeDetailModal from '../components/EmployeeDetailModal';
import BalancesTab from '../components/hr/BalancesTab';
import DistributeTab from '../components/hr/DistributeTab';
import ImportExcelTab from '../components/hr/ImportExcelTab';
import AuditResetTab from '../components/hr/AuditResetTab';
import { CATEGORY_META, formatRupiah } from '../utils/format';

const TABS = [
  { id: 'balances', label: 'Data Saldo Pegawai', icon: Users },
  { id: 'distribute', label: 'Distribusi Voucher', icon: Send },
  { id: 'import', label: 'Import Excel & NIP', icon: FileSpreadsheet },
  { id: 'audit', label: 'Audit Log & Reset Tahunan', icon: History },
];

export default function HrDashboardPage() {
  const [activeTab, setActiveTab] = useState('balances');
  const [fiscalYear, setFiscalYear] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);

  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [taxRateInput, setTaxRateInput] = useState('25');
  const [savingTax, setSavingTax] = useState(false);

  const fetchSummary = async (yearParam) => {
    setLoading(true);
    try {
      const res = await api.get('/dashboard/summary', {
        params: yearParam ? { fiscalYear: yearParam } : undefined,
      });
      setSummary(res.data);
      if (!fiscalYear) {
        setFiscalYear(res.data.fiscal_year);
      }
      setTaxRateInput(String(res.data.tax_config?.default_percentage ?? 25));
    } catch (err) {
      console.error('Gagal memuat ringkasan dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary(fiscalYear);
  }, [fiscalYear, refreshKey]);

  const triggerRefresh = () => setRefreshKey((k) => k + 1);

  const handleSaveTaxConfig = async (e) => {
    e.preventDefault();
    setSavingTax(true);
    try {
      await api.put('/vouchers/tax-config', {
        fiscal_year: summary?.fiscal_year || fiscalYear,
        default_percentage: Number(taxRateInput),
        tax_name: `Operasional & Pajak ${taxRateInput}%`,
      });
      setTaxModalOpen(false);
      triggerRefresh();
    } catch (err) {
      alert(err.response?.data?.message || 'Gagal memperbarui tarif pajak.');
    } finally {
      setSavingTax(false);
    }
  };

  const activeYear = summary?.fiscal_year || fiscalYear || 2026;
  const taxPct = summary?.tax_config?.default_percentage ?? 25;

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header & Filter Tahun Anggaran */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Dashboard HR &amp; Keuangan Voucher
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Data gabungan NIP &amp; saldo voucher • Jatah bulanan: PNS &amp; PPPK Rp60.000, lainnya
            Rp30.000 • Pajak {taxPct}%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
            <Calendar className="h-4 w-4 text-slate-500" />
            <span className="text-xs font-medium text-slate-500">Tahun:</span>
            <select
              value={activeYear}
              onChange={(e) => setFiscalYear(Number(e.target.value))}
              className="bg-transparent text-xs font-bold text-slate-900 outline-none"
            >
              {(summary?.available_years || [activeYear]).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {summary?.year_status === 'EXPIRED_RESET' ? (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                CLOSED
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                ACTIVE
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setTaxModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <Settings className="h-4 w-4 text-amber-600" />
            <span>Tarif Pajak: {taxPct}%</span>
          </button>
        </div>
      </div>

      {/* Ringkasan KPI Utama */}
      {loading && !summary ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
          Memuat statistik voucher...
        </div>
      ) : (
        summary && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                title="Total Bruto (Sisa Voucher)"
                value={formatRupiah(summary.totals.total_gross)}
                subtitle={`${summary.totals.active_employees_count} aktif • ${summary.totals.inactive_employees_count} non-aktif`}
                icon={Wallet}
                tone="slate"
              />
              <StatCard
                title={`Potongan Pajak & Ops (${taxPct}%)`}
                value={formatRupiah(summary.totals.total_tax)}
                subtitle={`Est. jatah bulanan: ${formatRupiah(summary.totals.monthly_budget_estimate)}/bln`}
                icon={Percent}
                tone="amber"
              />
              <StatCard
                title="Total Saldo Bersih (Netto)"
                value={formatRupiah(summary.totals.total_net_allocated)}
                subtitle={`Terpakai: ${formatRupiah(summary.totals.total_used)} (${summary.total_transactions} trx)`}
                icon={ShoppingBag}
                tone="blue"
              />
              <StatCard
                title={
                  summary.year_status === 'EXPIRED_RESET'
                    ? 'Total Saldo Hangus (Cut-Off)'
                    : 'Sisa Saldo Aktif Siap Belanja'
                }
                value={
                  summary.year_status === 'EXPIRED_RESET'
                    ? formatRupiah(summary.totals.expired_amount)
                    : formatRupiah(summary.totals.remaining_balance)
                }
                subtitle={`${summary.totals.active_holders_count} pegawai masih memiliki saldo`}
                icon={CheckCircle}
                tone={summary.year_status === 'EXPIRED_RESET' ? 'rose' : 'emerald'}
              />
            </div>

            {/* Ringkasan per 3 Kategori Pegawai */}
            <div className="grid gap-4 md:grid-cols-3">
              {summary.categories.map((cat) => {
                const meta = CATEGORY_META[cat.employment_status] || CATEGORY_META.PNS_PPPK;
                return (
                  <div
                    key={cat.employment_status}
                    className={`rounded-2xl border border-slate-200 border-t-4 bg-white p-5 shadow-sm ${meta.accentBorder}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}
                        >
                          {cat.label}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {formatRupiah(cat.monthly_rate)}/bln
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">
                        {cat.active_employees_count} Aktif
                        {cat.inactive_employees_count > 0
                          ? ` • ${cat.inactive_employees_count} Non-Aktif`
                          : ''}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Total Bruto</span>
                        <span className="font-semibold text-slate-800">
                          {formatRupiah(cat.total_gross)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-amber-700">Potongan Ops &amp; Pajak</span>
                        <span className="font-semibold text-amber-700">
                          {formatRupiah(cat.total_tax)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Saldo Bersih (Netto)</span>
                        <span className="font-semibold text-slate-900">
                          {formatRupiah(cat.total_net_allocated)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sky-700">Terpakai UPJ</span>
                        <span className="font-semibold text-sky-700">
                          {formatRupiah(cat.total_used)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-100 pt-2 text-sm">
                        <span className="font-bold text-slate-900">
                          {summary.year_status === 'EXPIRED_RESET'
                            ? 'Saldo Hangus'
                            : 'Sisa Saldo Aktif'}
                        </span>
                        <span
                          className={`font-extrabold ${
                            summary.year_status === 'EXPIRED_RESET'
                              ? 'text-rose-600'
                              : 'text-emerald-700'
                          }`}
                        >
                          {summary.year_status === 'EXPIRED_RESET'
                            ? formatRupiah(cat.expired_amount)
                            : formatRupiah(cat.remaining_balance)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )
      )}

      {/* Navigasi Tab */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Konten Tab Aktif */}
      <div>
        {activeTab === 'balances' && (
          <BalancesTab
            fiscalYear={activeYear}
            refreshKey={refreshKey}
            onSelectEmployee={(empId) => setSelectedEmployeeId(empId)}
            onDataMutated={triggerRefresh}
          />
        )}
        {activeTab === 'distribute' && (
          <DistributeTab
            fiscalYear={activeYear}
            defaultTaxPct={taxPct}
            onSuccess={triggerRefresh}
          />
        )}
        {activeTab === 'import' && (
          <ImportExcelTab fiscalYear={activeYear} onSuccess={triggerRefresh} />
        )}
        {activeTab === 'audit' && (
          <AuditResetTab
            fiscalYear={activeYear}
            refreshKey={refreshKey}
            onResetCompleted={(newYr) => {
              setFiscalYear(newYr);
              triggerRefresh();
            }}
          />
        )}
      </div>

      {/* Modal Detail Pegawai */}
      {selectedEmployeeId && (
        <EmployeeDetailModal
          employeeId={selectedEmployeeId}
          fiscalYear={activeYear}
          onClose={() => setSelectedEmployeeId(null)}
          onStatusChanged={triggerRefresh}
        />
      )}

      {/* Modal Pengaturan Tarif Pajak per Tahun Anggaran */}
      {taxModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveTaxConfig}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h4 className="text-base font-bold text-slate-900">
              Konfigurasi Pajak Tahun {activeYear}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              Tarif ini digunakan sebagai default potongan operasional &amp; pajak untuk distribusi
              baru di tahun {activeYear}.
            </p>
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Persentase Potongan (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                required
                value={taxRateInput}
                onChange={(e) => setTaxRateInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTaxModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingTax}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingTax ? 'Menyimpan...' : 'Simpan Tarif'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
