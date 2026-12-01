import React, { useEffect, useState } from 'react';
import {
  X,
  Loader2,
  Wallet,
  Receipt,
  History,
  ArrowDownRight,
  UserX,
  UserCheck,
  Briefcase,
  Calendar,
} from 'lucide-react';
import api from '../api/client';
import { CATEGORY_META, formatDate, formatDateTime, formatRupiah } from '../utils/format';

export default function EmployeeDetailModal({ employeeId, fiscalYear, onClose, onStatusChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState('');

  const loadDetail = () => {
    if (!employeeId) return;
    setLoading(true);
    setError('');
    api
      .get(`/vouchers/balance/${employeeId}`, { params: { fiscalYear } })
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Gagal memuat detail pegawai.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDetail();
  }, [employeeId, fiscalYear]);

  const handleToggleStatus = async () => {
    if (!data?.employee) return;
    setToggling(true);
    try {
      await api.patch(`/vouchers/employees/${data.employee.id}/status`, {
        is_active: !data.employee.is_active,
        fiscal_year: data.fiscal_year,
      });
      loadDetail();
      onStatusChanged?.();
    } catch (err) {
      alert(err.response?.data?.message || 'Gagal mengubah status pegawai.');
    } finally {
      setToggling(false);
    }
  };

  if (!employeeId) return null;

  const catMeta = CATEGORY_META[data?.employee?.employment_status] || CATEGORY_META.PNS_PPPK;
  const emp = data?.employee;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">
                {emp ? emp.full_name : 'Rincian Voucher Pegawai'}
              </h3>
              {emp && (
                emp.is_active ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    <UserCheck className="h-3 w-3" />
                    AKTIF
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    <UserX className="h-3 w-3" />
                    NON-AKTIF
                  </span>
                )
              )}
            </div>
            {emp && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-700">NIP: {emp.nip}</span>
                <span>•</span>
                <span className={`rounded-full border px-2 py-0.5 font-medium ${catMeta.badgeClass}`}>
                  {catMeta.label} ({emp.employment_type || '-'})
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                  <Briefcase className="h-3 w-3" />
                  {emp.job_function || emp.department}
                </span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                  Jatah/Bln: {formatRupiah(emp.monthly_voucher_amount)}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {emp && onStatusChanged && (
              <button
                type="button"
                onClick={handleToggleStatus}
                disabled={toggling}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  emp.is_active
                    ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                {toggling
                  ? 'Memproses...'
                  : emp.is_active
                  ? 'Non-Aktifkan'
                  : 'Aktifkan Kembali'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="max-h-[calc(90vh-90px)] overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Memuat rincian saldo dan riwayat...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {error}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Info Kepegawaian & Status Non-Aktif */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    Diterima Kerja: <strong>{formatDate(emp.hire_date)}</strong>
                  </span>
                  {emp.resign_date && (
                    <span className="inline-flex items-center gap-1.5 text-rose-700">
                      <Calendar className="h-3.5 w-3.5" />
                      Berhenti Kerja: <strong>{formatDate(emp.resign_date)}</strong>
                    </span>
                  )}
                </div>
                {!emp.is_active && (
                  <span className="font-medium text-slate-700">
                    Pegawai Non-Aktif tidak menerima penambahan bulanan, namun rincian saldo tetap tersimpan.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs text-slate-500">Total Bruto ({data.fiscal_year})</p>
                  <p className="mt-1 text-base font-bold text-slate-900">
                    {formatRupiah(data.current_balance.total_gross)}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                  <p className="text-xs text-amber-700">
                    Pajak &amp; Ops ({data.tax_config.default_percentage}%)
                  </p>
                  <p className="mt-1 text-base font-bold text-amber-800">
                    {formatRupiah(data.current_balance.total_tax)}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
                  <p className="text-xs text-sky-700">Total Terpakai</p>
                  <p className="mt-1 text-base font-bold text-sky-900">
                    {formatRupiah(data.current_balance.total_used)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                  <p className="text-xs text-emerald-700">Sisa Saldo ({data.fiscal_year})</p>
                  <p className="mt-1 text-base font-bold text-emerald-800">
                    {formatRupiah(data.current_balance.remaining_balance)}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <h4 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-800">
                    <Wallet className="h-4 w-4 text-emerald-600" />
                    Riwayat Alokasi &amp; Migrasi ({data.fiscal_year})
                  </h4>
                  {data.allocations.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                      Belum ada alokasi voucher di tahun {data.fiscal_year}.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.allocations.map((a) => (
                        <div key={a.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>
                              {a.source_type === 'HISTORICAL_IMPORT'
                                ? 'Migrasi Saldo Awal'
                                : `Distribusi Reguler${a.period_month ? ` (Bln ${a.period_month})` : ''}`}
                            </span>
                            <span className="text-emerald-700">+{formatRupiah(a.net_amount)}</span>
                          </div>
                          <p className="mt-1 text-slate-500">
                            Bruto {formatRupiah(a.gross_amount)} • Potongan {a.tax_percentage}% ({formatRupiah(a.tax_amount)})
                          </p>
                          {a.notes && <p className="mt-1 text-slate-400">{a.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-800">
                    <Receipt className="h-4 w-4 text-sky-600" />
                    Riwayat Belanja ({data.fiscal_year})
                  </h4>
                  {data.transactions.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                      Belum ada transaksi belanja di tahun {data.fiscal_year}.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.transactions.map((t) => (
                        <div key={t.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>{t.merchant_name}</span>
                            <span className="flex items-center text-rose-600">
                              <ArrowDownRight className="mr-0.5 h-3.5 w-3.5" />
                              {formatRupiah(t.amount_spent)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-500">
                            Ref: {t.reference_code} • {formatDateTime(t.transaction_date)}
                          </p>
                          {t.notes && <p className="mt-1 text-slate-400">{t.notes}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h4 className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <History className="h-4 w-4 text-slate-600" />
                  Arsip Tahun Sebelumnya
                </h4>
                {data.historical_years.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    Tidak ada arsip saldo tahun sebelumnya.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Tahun</th>
                          <th className="px-3 py-2 font-semibold">Netto Diterima</th>
                          <th className="px-3 py-2 font-semibold">Terpakai</th>
                          <th className="px-3 py-2 font-semibold">Saldo Hangus</th>
                          <th className="px-3 py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.historical_years.map((h) => (
                          <tr key={h.id}>
                            <td className="px-3 py-2 font-bold text-slate-800">{h.fiscal_year}</td>
                            <td className="px-3 py-2">{formatRupiah(h.total_net_allocated)}</td>
                            <td className="px-3 py-2">{formatRupiah(h.total_used)}</td>
                            <td className="px-3 py-2 font-semibold text-rose-600">
                              {formatRupiah(h.expired_amount)}
                            </td>
                            <td className="px-3 py-2">
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                                {h.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
