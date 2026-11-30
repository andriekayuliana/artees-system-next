'use client';

import { useEffect, useState } from 'react';
import { Package, Plus, ArrowUpDown } from 'lucide-react';

type InvItem = { id: string; kode: string; nama: string; kategori: string; satuan: string; stok: number; hargaBeli: number; status: string };

export default function InventoryPage() {
  const [items, setItems] = useState<InvItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [mutModal, setMutModal] = useState<InvItem | null>(null);
  const [mutJenis, setMutJenis] = useState<'Masuk' | 'Keluar'>('Masuk');
  const [mutJml, setMutJml] = useState(1);
  const [mutKet, setMutKet] = useState('');
  const [form, setForm] = useState({ kode: '', nama: '', kategori: 'Bahan Kain', satuan: 'Kg', stok: 0, hargaBeli: 0 });

  async function load() {
    setLoading(true);
    const res = await fetch('/api/inventory');
    if (res.ok) {
      const data = await res.json();
      setItems(data.items || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function saveNew(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setModalOpen(false);
      load();
    }
  }

  async function saveMutasi(e: React.FormEvent) {
    e.preventDefault();
    if (!mutModal) return;
    const res = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mutasi', barangId: mutModal.id, jenis: mutJenis, jumlah: mutJml, catatan: mutKet }),
    });
    if (res.ok) {
      setMutModal(null);
      load();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-600" /> Inventory & Stok Bahan Baku
          </h1>
          <p className="text-xs text-slate-500">Pantau stok kain, tinta, kertas sublim & mutasi masuk/keluar</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
          <Plus className="w-4 h-4" /> Barang Baru
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr><th className="p-3">Kode</th><th className="p-3">Nama Barang</th><th className="p-3">Kategori</th><th className="p-3">Stok</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Memuat stok...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Belum ada data barang.</td></tr>
            ) : (
              items.map((it) => (
                <tr key={it.id}>
                  <td className="p-3 font-bold text-indigo-600">{it.kode}</td>
                  <td className="p-3 font-bold">{it.nama}</td>
                  <td className="p-3">{it.kategori}</td>
                  <td className="p-3 font-black">{it.stok} {it.satuan}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${it.stok <= 5 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'}`}>{it.stok <= 5 ? 'Menipis' : 'Aman'}</span></td>
                  <td className="p-3">
                    <button onClick={() => { setMutModal(it); setMutJml(1); setMutKet(''); }} className="px-2.5 py-1 rounded-lg border font-bold text-indigo-600 flex items-center gap-1 cursor-pointer">
                      <ArrowUpDown className="w-3 h-3" /> Mutasi
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={saveNew} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">Tambah Master Barang</h3>
            <input required placeholder="Nama Barang *" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Kategori" value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <input placeholder="Satuan (Kg/Roll/Pcs)" value={form.satuan} onChange={(e) => setForm({ ...form, satuan: e.target.value })} className="px-3 py-2 rounded-xl border" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" step="0.01" placeholder="Stok Awal" value={form.stok} onChange={(e) => setForm({ ...form, stok: parseFloat(e.target.value) || 0 })} className="px-3 py-2 rounded-xl border" />
              <input type="number" placeholder="Harga Beli (Rp)" value={form.hargaBeli} onChange={(e) => setForm({ ...form, hargaBeli: parseFloat(e.target.value) || 0 })} className="px-3 py-2 rounded-xl border" />
            </div>
            <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button><button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan</button></div>
          </form>
        </div>
      )}

      {mutModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={saveMutasi} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">Mutasi Stok: {mutModal.nama}</h3>
            <div className="grid grid-cols-2 gap-2">
              <select value={mutJenis} onChange={(e) => setMutJenis(e.target.value as 'Masuk' | 'Keluar')} className="px-3 py-2 rounded-xl border">
                <option value="Masuk">Stok Masuk (+)</option>
                <option value="Keluar">Stok Keluar (-)</option>
              </select>
              <input type="number" step="0.01" min="0.01" value={mutJml} onChange={(e) => setMutJml(parseFloat(e.target.value) || 0)} className="px-3 py-2 rounded-xl border font-bold" />
            </div>
            <input placeholder="Catatan mutasi" value={mutKet} onChange={(e) => setMutKet(e.target.value)} className="w-full px-3 py-2 rounded-xl border" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setMutModal(null)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button><button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
