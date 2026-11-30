'use client';

import { useEffect, useState } from 'react';
import { Wallet, Plus, Download } from 'lucide-react';

type KasRow = {
  id: string;
  noTransaksi: string;
  tanggal: string;
  jenisArus: string;
  kategori: string;
  nominal: number;
  keterangan: string;
  createdBy: string | null;
};

export default function FinancePage() {
  const [items, setItems] = useState<KasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    tanggal: new Date().toISOString().slice(0, 10),
    jenisArus: 'Pengeluaran',
    kategori: 'Operasional',
    nominal: 0,
    keterangan: '',
  });

  async function load() {
    setLoading(true);
    const res = await fetch('/api/finance');
    if (res.ok) {
      const data = await res.json();
      setItems(data.items || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const totMasuk = items.filter((i) => i.jenisArus === 'Pemasukan').reduce((a, b) => a + b.nominal, 0);
  const totKeluar = items.filter((i) => i.jenisArus !== 'Pemasukan').reduce((a, b) => a + b.nominal, 0);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setModalOpen(false);
      load();
    }
  }

  function exportExcel() {
    let saldo = 0;
    const chrono = [...items].reverse();
    const rowsHtml = chrono
      .map((r, idx) => {
        const masuk = r.jenisArus === 'Pemasukan' ? r.nominal : 0;
        const keluar = r.jenisArus === 'Pemasukan' ? 0 : r.nominal;
        saldo += masuk - keluar;
        return `<tr><td>${idx + 1}</td><td>${r.noTransaksi}</td><td>${r.tanggal}</td><td>${r.jenisArus}</td><td>${r.kategori}</td><td style="text-align:right;mso-number-format:'#,##0'">${Math.round(masuk)}</td><td style="text-align:right;mso-number-format:'#,##0'">${Math.round(keluar)}</td><td style="text-align:right;mso-number-format:'#,##0'">${Math.round(saldo)}</td><td>${r.keterangan}</td></tr>`;
      })
      .join('');

    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body>
      <h3>LAPORAN BUKU KAS — ARTEES SYSTEM</h3>
      <table border="1" cellspacing="0" cellpadding="6">
        <thead style="background:#312e81;color:#fff;"><tr><th>No</th><th>No. Transaksi</th><th>Tanggal</th><th>Jenis</th><th>Kategori</th><th>Masuk (Rp)</th><th>Keluar (Rp)</th><th>Saldo Berjalan (Rp)</th><th>Keterangan</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr style="font-weight:bold;background:#eef2ff;"><td colspan="5">TOTAL</td><td style="text-align:right;">${Math.round(totMasuk)}</td><td style="text-align:right;">${Math.round(totKeluar)}</td><td style="text-align:right;">${Math.round(totMasuk - totKeluar)}</td><td></td></tr></tfoot>
      </table></body></html>`;

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Buku_Kas_Artees_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-600" /> Keuangan & Arus Kas
          </h1>
          <p className="text-xs text-slate-500">Rekap kas masuk, pengeluaran operasional, dan export laporan Excel</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportExcel} className="px-3 py-2 rounded-xl border bg-white text-xs font-bold flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button onClick={() => setModalOpen(true)} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
            <Plus className="w-4 h-4" /> Catat Transaksi
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Total Pemasukan</div><div className="text-2xl font-black text-emerald-600">Rp {Math.round(totMasuk).toLocaleString('id-ID')}</div></div>
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Total Pengeluaran</div><div className="text-2xl font-black text-red-600">Rp {Math.round(totKeluar).toLocaleString('id-ID')}</div></div>
        <div className="bg-white rounded-2xl border p-4"><div className="text-xs text-slate-500 font-bold">Saldo Bersih</div><div className="text-2xl font-black text-indigo-700">Rp {Math.round(totMasuk - totKeluar).toLocaleString('id-ID')}</div></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr><th className="p-3">No. Transaksi</th><th className="p-3">Tanggal</th><th className="p-3">Jenis</th><th className="p-3">Kategori</th><th className="p-3">Nominal</th><th className="p-3">Keterangan</th></tr>
          </thead>
          <tbody className="divide-y">
            {loading ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Memuat kas...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="p-6 text-center text-slate-400">Belum ada transaksi kas.</td></tr>
            ) : (
              items.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-bold text-indigo-600">{r.noTransaksi}</td>
                  <td className="p-3">{r.tanggal}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.jenisArus === 'Pemasukan' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{r.jenisArus}</span></td>
                  <td className="p-3 font-semibold">{r.kategori}</td>
                  <td className="p-3 font-black">Rp {Math.round(r.nominal).toLocaleString('id-ID')}</td>
                  <td className="p-3 text-slate-500">{r.keterangan}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">Catat Pemasukan / Pengeluaran</h3>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} className="px-3 py-2 rounded-xl border" />
              <select value={form.jenisArus} onChange={(e) => setForm({ ...form, jenisArus: e.target.value })} className="px-3 py-2 rounded-xl border">
                <option value="Pengeluaran">Pengeluaran</option>
                <option value="Pemasukan">Pemasukan</option>
              </select>
            </div>
            <input required placeholder="Kategori (misal: Beli Kertas Sublim / Listrik)" value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
            <input type="number" min={1} required placeholder="Nominal (Rp)" value={form.nominal} onChange={(e) => setForm({ ...form, nominal: parseFloat(e.target.value) || 0 })} className="w-full px-3 py-2 rounded-xl border font-bold" />
            <input placeholder="Keterangan" value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} className="w-full px-3 py-2 rounded-xl border" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
