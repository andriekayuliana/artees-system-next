import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import '@/app/globals.css';

export default async function MigrationLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/');
  }
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="font-black text-indigo-700">ARTEES SYSTEM</span>
          <span className="text-xs text-slate-400">|</span>
          <span className="text-xs font-semibold text-slate-600">Panel Migrasi Data</span>
        </div>
        <Link
          href="/"
          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
        >
          ← Kembali ke Aplikasi Utama
        </Link>
      </header>
      <main className="p-6 max-w-4xl mx-auto">{children}</main>
    </div>
  );
}
