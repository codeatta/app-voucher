import React, { useState } from 'react';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Download,
  Loader2,
  Save,
  Trash2,
  Database,
} from 'lucide-react';
import api from '../../api/client';
import { formatRupiah } from '../../utils/format';

export default function ImportExcelTab({ fiscalYear, onSuccess }) {
  const [file, setFile] = useState(null);
  const [targetYear, setTargetYear] = useState(fiscalYear);
  const [notes, setNotes] = useState('Migrasi Saldo Awal Multi-Sheet Excel');
  const [dragActive, setDragActive] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Master NIP CSV/Excel Merge state
  const [nipFile, setNipFile] = useState(null);
  const [deactivateNoVoucher, setDeactivateNoVoucher] = useState(true);
  const [mergingNip, setMergingNip] = useState(false);
  const [nipFeedback, setNipFeedback] = useState(null);

  const handleFileSelect = async (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setFeedback(null);
    setLoadingPreview(true);
    setPreviewData(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('fiscal_year', String(targetYear));

      const res = await api.post('/vouchers/import-excel/preview', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreviewData(res.data);
      setActiveSheetIdx(0);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal membaca file Excel. Pastikan format 3 sheet valid.',
      });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      handleFileSelect(dropped);
    }
  };

  const handleCommitImport = async () => {
    if (!file) return;
    setCommitting(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('fiscal_year', String(targetYear));
      formData.append('notes', notes);

      const res = await api.post('/vouchers/import-excel', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setFeedback({
        type: 'success',
        text: `${res.data.message} Total Saldo Netto masuk: ${formatRupiah(res.data.total_net_imported)}.`,
      });
      setPreviewData(null);
      setFile(null);
      onSuccess?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal menyimpan data import ke database.',
      });
    } finally {
      setCommitting(false);
    }
  };

  const handleMergeNip = async (e) => {
    e.preventDefault();
    if (!nipFile) return;
    setMergingNip(true);
    setNipFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', nipFile);
      formData.append('fiscal_year', String(targetYear));
      formData.append('deactivate_without_voucher', String(deactivateNoVoucher));

      const res = await api.post('/vouchers/import-master-nip', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setNipFeedback({
        type: 'success',
        text: res.data.message,
      });
      setNipFile(null);
      onSuccess?.();
    } catch (err) {
      setNipFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal menggabungkan file Master NIP.',
      });
    } finally {
      setMergingNip(false);
    }
  };

  const downloadBlob = async (endpoint, filename) => {
    try {
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Gagal mengunduh file contoh.');
    }
  };

  const currentSheet = previewData?.sheets?.[activeSheetIdx];

  return (
    <div className="space-y-6">
      {/* Bagian 1: Import Saldo Voucher 3 Sheet (.xlsx) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              1. Import Saldo Awal &amp; Migrasi Multi-Sheet (.xlsx)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Mendukung 3 sheet kategori (PNS &amp; PPPK, PPPK PW, NON ASN). Membaca mulai baris ke-4,
              mengabaikan kolom pemisah, dan berhenti otomatis sebelum JUMLAH / tanda tangan.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadBlob('/vouchers/sample-excel', 'DATA SISA VOUCHER GURU & KARYAWAN.xlsx')
            }
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>Unduh Contoh .xlsx (3 Sheet)</span>
          </button>
        </div>

        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Masuk ke Tahun Anggaran Aktif
            </label>
            <input
              type="number"
              value={targetYear}
              onChange={(e) => setTargetYear(Number(e.target.value))}
              min={2020}
              max={2099}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Keterangan Audit (HISTORICAL_IMPORT)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={`mb-4 flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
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

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragActive
              ? 'border-emerald-500 bg-emerald-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-emerald-400'
          }`}
        >
          <UploadCloud className="h-10 w-10 text-emerald-600" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            Seret &amp; lepas file <span className="text-emerald-700">.xlsx</span> di sini
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Format: DATA SISA VOUCHER GURU &amp; KARYAWAN.xlsx (maks. 10MB)
          </p>

          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800">
            <FileSpreadsheet className="h-4 w-4" />
            <span>Pilih File Excel</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
            />
          </label>

          {loadingPreview && (
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-emerald-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Mem-parsing multi-sheet Excel dan mencocokkan NIP pegawai...</span>
            </div>
          )}
        </div>
      </div>

      {/* Preview Hasil Parsing */}
      {previewData && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Preview Parsing: {previewData.filename}
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                {previewData.grand_totals.total_employees} pegawai terdeteksi (
                {previewData.match_summary.existing_employees} cocok dengan data/NIP di DB,{' '}
                {previewData.match_summary.new_employees} pegawai baru).
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewData(null);
                  setFile(null);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <Trash2 className="h-4 w-4" />
                <span>Batal</span>
              </button>
              <button
                type="button"
                onClick={handleCommitImport}
                disabled={committing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                {committing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Simpan ke Database ({targetYear})</span>
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Total Sisa Voucher (Bruto)</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {formatRupiah(previewData.grand_totals.gross)}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <p className="text-xs text-amber-700">
                Potongan Ops &amp; Pajak ({previewData.tax_percentage}%)
              </p>
              <p className="mt-1 text-lg font-bold text-amber-800">
                {formatRupiah(previewData.grand_totals.tax)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <p className="text-xs text-emerald-700">Total Saldo Bersih Aktif</p>
              <p className="mt-1 text-lg font-bold text-emerald-800">
                {formatRupiah(previewData.grand_totals.net)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
            {previewData.sheets.map((s, idx) => (
              <button
                key={s.sheet_name}
                type="button"
                onClick={() => setActiveSheetIdx(idx)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  activeSheetIdx === idx
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s.category_label} ({s.row_count} baris • {formatRupiah(s.totals.net)})
              </button>
            ))}
          </div>

          {currentSheet && (
            <div className="space-y-3">
              {currentSheet.excel_reported_totals && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs text-emerald-900">
                  <span>
                    Verifikasi Baris JUMLAH Sheet <strong>{currentSheet.sheet_name}</strong>:
                  </span>
                  <span className="font-semibold">
                    Bruto: {formatRupiah(currentSheet.totals.gross)} (Excel:{' '}
                    {formatRupiah(currentSheet.excel_reported_totals.gross)}) • Netto:{' '}
                    {formatRupiah(currentSheet.totals.net)}
                  </span>
                </div>
              )}

              <div className="max-h-96 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600 shadow-sm">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Baris</th>
                      <th className="px-3 py-2.5 font-semibold">No.</th>
                      <th className="px-3 py-2.5 font-semibold">Nama Pegawai</th>
                      <th className="px-3 py-2.5 font-semibold">Status DB</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Sisa Voucher</th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Pajak ({previewData.tax_percentage}%)
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">Saldo Netto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentSheet.rows.map((r, i) => (
                      <tr key={`${r.row_number}-${i}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-slate-400">#{r.row_number}</td>
                        <td className="px-3 py-2 text-slate-500">{r.excel_no || '-'}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{r.full_name}</td>
                        <td className="px-3 py-2">
                          {r.match_status === 'EXISTING' ? (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-medium text-blue-700">
                              Cocok ({r.matched_nip})
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Pegawai Baru
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{formatRupiah(r.gross_amount)}</td>
                        <td className="px-3 py-2 text-right text-amber-700">
                          {formatRupiah(r.tax_amount)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">
                          {formatRupiah(r.net_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bagian 2: Penggabungan Master NIP Pegawai (.csv / .xlsx) */}
      <form
        onSubmit={handleMergeNip}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Database className="h-4 w-4 text-indigo-600" />
              <span>2. Gabungkan Master NIP Pegawai (.csv / .xlsx)</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Format kolom: <code>NIP*</code>, <code>Nama*</code>, <code>Status Pegawai</code>{' '}
              (PNS/PPPK/GTT/PTT), <code>Fungsi Jabatan</code>, <code>Tanggal Diterima Kerja*</code>,{' '}
              <code>Tanggal Berhenti Kerja</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadBlob('/vouchers/sample-master-nip', 'DATA MASTER NIP PEGAWAI.csv')
            }
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Download className="h-4 w-4 text-indigo-600" />
            <span>Unduh Master NIP (.csv)</span>
          </button>
        </div>

        {nipFeedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3.5 text-xs ${
              nipFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {nipFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{nipFeedback.text}</span>
          </div>
        )}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 space-y-2">
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => setNipFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={deactivateNoVoucher}
                onChange={(e) => setDeactivateNoVoucher(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Tandai pegawai yang tidak memiliki voucher menjadi <strong>Non-Aktif</strong> (rincian
                saldo tetap tersimpan)
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={!nipFile || mergingNip}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {mergingNip ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Sinkronkan &amp; Gabungkan NIP</span>
          </button>
        </div>
      </form>
    </div>
  );
}
