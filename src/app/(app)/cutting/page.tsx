'use client';

import { useEffect, useState } from 'react';
import { Scissors, CheckCircle2 } from 'lucide-react';

type Fabric = { id: string; nama: string; stok: number; satuan: string };
type ActiveOrder = { id: string; nomorOrder: string; namaPelanggan: string; totalPcs: number; cuttingDone: boolean; deadline: string };

export default function CuttingPage() {
  const [fabrics, setFabrics] = useState<Fabric[]>([]);
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [barangId, setBarangId] = useState('');
  const [jumlah, setJumlah] = useState(1);
  const [refOrder, setRefOrder] = useState('');
  const [catatan, setCatatan] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const res = await fetch('/api/cutting');
    if (res.ok) {
      const data = await res.json();
      setFabrics(data.fabrics || []);
      setOrders(data.activeOrders || []);
      if (!barangId && data.fabrics?.[0]) setBarangId(data.fabrics[0].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitCutting(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/inventory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mutasi', barangId, jenis: 'Keluar', jumlah, refTransaksi: refOrder || '-', catatan: catatan || 'Pemakaian Cutting Kain' }),
    });
    if (res.ok) {
      setCatatan('');
      load();
    }
  }

  async function toggleCutOrder(orderId: string) {
    setOrders((p) => p.map((o) => o.id === orderId ? { ...o, cuttingDone: !o.cuttingDone } : o));
    await fetch('/api/worksheet', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cutting', orderId }),
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
          <Scissors className="w-5 h-5 text-indigo-600" /> Cutting Bahan & Stok Kain (Kg)
        </h1>
        <p className="text-xs text-slate-500">Catat pemotongan kain keluar dan tandai antrean cutting produksi</p>
      </div>

      <form onSubmit={submitCutting} className="bg-white rounded-2xl border p-5 space-y-3 text-xs shadow-sm">
        <h3 className="font-black text-sm">✂️ Catat Pemakaian Kain Cutting</h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select value={barangId} onChange={(e) => setBarangId(e.target.value)} className="px-3 py-2 rounded-xl border">
            {fabrics.map((f) => <option key={f.id} value={f.id}>{f.nama} (Sisa: {f.stok} {f.satuan})</option>)}
          </select>
          <input type="number" step="0.01" min="0.01" value={jumlah} onChange={(e) => setJumlah(parseFloat(e.target.value) || 0)} placeholder="Jumlah (Kg)" className="px-3 py-2 rounded-xl border font-bold" />
          <input placeholder="No. Order (opsional)" value={refOrder} onChange={(e) => setRefOrder(e.target.value)} className="px-3 py-2 rounded-xl border" />
          <input placeholder="Catatan cutting" value={catatan} onChange={(e) => setCatatan(e.target.value)} className="px-3 py-2 rounded-xl border" />
        </div>
        <button type="submit" disabled={!barangId} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer disabled:opacity-50">
          Simpan Pengeluaran Kain
        </button>
      </form>

      <div className="bg-white rounded-2xl border overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr><th className="p-3">No. Order</th><th className="p-3">Pelanggan</th><th className="p-3">Qty</th><th className="p-3">Deadline</th><th className="p-3">Status Cutting</th></tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Memuat antrean...</td></tr>
            ) : orders.map((o) => (
              <tr key={o.id}>
                <td className="p-3 font-extrabold text-indigo-600">{o.nomorOrder}</td>
                <td className="p-3 font-bold">{o.namaPelanggan}</td>
                <td className="p-3 font-bold">{o.totalPcs} PCS</td>
                <td className="p-3">{o.deadline}</td>
                <td className="p-3">
                  <button
                    onClick={() => toggleCutOrder(o.id)}
                    className={`px-3 py-1 rounded-lg border font-bold flex items-center gap-1 cursor-pointer ${o.cuttingDone ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700'}`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {o.cuttingDone ? 'CUTTING OK' : 'Tandai Cutting'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
