import React, { useEffect, useState } from 'react';
import {
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Search,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import api from '../../api/client';
import { ACTION_META, formatDateTime, formatRupiah } from '../../utils/format';

export default function AuditResetTab({ fiscalYear, refreshKey, onResetCompleted }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [closingYear, setClosingYear] = useState(fiscalYear);
  const [newYear, setNewYear] = useState(fiscalYear + 1);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFeedback, setResetFeedback] = useState(null);

  useEffect(() => {
    setClosingYear(fiscalYear);
    setNewYear(fiscalYear + 1);
  }, [fiscalYear]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vouchers/audit-logs', {
        params: {
          fiscalYear,
          actionType: actionFilter,
          search: search.trim() || undefined,
          limit: 150,
        },
      });
      setLogs(res.data.logs || []);
    } catch (err) {
      console.error('Gagal memuat audit log:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(fetchLogs, 220);
    return () => clearTimeout(timer);
  }, [fiscalYear, actionFilter, search, refreshKey]);

  const handleExecuteReset = async () => {
    setResetting(true);
    setResetFeedback(null);
    try {
      const res = await api.post('/vouchers/yearly-reset', {
        closing_year: Number(closingYear),
        new_year: Number(newYear),
      });
      setConfirmOpen(false);
      setResetFeedback({
        type: 'success',
        text: `${res.data.message} (${res.data.reset_accounts} akun ditutup, total saldo hangus: ${formatRupiah(res.data.total_expired_amount)})`,
      });
      onResetCompleted?.(Number(newYear));
    } catch (err) {
      setConfirmOpen(false);
      setResetFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal menjalankan reset tahunan.',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Panel Simulasi & Eksekusi Reset Akhir Tahun */}
      <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-amber-50/40 p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
              <Clock className="h-3.5 w-3.5" />
              <span>Jadwal Cron Otomatis: 1 Januari Pukul 00:01 WIB</span>
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Cut-Off Reset Akhir Tahun ke Rp0 (sp_yearly_voucher_reset)
            </h3>
            <p className="max-w-2xl text-xs text-slate-600">
              Menutup seluruh sisa saldo aktif tahun anggaran lama menjadi <code>expired_amount</code>{' '}
              (status <code>EXPIRED_RESET</code>) dan menginisialisasi saldo awal <strong>Rp0</strong>{' '}
              pada tahun anggaran baru bagi seluruh pegawai aktif.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Tahun Tutup
              </label>
              <input
                type="number"
                value={closingYear}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setClosingYear(val);
                  setNewYear(val + 1);
                }}
                className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Tahun Baru (Rp0)
              </label>
              <input
                type="number"
                value={newYear}
                onChange={(e) => setNewYear(Number(e.target.value))}
                className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Eksekusi Cut-Off Reset</span>
            </button>
          </div>
        </div>

        {resetFeedback && (
          <div
            className={`mt-4 flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
              resetFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {resetFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{resetFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Cut-Off */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Konfirmasi Reset Tahunan {closingYear} &rarr; {newYear}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Seluruh sisa saldo aktif tahun <strong>{closingYear}</strong> akan diubah menjadi{' '}
                  <strong>Rp0</strong> (dipindahkan ke <code>expired_amount</code> dengan status{' '}
                  <code>EXPIRED_RESET</code>), dan tahun <strong>{newYear}</strong> akan dibuka dari{' '}
                  <strong>Rp0</strong>. Lanjutkan?
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={resetting}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteReset}
                disabled={resetting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Ya, Jalankan Cut-Off</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabel Audit Log */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Riwayat Audit Log Mutasi Saldo ({fiscalYear})
            </h4>
            <p className="text-xs text-slate-500">
              Catatan otomatis dari trigger PostgreSQL setiap migrasi, distribusi, belanja, dan reset.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari pegawai/deskripsi..."
                className="rounded-xl border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium outline-none"
            >
              <option value="ALL">Semua Aktivitas</option>
              <option value="HISTORICAL_IMPORT">Migrasi Excel</option>
              <option value="ALLOCATION_REGULAR">Distribusi Voucher</option>
              <option value="REDEEM">Belanja UPJ</option>
              <option value="YEARLY_RESET">Reset Akhir Tahun</option>
              <option value="NEW_YEAR_INIT">Inisialisasi Rp0</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Waktu</th>
                <th className="px-3.5 py-2.5 font-semibold">Pegawai</th>
                <th className="px-3.5 py-2.5 font-semibold">Aksi</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Saldo Sebelum</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Saldo Sesudah</th>
                <th className="px-3.5 py-2.5 font-semibold">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-emerald-600" />
                    Memuat audit log...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Belum ada riwayat mutasi pada tahun anggaran {fiscalYear}.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const meta = ACTION_META[log.action_type] || {
                    label: log.action_type,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-500">
                        {formatDateTime(log.logged_at)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-slate-900">{log.full_name}</p>
                        <p className="text-[11px] text-slate-400">{log.nip}</p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right text-slate-600">
                        {formatRupiah(log.balance_before)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-bold text-slate-900">
                        {formatRupiah(log.balance_after)}
                      </td>
                      <td className="max-w-md px-3.5 py-2.5 text-slate-600">
                        {log.description}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
