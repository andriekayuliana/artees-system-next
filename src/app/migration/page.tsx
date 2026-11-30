'use client';

import { useState } from 'react';
import { Database, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

export default function MigrationPage() {
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ exportedAt?: string; stats?: Record<string, number> } | null>(null);

  async function handleRunMigration(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch('/api/migrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal migrasi data.');
      } else {
        setResult(data);
      }
    } catch {
      setError('Gagal terhubung ke server migrasi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
          <Database className="w-5 h-5 text-indigo-600" />
          Migrasi Data Google Sheets → Neon PostgreSQL
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Menarik seluruh data aktif dari Google Sheets secara <strong>Read-Only</strong> (tidak mengubah atau menghapus data di Apps Script).
        </p>
      </div>

      <form onSubmit={handleRunMigration} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Username Owner (Apps Script)</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:border-indigo-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Password Owner (Apps Script)</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password akun owner di GAS..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:border-indigo-500 outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Menarik & Menyinkronkan Data...' : 'Tarik & Sinkronkan Data Sekarang'}
        </button>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 font-semibold flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              Migrasi Berhasil ke Neon PostgreSQL!
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {Object.entries(result.stats || {}).map(([k, v]) => (
                <div key={k} className="bg-white rounded-lg border border-emerald-100 px-3 py-2">
                  <div className="text-slate-400 uppercase text-[10px] font-bold">{k}</div>
                  <div className="text-base font-black text-slate-900">{v.toLocaleString('id-ID')}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
