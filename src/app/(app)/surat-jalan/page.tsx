'use client';

import { useEffect, useState } from 'react';
import { Truck, Plus, Printer, Trash2 } from 'lucide-react';

type ReadyOrder = {
  id: string;
  nomorOrder: string;
  namaPelanggan: string;
  totalPcs: number;
  items: Array<{ namaModel: string; materialKain: string; modelLengan: string; ukuran: string; warna: string }>;
};

type SJGroup = {
  noSuratJalan: string;
  namaKonveksi: string;
  tanggal: string;
  totalPcs: number;
  lines: Array<{ material: string; lengan: string; ukuran: string; warnaAuto: string; jmlKirim: number; nomorOrder: string }>;
};

const SIZE_RANK: Record<string, number> = { XS: 1, S: 2, M: 3, L: 4, XL: 5, XXL: 6, '2XL': 6, '3XL': 7, '4XL': 8, '5XL': 9 };
function rankSize(sz: string) {
  const clean = sz.toUpperCase().replace(/\s*\(.*?\)\s*/g, '').trim();
  return SIZE_RANK[clean] || 99;
}

export default function SuratJalanPage() {
  const [readyOrders, setReadyOrders] = useState<ReadyOrder[]>([]);
  const [sjList, setSjList] = useState<SJGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [namaKonveksi, setNamaKonveksi] = useState('');
  const [tanggal, setTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  async function load() {
    setLoading(true);
    const res = await fetch('/api/surat-jalan');
    const data = await res.json();
    setReadyOrders(data.readyOrders || []);
    setSjList(data.suratJalanList || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateSJ(e: React.FormEvent) {
    e.preventDefault();
    const lines = readyOrders
      .filter((o) => selectedIds.includes(o.id))
      .map((o) => ({ orderId: o.id, model: o.items[0]?.namaModel || 'Jersey', jmlKirim: o.totalPcs }));
    if (lines.length === 0) return;
    const res = await fetch('/api/surat-jalan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ namaKonveksi, tanggal, lines }),
    });
    if (res.ok) {
      setModalOpen(false);
      setSelectedIds([]);
      setNamaKonveksi('');
      load();
    }
  }

  async function handleDeleteSJ(noSJ: string) {
    if (!confirm(`Hapus Surat Jalan ${noSJ}?`)) return;
    await fetch(`/api/surat-jalan?noSJ=${encodeURIComponent(noSJ)}`, { method: 'DELETE' });
    load();
  }

  function printSortedSJ(sj: SJGroup) {
    const sorted = [...sj.lines].sort((a, b) => {
      const c1 = a.material.localeCompare(b.material, 'id', { sensitivity: 'base', numeric: true });
      if (c1 !== 0) return c1;
      const c2 = a.lengan.localeCompare(b.lengan, 'id', { sensitivity: 'base', numeric: true });
      if (c2 !== 0) return c2;
      const r = rankSize(a.ukuran) - rankSize(b.ukuran);
      if (r !== 0) return r;
      return a.ukuran.localeCompare(b.ukuran, 'id', { sensitivity: 'base', numeric: true });
    });

    const w = window.open('', '_blank', 'width=850,height=700');
    if (!w) return;
    w.document.write(`
      <html><head><title>${sj.noSuratJalan}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;} table{width:100%;border-collapse:collapse;margin-top:14px;} th,td{border:1px solid #0f172a;padding:8px;font-size:12px;} th{background:#0f172a;color:#fff;}</style>
      </head><body>
      <h2>SURAT JALAN KONVEKSI — ARTEES</h2>
      <p><strong>Tanggal:</strong> ${sj.tanggal} | <strong>Kloter:</strong> ${sj.noSuratJalan} | <strong>Konveksi:</strong> ${sj.namaKonveksi}</p>
      <table><thead><tr><th>BAHAN</th><th>LENGAN</th><th>SIZE</th><th>QUANTITY</th><th>WARNA</th><th>NO. ORDER</th></tr></thead><tbody>
      ${sorted.map((ln) => `<tr><td>${ln.material}</td><td>${ln.lengan}</td><td>${ln.ukuran}</td><td style="text-align:center;font-weight:bold;">${ln.jmlKirim}</td><td>${ln.warnaAuto}</td><td>${ln.nomorOrder}</td></tr>`).join('')}
      </tbody></table>
      <p style="margin-top:16px;font-weight:bold;">TOTAL: ${sj.totalPcs} PCS</p>
      <script>window.onload=function(){window.print();}</script>
      </body></html>
    `);
    w.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-600" /> Surat Jalan Konveksi
          </h1>
          <p className="text-xs text-slate-500">Hanya menampilkan pesanan yang sudah diproses sampai QC • Cetak otomatis urut abjad</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" /> Buat Surat Jalan ({readyOrders.length} Siap QC)
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr>
              <th className="p-3">No. Surat Jalan</th>
              <th className="p-3">Tanggal</th>
              <th className="p-3">Mitra Konveksi</th>
              <th className="p-3">Total PCS</th>
              <th className="p-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Memuat Surat Jalan...</td></tr>
            ) : sjList.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-400">Belum ada Surat Jalan Konveksi.</td></tr>
            ) : (
              sjList.map((sj) => (
                <tr key={sj.noSuratJalan}>
                  <td className="p-3 font-extrabold text-indigo-600">{sj.noSuratJalan}</td>
                  <td className="p-3">{sj.tanggal}</td>
                  <td className="p-3 font-bold">{sj.namaKonveksi}</td>
                  <td className="p-3 font-bold">{sj.totalPcs} PCS</td>
                  <td className="p-3 flex gap-1.5">
                    <button onClick={() => printSortedSJ(sj)} className="px-2.5 py-1 rounded-lg border text-emerald-700 font-bold flex items-center gap-1 cursor-pointer">
                      <Printer className="w-3.5 h-3.5" /> Cetak Urut Abjad
                    </button>
                    <button onClick={() => handleDeleteSJ(sj.noSuratJalan)} className="px-2 py-1 rounded-lg border text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSJ} className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs shadow-2xl">
            <h3 className="text-sm font-black">Buat Surat Jalan Konveksi</h3>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Nama Mitra Konveksi *" value={namaKonveksi} onChange={(e) => setNamaKonveksi(e.target.value)} className="px-3 py-2 rounded-xl border" />
              <input type="date" required value={tanggal} onChange={(e) => setTanggal(e.target.value)} className="px-3 py-2 rounded-xl border" />
            </div>
            <div className="max-h-60 overflow-y-auto border rounded-xl divide-y">
              {readyOrders.length === 0 ? (
                <div className="p-4 text-center text-slate-400">Belum ada order lolos QC yang siap dikirim ke konveksi.</div>
              ) : (
                readyOrders.map((o) => (
                  <label key={o.id} className="flex items-center gap-2.5 p-2.5 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(o.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, o.id] : prev.filter((x) => x !== o.id)))
                      }
                    />
                    <div className="flex-1">
                      <span className="font-bold text-indigo-700">{o.nomorOrder}</span> • {o.namaPelanggan}
                    </div>
                    <span className="font-bold">{o.totalPcs} PCS</span>
                  </label>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button>
              <button type="submit" disabled={selectedIds.length === 0} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold disabled:opacity-50 cursor-pointer">Terbitkan Surat Jalan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
