import React from 'react';
import { LogOut, Ticket, ShieldCheck, Store, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ROLE_CONFIG = {
  HR_FINANCE: {
    label: 'Admin HR / Finance',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: ShieldCheck,
  },
  MERCHANT: {
    label: 'Kasir Merchant / UPJ',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    Icon: Store,
  },
  EMPLOYEE: {
    label: 'Portal Pegawai',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Icon: User,
  },
};

export default function Navbar() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const roleInfo = ROLE_CONFIG[user.role] || ROLE_CONFIG.EMPLOYEE;
  const RoleIcon = roleInfo.Icon;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
            <Ticket className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                SIPVOUCHER
              </h1>
              <span
                className={`hidden items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium sm:inline-flex ${roleInfo.badgeClass}`}
              >
                <RoleIcon className="h-3.5 w-3.5" />
                {roleInfo.label}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Sistem Pencatatan & Manajemen Voucher Belanja Guru & Karyawan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-slate-800">{user.full_name}</p>
            <p className="text-xs text-slate-500">
              @{user.username}
              {user.nip ? ` • NIP: ${user.nip}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
}
