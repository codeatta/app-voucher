import React, { useState } from 'react';
import {
  Ticket,
  Lock,
  User,
  ShieldCheck,
  Store,
  UserCheck,
  ArrowRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  {
    roleLabel: 'Admin HR / Finance',
    subtitle: 'Dashboard, Distribusi, Import Excel & Reset',
    username: 'hr_admin',
    password: 'admin123',
    icon: ShieldCheck,
    pillClass: 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100',
  },
  {
    roleLabel: 'Kasir Merchant / UPJ',
    subtitle: 'Portal Belanja & Cetak Struk Transaksi',
    username: 'kasir_upj',
    password: 'kasir123',
    icon: Store,
    pillClass: 'border-sky-200 bg-sky-50/80 text-sky-800 hover:bg-sky-100',
  },
  {
    roleLabel: 'Pegawai (Setyo Mastuti)',
    subtitle: 'Cek Saldo Bersih, Pajak 25% & Arsip Tahun Lalu',
    username: 'setyo_mastuti',
    password: 'pegawai123',
    icon: UserCheck,
    pillClass: 'border-indigo-200 bg-indigo-50/80 text-indigo-800 hover:bg-indigo-100',
  },
];

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [selectedDemo, setSelectedDemo] = useState('');

  const handleQuickFill = (acc) => {
    setUsername(acc.username);
    setPassword(acc.password);
    setSelectedDemo(acc.username);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err.response?.data?.message || 'Gagal masuk. Periksa username & password Anda.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto grid w-full max-w-5xl gap-8 lg:grid-cols-12 lg:items-center">
        {/* Panel Informasi Sistem */}
        <div className="space-y-6 text-white lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
            <Ticket className="h-4 w-4" />
            <span>Unit Produksi & Jasa (UPJ) • Keuangan Sekolah</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Sistem Pencatatan & Manajemen Voucher Belanja Guru & Karyawan
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Kelola migrasi saldo awal multi-sheet Excel, potongan operasional & pajak 25% secara
            transparan, transaksi kasir UPJ real-time, serta cut-off reset tahunan otomatis setiap
            1 Januari.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <p className="text-lg font-bold text-emerald-300">25%</p>
              <p className="mt-0.5 text-xs text-slate-300">Pajak & Ops Otomatis</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <p className="text-lg font-bold text-sky-300">3 Sheet</p>
              <p className="mt-0.5 text-xs text-slate-300">PNS/PPPK, PW, Non ASN</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <p className="text-lg font-bold text-amber-300">1 Jan</p>
              <p className="mt-0.5 text-xs text-slate-300">Cut-Off Reset ke Rp0</p>
            </div>
          </div>
        </div>

        {/* Kartu Login */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8 lg:col-span-6">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Masuk ke SIPVOUCHER</h2>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan akun Anda atau pilih tombol Quick Fill Demo Account di bawah.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Fill Demo Account */}
          <div className="mt-6 border-t border-slate-200 pt-5">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Fill Demo Account
            </p>
            <div className="grid gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                const isSelected = selectedDemo === acc.username;
                return (
                  <button
                    key={acc.username}
                    type="button"
                    onClick={() => handleQuickFill(acc)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${acc.pillClass} ${
                      isSelected ? 'ring-2 ring-emerald-500/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="h-5 w-5 shrink-0" />
                      <div>
                        <p className="text-xs font-bold">{acc.roleLabel}</p>
                        <p className="text-[11px] opacity-80">{acc.subtitle}</p>
                      </div>
                    </div>
                    <span className="rounded-lg bg-white/80 px-2 py-1 font-mono text-[11px] font-semibold">
                      {acc.username}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
