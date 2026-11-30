'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, Trash2, Eye } from 'lucide-react';

type RejectItem = {
  id: string;
  tanggal: string;
  bagian: string;
  namaOperator: string;
  noOrder: string;
  bahan: string;
  jumlahLembar: number;
  hargaPerLembar: number;
  totalKerugian: number;
  penyebab: string;
  statusTindakan: string;
};

export default function RejectPage() {
  const [list, setList] = useState<RejectItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bagianFilter, setBagianFilter] = useState('all');
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: '',
    tanggal: new Date().toISOString().slice(0, 10),
    bagian: 'Printing / Sublim',
    namaOperator: '',
    noOrder: '',
    bahan: '',
    jumlahLembar: 1,
    hargaPerLembar: 0,
    penyebab: '',
    statusTindakan: 'Dicatat',
  });

  async function load() {
    setLoading(true);
    const res = await fetch('/api/reject');
    const data = await res.json();
    setList(data.list || []);
    setCanManage(!!data.canManage);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = list.filter((r) => {
    if (bagianFilter !== 'all' && r.bagian !== bagianFilter) return false;
    if (q) {
      const s = q.toLowerCase();
      if (
        !r.namaOperator.toLowerCase().includes(s) &&
        !r.bahan.toLowerCase().includes(s) &&
        !r.noOrder.toLowerCase().includes(s) &&
        !r.penyebab.toLowerCase().includes(s)
      ) {
        return false;
      }
    }
    return true;
  });

  const totLembar = filtered.reduce((a, b) => a + b.jumlahLembar, 0);
  const totRugi = filtered.reduce((a, b) => a + b.totalKerugian, 0);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setModalOpen(false);
      load();
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Hapus catatan reject ini?')) return;
    await fetch(`/api/reject?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-600" /> Laporan Reject & Kerugian Produksi
          </h1>
          <p className="text-xs text-slate-500">Pemantauan reject real-time untuk semua departemen</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={bagianFilter} onChange={(e) => setBagianFilter(e.target.value)} className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white">
            <option value="all">Semua Bagian</option>
            <option value="Desain / Layout">Desain / Layout</option>
            <option value="Printing / Sublim">Printing / Sublim</option>
            <option value="Press">Press</option>
            <option value="Cutting">Cutting</option>
            <option value="QC">QC</option>
            <option value="Jahit / Konveksi">Jahit / Konveksi</option>
            <option value="Packing">Packing</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari operator / order..." className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white" />
          <button onClick={load} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-indigo-600 text-xs font-bold flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
          </button>
          {canManage ? (
            <button
              onClick={() => {
                setForm({ id: '', tanggal: new Date().toISOString().slice(0, 10), bagian: 'Printing / Sublim', namaOperator: '', noOrder: '', bahan: '', jumlahLembar: 1, hargaPerLembar: 0, penyebab: '', statusTindakan: 'Dicatat' });
                setModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Catat Reject
            </button>
          ) : (
            <span className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center gap-1">
              <Eye className="w-3.5 h-3.5" /> Mode Pantau (View Only)
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Total Kasus</div><div className="text-2xl font-black">{filtered.length}</div></div>
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Total Lembar Reject</div><div className="text-2xl font-black text-red-600">{totLembar} Lbr</div></div>
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Estimasi Kerugian</div><div className="text-2xl font-black text-amber-600">Rp {Math.round(totRugi).toLocaleString('id-ID')}</div></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr>
              <th className="p-3">Tanggal</th>
              <th className="p-3">Bagian</th>
              <th className="p-3">Operator</th>
              <th className="p-3">Bahan</th>
              <th className="p-3">Lembar</th>
              <th className="p-3">Kerugian</th>
              <th className="p-3">Penyebab</th>
              {canManage && <th className="p-3">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-400">Memuat data...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-400">Belum ada catatan reject.</td></tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-semibold">{r.tanggal}<div className="text-[10px] text-slate-400">{r.noOrder}</div></td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">{r.bagian}</span></td>
                  <td className="p-3 font-bold">{r.namaOperator}</td>
                  <td className="p-3">{r.bahan}</td>
                  <td className="p-3 font-black text-red-600">{r.jumlahLembar} Lbr</td>
                  <td className="p-3 font-bold text-amber-700">Rp {Math.round(r.totalKerugian).toLocaleString('id-ID')}</td>
                  <td className="p-3">{r.penyebab}</td>
                  {canManage && (
                    <td className="p-3 flex gap-1">
                      <button onClick={() => { setForm({ ...r }); setModalOpen(true); }} className="px-2 py-1 rounded border text-indigo-600 font-bold cursor-pointer">Edit</button>
                      <button onClick={() => handleDelete(r.id)} className="p-1 rounded border text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl">
            <h3 className="text-sm font-black">{form.id ? 'Edit Catatan Reject' : 'Catat Laporan Reject'}</h3>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} className="px-3 py-2 text-xs rounded-xl border" />
              <select value={form.bagian} onChange={(e) => setForm({ ...form, bagian: e.target.value })} className="px-3 py-2 text-xs rounded-xl border">
                <option value="Desain / Layout">Desain / Layout</option>
                <option value="Printing / Sublim">Printing / Sublim</option>
                <option value="Press">Press</option>
                <option value="Cutting">Cutting</option>
                <option value="QC">QC</option>
                <option value="Jahit / Konveksi">Jahit / Konveksi</option>
                <option value="Packing">Packing</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Nama Operator *" value={form.namaOperator} onChange={(e) => setForm({ ...form, namaOperator: e.target.value })} className="px-3 py-2 text-xs rounded-xl border" />
              <input placeholder="No. Order (opsional)" value={form.noOrder} onChange={(e) => setForm({ ...form, noOrder: e.target.value })} className="px-3 py-2 text-xs rounded-xl border" />
            </div>
            <input required placeholder="Bahan / Kain *" value={form.bahan} onChange={(e) => setForm({ ...form, bahan: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} placeholder="Jumlah Lembar" value={form.jumlahLembar} onChange={(e) => setForm({ ...form, jumlahLembar: parseInt(e.target.value, 10) || 1 })} className="px-3 py-2 text-xs rounded-xl border" />
              <input type="number" min={0} placeholder="Harga/Lembar (Rp)" value={form.hargaPerLembar} onChange={(e) => setForm({ ...form, hargaPerLembar: parseFloat(e.target.value) || 0 })} className="px-3 py-2 text-xs rounded-xl border" />
            </div>
            <input required placeholder="Penyebab Reject *" value={form.penyebab} onChange={(e) => setForm({ ...form, penyebab: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
