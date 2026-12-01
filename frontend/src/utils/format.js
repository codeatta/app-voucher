export function formatRupiah(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(Number(value || 0));
}

export function formatDate(isoOrDate) {
  if (!isoOrDate) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(isoOrDate));
}

export function formatDateTime(isoString) {
  if (!isoString) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString)) + ' WIB'
  );
}

export const CATEGORY_META = {
  PNS_PPPK: {
    label: 'PNS & PPPK',
    monthlyLabel: 'Rp60.000/bln',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    accentBorder: 'border-t-blue-600',
    iconBg: 'bg-blue-50 text-blue-600',
  },
  PPPK_PW: {
    label: 'PPPK PW',
    monthlyLabel: 'Rp30.000/bln',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    accentBorder: 'border-t-violet-600',
    iconBg: 'bg-violet-50 text-violet-600',
  },
  NON_ASN: {
    label: 'NON ASN',
    monthlyLabel: 'Rp30.000/bln',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    accentBorder: 'border-t-amber-500',
    iconBg: 'bg-amber-50 text-amber-600',
  },
};

export const ACTION_META = {
  HISTORICAL_IMPORT: {
    label: 'Migrasi Excel',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  ALLOCATION_REGULAR: {
    label: 'Distribusi Voucher',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REDEEM: {
    label: 'Belanja UPJ',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  YEARLY_RESET: {
    label: 'Reset Akhir Tahun',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  NEW_YEAR_INIT: {
    label: 'Saldo Awal Rp0',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  STATUS_NON_AKTIF: {
    label: 'Non-Aktif',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
  },
  STATUS_AKTIF: {
    label: 'Aktif Kembali',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
};

export const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
