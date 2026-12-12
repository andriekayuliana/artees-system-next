'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SessionUser } from '@/lib/auth';
import {
  LayoutDashboard, ShoppingBag, Users, ClipboardList, Truck, Scissors,
  Package, Wallet, Receipt, AlertTriangle, LogOut, Menu, X, Database
} from 'lucide-react';
import TeamChatWidget from './TeamChatWidget';

const MENU_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['OWNER', 'ADMIN'] },
  { href: '/orders/online', label: 'Order Online', icon: ShoppingBag, roles: ['OWNER', 'ADMIN'] },
  { href: '/orders/offline', label: 'Order Offline', icon: ShoppingBag, roles: ['OWNER', 'ADMIN'] },
  { href: '/orders/makloon', label: 'Order Makloon', icon: ShoppingBag, roles: ['OWNER', 'ADMIN', 'SUBLIM', 'CUTTING', 'QC'] },
  { href: '/customers', label: 'Pelanggan (CRM)', icon: Users, roles: ['OWNER', 'ADMIN'] },
  { href: '/worksheet', label: 'Lembar Kerja', icon: ClipboardList, roles: ['OWNER', 'ADMIN', 'SUBLIM', 'CUTTING', 'QC', 'PACKING'] },
  { href: '/surat-jalan', label: 'Surat Jalan', icon: Truck, roles: ['OWNER', 'ADMIN', 'QC', 'PACKING'] },
  { href: '/cutting', label: 'Cutting Bahan', icon: Scissors, roles: ['OWNER', 'ADMIN', 'CUTTING'] },
  { href: '/inventory', label: 'Inventory & PO', icon: Package, roles: ['OWNER', 'ADMIN'] },
  { href: '/jersey-stock', label: 'Stok Jersey Ready', icon: ShoppingBag, roles: ['OWNER', 'ADMIN'] },
  { href: '/finance', label: 'Keuangan', icon: Wallet, roles: ['OWNER', 'ADMIN'] },
  { href: '/invoices', label: 'Pusat Invoice', icon: Receipt, roles: ['OWNER', 'ADMIN'] },
  { href: '/reject', label: 'Laporan Reject', icon: AlertTriangle, roles: ['OWNER', 'ADMIN', 'SUBLIM', 'CUTTING', 'QC', 'PACKING'] },
  { href: '/migration', label: 'Migrasi Sheets', icon: Database, roles: ['OWNER'] },
];

export default function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const roleUpper = (user.role || '').toUpperCase();
  const allowedMenu = MENU_ITEMS.filter((m) => m.roles.includes(roleUpper));

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-slate-950 text-slate-100 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center font-black text-white">
              A
            </div>
            <div>
              <div className="font-black text-sm tracking-wide">ARTEES SYSTEM</div>
              <div className="text-[10px] text-emerald-400 font-semibold">● Neon PostgreSQL</div>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {allowedMenu.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <div className="flex items-center gap-2.5 mb-2.5 px-1">
            <div className="w-8 h-8 rounded-full bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center font-bold text-xs text-indigo-200">
              {(user.namaLengkap || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{user.namaLengkap}</div>
              <div className="text-[10px] text-slate-400 truncate">{user.role} • {user.departemen}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-red-600/90 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-extrabold text-slate-800">ARTEES BUSINESS MANAGEMENT</span>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            Role: {user.role}
          </span>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
      <TeamChatWidget user={user} />
    </div>
  );
}
