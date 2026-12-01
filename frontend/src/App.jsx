import React from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import LoginPage from './pages/LoginPage';
import HrDashboardPage from './pages/HrDashboardPage';
import MerchantPortalPage from './pages/MerchantPortalPage';
import EmployeePortalPage from './pages/EmployeePortalPage';

function AppShell() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Memuat sesi SIPVOUCHER...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      {user.role === 'HR_FINANCE' && <HrDashboardPage />}
      {user.role === 'MERCHANT' && <MerchantPortalPage />}
      {user.role === 'EMPLOYEE' && <EmployeePortalPage />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
