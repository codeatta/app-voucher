import React, { useEffect, useState } from 'react';
import {
  Search,
  Download,
  Eye,
  Loader2,
  Filter,
  UserCheck,
  UserX,
  Power,
} from 'lucide-react';
import api from '../../api/client';
import { CATEGORY_META, formatRupiah } from '../../utils/format';

export default function BalancesTab({ fiscalYear, refreshKey, onSelectEmployee, onDataMutated }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [onlyPositive, setOnlyPositive] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [deactivatingBulk, setDeactivatingBulk] = useState(false);

  const fetchBalances = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vouchers/balances', {
        params: {
          fiscalYear,
          status: statusFilter,
          activeFilter,
          search: search.trim() || undefined,
          onlyPositive: onlyPositive ? 'true' : undefined,
        },
      });
      setRows(res.data.rows || []);
    } catch (err) {
      console.error('Gagal memuat data saldo:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(fetchBalances, 220);
    return () => clearTimeout(timer);
  }, [fiscalYear, statusFilter, activeFilter, search, onlyPositive, refreshKey]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await api.get('/vouchers/export-excel', {
        params: {
          fiscalYear,
          status: statusFilter,
          activeFilter,
          search: search.trim() || undefined,
        },
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `LAPORAN_SALDO_VOUCHER_${fiscalYear}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.response?.data?.message || 'Gagal mengekspor laporan Excel.');
    } finally {
      setExporting(false);
    }
  };

  const handleToggleEmployee = async (row) => {
    setTogglingId(row.employee_id);
    try {
      await api.patch(`/vouchers/employees/${row.employee_id}/status`, {
        is_active: !row.is_active,
        fiscal_year: fiscalYear,
      });
      await fetchBalances();
      onDataMutated?.();
    } catch (err) {
      alert(err.response?.data?.message || 'Gagal mengubah status pegawai.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeactivateZero = async () => {
    const confirmed = window.confirm(
      `Tandai seluruh pegawai aktif yang sisa saldonya Rp0 pada tahun ${fiscalYear} menjadi Non-Aktif? Rincian saldo mereka tetap tersimpan dan dapat dilihat kembali.`
    );
    if (!confirmed) return;

    setDeactivatingBulk(true);
    try {
      const res = await api.post('/vouchers/employees/deactivate-no-voucher', {
        fiscal_year: fiscalYear,
        include_zero_remaining: true,
      });
      alert(res.data.message);
      await fetchBalances();
      onDataMutated?.();
    } catch (err) {
      alert(err.response?.data?.message || 'Gagal menonaktifkan pegawai saldo Rp0.');
    } finally {
      setDeactivatingBulk(false);
    }
  };

  const totals = rows.reduce(
    (acc, r) => ({
      gross: acc.gross + Number(r.total_gross || 0),
      tax: acc.tax + Number(r.total_tax || 0),
      net: acc.net + Number(r.total_net_allocated || 0),
      used: acc.used + Number(r.total_used || 0),
      rem: acc.rem + Number(r.remaining_balance || 0),
      exp: acc.exp + Number(r.expired_amount || 0),
    }),
    { gross: 0, tax: 0, net: 0, used: 0, rem: 0, exp: 0 }
  );

  return (
    <div className="space-y-4">
      {/* Toolbar Pencarian & Filter */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama pegawai, NIP, atau status (PNS/PPPK/GTT/PTT)..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDeactivateZero}
              disabled={deactivatingBulk}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 disabled:opacity-60"
            >
              {deactivatingBulk ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserX className="h-3.5 w-3.5" />
              )}
              <span>Non-Aktifkan Saldo Rp0</span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="mr-1 h-4 w-4 text-slate-400" />
            {[
              { id: 'ALL', label: 'Semua Kategori' },
              { id: 'PNS_PPPK', label: 'PNS & PPPK (60rb/bln)' },
              { id: 'PPPK_PW', label: 'PPPK PW (30rb/bln)' },
              { id: 'NON_ASN', label: 'NON ASN (30rb/bln)' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === item.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {[
                { id: 'ALL', label: 'Semua' },
                { id: 'ACTIVE', label: 'Aktif' },
                { id: 'INACTIVE', label: 'Non-Aktif' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveFilter(st.id)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    activeFilter === st.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={onlyPositive}
                onChange={(e) => setOnlyPositive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Hanya saldo &gt; Rp0</span>
            </label>
          </div>
        </div>
      </div>

      {/* Tabel Data Saldo Pegawai */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3.5 py-3 font-semibold">No.</th>
                <th className="px-3.5 py-3 font-semibold">Pegawai &amp; NIP</th>
                <th className="px-3.5 py-3 font-semibold">Kategori / Jatah Bln</th>
                <th className="px-3.5 py-3 text-center font-semibold">Keaktifan</th>
                <th className="px-3.5 py-3 text-right font-semibold">Bruto</th>
                <th className="px-3.5 py-3 text-right font-semibold">Pajak 25%</th>
                <th className="px-3.5 py-3 text-right font-semibold">Netto</th>
                <th className="px-3.5 py-3 text-right font-semibold">Terpakai</th>
                <th className="px-3.5 py-3 text-right font-semibold">Sisa Saldo</th>
                <th className="px-3.5 py-3 text-center font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-emerald-600" />
                    Memuat data saldo pegawai...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    Tidak ada data pegawai yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const catMeta = CATEGORY_META[row.employment_status] || CATEGORY_META.PNS_PPPK;
                  const isActive = row.is_active !== false;
                  return (
                    <tr
                      key={row.employee_id}
                      className={`transition hover:bg-slate-50/90 ${
                        !isActive ? 'bg-slate-50/50 text-slate-500' : ''
                      }`}
                    >
                      <td className="px-3.5 py-3 text-slate-500">{index + 1}</td>
                      <td className="px-3.5 py-3">
                        <p className={`font-semibold ${isActive ? 'text-slate-900' : 'text-slate-600'}`}>
                          {row.full_name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {row.nip} • {row.employment_type || '-'} • {row.job_function || row.department}
                        </p>
                      </td>
                      <td className="px-3.5 py-3">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          {formatRupiah(row.monthly_voucher_amount)}/bln
                        </p>
                      </td>
                      <td className="px-3.5 py-3 text-center">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <UserCheck className="h-3 w-3" />
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            <UserX className="h-3 w-3" />
                            Non-Aktif
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right font-medium text-slate-700">
                        {formatRupiah(row.total_gross)}
                      </td>
                      <td className="px-3.5 py-3 text-right text-amber-700">
                        {formatRupiah(row.total_tax)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-medium text-slate-800">
                        {formatRupiah(row.total_net_allocated)}
                      </td>
                      <td className="px-3.5 py-3 text-right text-sky-700">
                        {formatRupiah(row.total_used)}
                      </td>
                      <td
                        className={`px-3.5 py-3 text-right font-bold ${
                          Number(row.remaining_balance) > 0 ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {formatRupiah(row.remaining_balance)}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectEmployee(row.employee_id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            title="Lihat rincian saldo"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Rincian</span>
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === row.employee_id}
                            onClick={() => handleToggleEmployee(row)}
                            title={isActive ? 'Ubah menjadi Non-Aktif' : 'Aktifkan kembali'}
                            className={`rounded-lg border p-1.5 transition ${
                              isActive
                                ? 'border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {togglingId === row.employee_id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Power className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && !loading && (
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td colSpan={4} className="px-3.5 py-3">
                    JUMLAH ({rows.length} Pegawai)
                  </td>
                  <td className="px-3.5 py-3 text-right">{formatRupiah(totals.gross)}</td>
                  <td className="px-3.5 py-3 text-right text-amber-800">{formatRupiah(totals.tax)}</td>
                  <td className="px-3.5 py-3 text-right">{formatRupiah(totals.net)}</td>
                  <td className="px-3.5 py-3 text-right text-sky-800">{formatRupiah(totals.used)}</td>
                  <td className="px-3.5 py-3 text-right text-emerald-800">{formatRupiah(totals.rem)}</td>
                  <td className="px-3.5 py-3 text-center text-[11px] font-normal text-slate-500">
                    {totals.exp > 0 ? `Hangus: ${formatRupiah(totals.exp)}` : ''}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
