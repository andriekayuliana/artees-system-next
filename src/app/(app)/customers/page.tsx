'use client';

import { useEffect, useState } from 'react';
import { Users, Plus, Search } from 'lucide-react';

type Customer = {
  id: string;
  namaPelanggan: string;
  nomorWa: string;
  platformUtama: string;
  akunToko: string;
  alamat: string;
  catatan: string;
  totalOrder: number;
};

export default function CustomersPage() {
  const [items, setItems] = useState<Customer[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    id: '',
    namaPelanggan: '',
    nomorWa: '',
    platformUtama: 'Shopee',
    akunToko: '',
    alamat: '',
    catatan: '',
  });

  async function load(term = q) {
    setLoading(true);
    const res = await fetch(`/api/customers?q=${encodeURIComponent(term)}`);
    const data = await res.json();
    setItems(data.items || []);
    setLoading(false);
  }

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setModalOpen(false);
      load();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" /> Data Pelanggan (CRM & Repeat Order)
          </h1>
          <p className="text-xs text-slate-500">Pelanggan di sini otomatis mengisi Form Order Online/Offline</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                load(e.target.value);
              }}
              placeholder="Cari nama / WA..."
              className="pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none"
            />
          </div>
          <button
            onClick={() => {
              setForm({ id: '', namaPelanggan: '', nomorWa: '', platformUtama: 'Shopee', akunToko: '', alamat: '', catatan: '' });
              setModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Pelanggan Baru
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
            <tr>
              <th className="p-3">Nama Pelanggan</th>
              <th className="p-3">No. WhatsApp</th>
              <th className="p-3">Platform</th>
              <th className="p-3">Akun / Penerima</th>
              <th className="p-3">Total Order</th>
              <th className="p-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Memuat data...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Belum ada data pelanggan.</td></tr>
            ) : (
              items.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{c.namaPelanggan}</td>
                  <td className="p-3">{c.nomorWa || '-'}</td>
                  <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">{c.platformUtama}</span></td>
                  <td className="p-3">{c.akunToko || '-'}</td>
                  <td className="p-3 font-bold">{c.totalOrder}x</td>
                  <td className="p-3">
                    <button
                      onClick={() => { setForm({ ...c }); setModalOpen(true); }}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-indigo-600 font-bold hover:bg-indigo-50 cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl">
            <h3 className="text-sm font-black text-slate-900">{form.id ? 'Edit Pelanggan' : 'Tambah Pelanggan Baru'}</h3>
            <input required placeholder="Nama Pelanggan *" value={form.namaPelanggan} onChange={(e) => setForm({ ...form, namaPelanggan: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200" />
            <input required placeholder="No. WhatsApp *" value={form.nomorWa} onChange={(e) => setForm({ ...form, nomorWa: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.platformUtama} onChange={(e) => setForm({ ...form, platformUtama: e.target.value })} className="px-3 py-2 text-xs rounded-xl border border-slate-200">
                <option value="Shopee">Shopee</option>
                <option value="TikTok Shop">TikTok Shop</option>
                <option value="Tokopedia">Tokopedia</option>
                <option value="Lazada">Lazada</option>
                <option value="Reseller Direct">Reseller Direct</option>
              </select>
              <input placeholder="Akun Toko / Penerima" value={form.akunToko} onChange={(e) => setForm({ ...form, akunToko: e.target.value })} className="px-3 py-2 text-xs rounded-xl border border-slate-200" />
            </div>
            <input placeholder="Alamat / Kota" value={form.alamat} onChange={(e) => setForm({ ...form, alamat: e.target.value })} className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200" />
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
