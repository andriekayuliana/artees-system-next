'use client';

import { useEffect, useState } from 'react';
import { Receipt, Plus, CreditCard, Trash2, Printer } from 'lucide-react';

type OrderInv = {
  id: string;
  nomorOrder: string;
  tanggalOrder: string;
  deadline: string;
  namaPelanggan: string;
  tipeOrder: string;
  totalTagihan: number;
  sisaTagihan: number;
  statusBayar: string;
};

type MakloonItem = { layanan: string; deskripsi: string; meter: number; hargaPerMeter: number; subtotal: number };
type MakloonInv = {
  id: string;
  noInvoice: string;
  tanggal: string;
  klien: string;
  namaPo: string;
  noWa: string;
  layanan: string;
  itemsJson: string;
  totalMeter: number;
  totalTagihan: number;
  totalBayar: number;
  sisaTagihan: number;
  statusBayar: string;
  metodeBayar: string;
  catatan: string;
};

export default function InvoicesPage() {
  const [tab, setTab] = useState<'customer' | 'makloon' | 'konveksi'>('customer');
  const [orders, setOrders] = useState<OrderInv[]>([]);
  const [makloon, setMakloon] = useState<MakloonInv[]>([]);
  const [konveksi, setKonveksi] = useState<Array<{ noSuratJalan: string; namaKonveksi: string; tanggal: string; jmlKirim: number; totalEstimasi: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  // Order Pay modal
  const [payOrder, setPayOrder] = useState<OrderInv | null>(null);
  const [payNominal, setPayNominal] = useState(0);

  // Makloon modal
  const [mklModal, setMklModal] = useState(false);
  const [mklEditId, setMklEditId] = useState('');
  const [mklKlien, setMklKlien] = useState('');
  const [mklNamaPo, setMklNamaPo] = useState('');
  const [mklNoWa, setMklNoWa] = useState('');
  const [mklTanggal, setMklTanggal] = useState(new Date().toISOString().slice(0, 10));
  const [mklBayarAwal, setMklBayarAwal] = useState(0);
  const [mklItems, setMklItems] = useState<MakloonItem[]>([]);

  // Pay Makloon modal
  const [payMkl, setPayMkl] = useState<MakloonInv | null>(null);
  const [payMklNom, setPayMklNom] = useState(0);

  async function load() {
    setLoading(true);
    const res = await fetch('/api/invoices');
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders || []);
      setMakloon(data.makloon || []);
      setKonveksi(data.konveksi || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  const custPiutang = orders.reduce((a, o) => a + (o.sisaTagihan || 0), 0);
  const mklPiutang = makloon.reduce((a, m) => a + (m.sisaTagihan || 0), 0);

  const filteredOrders = orders.filter((o) => {
    if (q && !o.nomorOrder.toLowerCase().includes(q.toLowerCase()) && !o.namaPelanggan.toLowerCase().includes(q.toLowerCase())) return false;
    const paid = o.sisaTagihan <= 0;
    if (statusFilter === 'unpaid' && paid) return false;
    if (statusFilter === 'paid' && !paid) return false;
    return true;
  });

  const filteredMakloon = makloon.filter((m) => {
    if (q && !m.noInvoice.toLowerCase().includes(q.toLowerCase()) && !m.klien.toLowerCase().includes(q.toLowerCase()) && !m.namaPo.toLowerCase().includes(q.toLowerCase())) return false;
    const paid = m.sisaTagihan <= 0;
    if (statusFilter === 'unpaid' && paid) return false;
    if (statusFilter === 'paid' && !paid) return false;
    return true;
  });

  function openNewMakloon() {
    setMklEditId('');
    setMklKlien('');
    setMklNamaPo('');
    setMklNoWa('');
    setMklTanggal(new Date().toISOString().slice(0, 10));
    setMklBayarAwal(0);
    setMklItems([{ layanan: 'Print + Press', deskripsi: '', meter: 1, hargaPerMeter: 17000, subtotal: 17000 }]);
    setMklModal(true);
  }

  function openEditMakloon(m: MakloonInv) {
    setMklEditId(m.id);
    setMklKlien(m.klien);
    setMklNamaPo(m.namaPo === '-' ? '' : m.namaPo);
    setMklNoWa(m.noWa === '-' ? '' : m.noWa);
    setMklTanggal(m.tanggal.slice(0, 10));
    setMklBayarAwal(m.totalBayar);
    let parsed: MakloonItem[] = [];
    try { parsed = JSON.parse(m.itemsJson || '[]'); } catch {}
    setMklItems(parsed.length > 0 ? parsed : [{ layanan: 'Print + Press', deskripsi: '', meter: 1, hargaPerMeter: 17000, subtotal: 17000 }]);
    setMklModal(true);
  }

  async function saveMakloon(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: mklEditId || undefined,
        klien: mklKlien,
        namaPo: mklNamaPo || '-',
        noWa: mklNoWa || '-',
        tanggal: mklTanggal,
        totalBayar: mklBayarAwal,
        items: mklItems,
      }),
    });
    if (res.ok) {
      setMklModal(false);
      load();
    }
  }

  async function submitPayOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!payOrder) return;
    await fetch(`/api/orders/${payOrder.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nominal: payNominal, metode: 'Transfer Bank' }),
    });
    setPayOrder(null);
    load();
  }

  async function submitPayMakloon(e: React.FormEvent) {
    e.preventDefault();
    if (!payMkl) return;
    await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'payMakloon', id: payMkl.id, nominal: payMklNom }),
    });
    setPayMkl(null);
    load();
  }

  function printMakloon(m: MakloonInv) {
    let items: MakloonItem[] = [];
    try { items = JSON.parse(m.itemsJson || '[]'); } catch {}
    const w = window.open('', '_blank', 'width=850,height=700');
    if (!w) return;
    w.document.write(`
      <html><head><title>${m.noInvoice}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;} table{width:100%;border-collapse:collapse;margin-top:14px;} th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;} th{background:#0f172a;color:#fff;}</style>
      </head><body>
      <h2>INVOICE MAKLOON — ARTEES</h2>
      <p><strong>No. Invoice:</strong> ${m.noInvoice} | <strong>Tanggal:</strong> ${m.tanggal}<br/>
      <strong>Klien:</strong> ${m.klien} | <strong>Nama PO:</strong> ${m.namaPo || '-'}</p>
      <table><thead><tr><th>Layanan</th><th>Deskripsi</th><th>Meter</th><th>Harga/m</th><th>Subtotal</th></tr></thead><tbody>
      ${items.map((it) => `<tr><td>${it.layanan}</td><td>${it.deskripsi}</td><td>${it.meter} m</td><td>Rp ${Number(it.hargaPerMeter).toLocaleString('id-ID')}</td><td>Rp ${Number(it.subtotal).toLocaleString('id-ID')}</td></tr>`).join('')}
      </tbody></table>
      <p><strong>Total Tagihan:</strong> Rp ${Math.round(m.totalTagihan).toLocaleString('id-ID')} | <strong>Terbayar:</strong> Rp ${Math.round(m.totalBayar).toLocaleString('id-ID')} | <strong>Sisa:</strong> Rp ${Math.round(m.sisaTagihan).toLocaleString('id-ID')}</p>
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
            <Receipt className="w-5 h-5 text-indigo-600" /> Pusat Invoice & Tagihan Terpadu
          </h1>
          <p className="text-xs text-slate-500">Kelola tagihan Order, Invoice Makloon (3 desimal meter + Nama PO), dan Jahit Konveksi</p>
        </div>
        <button onClick={openNewMakloon} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
          <Plus className="w-4 h-4" /> + Invoice Makloon
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div onClick={() => setTab('customer')} className="bg-white rounded-2xl border p-4 cursor-pointer hover:border-indigo-400">
          <div className="text-xs text-slate-500 font-bold">Piutang Invoice Pelanggan</div>
          <div className="text-xl font-black text-red-600 mt-1">Rp {Math.round(custPiutang).toLocaleString('id-ID')}</div>
        </div>
        <div onClick={() => setTab('makloon')} className="bg-white rounded-2xl border p-4 cursor-pointer hover:border-indigo-400">
          <div className="text-xs text-slate-500 font-bold">Piutang Invoice Makloon</div>
          <div className="text-xl font-black text-amber-600 mt-1">Rp {Math.round(mklPiutang).toLocaleString('id-ID')}</div>
        </div>
        <div onClick={() => setTab('konveksi')} className="bg-white rounded-2xl border p-4 cursor-pointer hover:border-indigo-400">
          <div className="text-xs text-slate-500 font-bold">Surat Jalan Jahit Konveksi</div>
          <div className="text-xl font-black text-indigo-600 mt-1">{konveksi.length} Baris Kirim</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="p-3.5 border-b flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="flex gap-1.5">
            <button onClick={() => setTab('customer')} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === 'customer' ? 'bg-indigo-600 text-white' : 'bg-white border'}`}>🧾 Invoice Pelanggan</button>
            <button onClick={() => setTab('makloon')} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === 'makloon' ? 'bg-indigo-600 text-white' : 'bg-white border'}`}>🖨️ Invoice Makloon</button>
            <button onClick={() => setTab('konveksi')} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === 'konveksi' ? 'bg-indigo-600 text-white' : 'bg-white border'}`}>🧵 Jahit Konveksi</button>
          </div>
          <div className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari No. Invoice / Pelanggan..." className="px-3 py-1.5 text-xs rounded-lg border bg-white" />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="px-2.5 py-1.5 text-xs rounded-lg border bg-white">
              <option value="all">Semua Status</option>
              <option value="unpaid">Belum Lunas</option>
              <option value="paid">Lunas</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Memuat data invoice...</div>
          ) : tab === 'customer' ? (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                <tr><th className="p-3">No. Order</th><th className="p-3">Tanggal</th><th className="p-3">Pelanggan</th><th className="p-3">Total</th><th className="p-3">Sisa</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr>
              </thead>
              <tbody className="divide-y">
                {filteredOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="p-3 font-extrabold text-indigo-600">{o.nomorOrder}</td>
                    <td className="p-3">{o.tanggalOrder}</td>
                    <td className="p-3 font-bold">{o.namaPelanggan}</td>
                    <td className="p-3">Rp {Math.round(o.totalTagihan).toLocaleString('id-ID')}</td>
                    <td className="p-3 font-bold text-red-600">Rp {Math.round(o.sisaTagihan).toLocaleString('id-ID')}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${o.sisaTagihan <= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{o.statusBayar}</span></td>
                    <td className="p-3">
                      {o.sisaTagihan > 0 && (
                        <button onClick={() => { setPayOrder(o); setPayNominal(Math.round(o.sisaTagihan)); }} className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold flex items-center gap-1 cursor-pointer">
                          <CreditCard className="w-3 h-3" /> Bayar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === 'makloon' ? (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                <tr><th className="p-3">No. Invoice</th><th className="p-3">Tanggal</th><th className="p-3">Klien</th><th className="p-3">Nama PO</th><th className="p-3">Total Meter</th><th className="p-3">Total</th><th className="p-3">Sisa</th><th className="p-3">Aksi</th></tr>
              </thead>
              <tbody className="divide-y">
                {filteredMakloon.map((m) => (
                  <tr key={m.id}>
                    <td className="p-3 font-extrabold text-indigo-600">{m.noInvoice}</td>
                    <td className="p-3">{m.tanggal}</td>
                    <td className="p-3 font-bold">{m.klien}</td>
                    <td className="p-3 font-semibold">{m.namaPo || '-'}</td>
                    <td className="p-3 font-bold">{m.totalMeter} m</td>
                    <td className="p-3">Rp {Math.round(m.totalTagihan).toLocaleString('id-ID')}</td>
                    <td className="p-3 font-bold text-red-600">Rp {Math.round(m.sisaTagihan).toLocaleString('id-ID')}</td>
                    <td className="p-3 flex gap-1">
                      <button onClick={() => printMakloon(m)} className="px-2 py-1 rounded border text-emerald-700 font-bold cursor-pointer"><Printer className="w-3.5 h-3.5" /></button>
                      {m.sisaTagihan > 0 && (
                        <button onClick={() => { setPayMkl(m); setPayMklNom(Math.round(m.sisaTagihan)); }} className="px-2 py-1 rounded bg-indigo-600 text-white font-bold cursor-pointer">Bayar</button>
                      )}
                      <button onClick={() => openEditMakloon(m)} className="px-2 py-1 rounded border text-indigo-600 font-bold cursor-pointer">Edit</button>
                      <button onClick={async () => { if (confirm(`Hapus ${m.noInvoice}?`)) { await fetch(`/api/invoices?id=${m.id}`, { method: 'DELETE' }); load(); } }} className="px-2 py-1 rounded border text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                <tr><th className="p-3">No. Surat Jalan</th><th className="p-3">Mitra Konveksi</th><th className="p-3">Tanggal</th><th className="p-3">Qty Kirim</th><th className="p-3">Estimasi Biaya</th></tr>
              </thead>
              <tbody className="divide-y">
                {konveksi.map((k, idx) => (
                  <tr key={idx}>
                    <td className="p-3 font-bold text-indigo-600">{k.noSuratJalan}</td>
                    <td className="p-3 font-bold">{k.namaKonveksi}</td>
                    <td className="p-3">{k.tanggal}</td>
                    <td className="p-3 font-bold">{k.jmlKirim} PCS</td>
                    <td className="p-3">Rp {Math.round(k.totalEstimasi).toLocaleString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {payOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={submitPayOrder} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">💳 Bayar {payOrder.nomorOrder}</h3>
            <input type="number" min={1} required value={payNominal} onChange={(e) => setPayNominal(parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border font-bold" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayOrder(null)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button><button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan</button></div>
          </form>
        </div>
      )}

      {payMkl && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={submitPayMakloon} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">💳 Bayar Makloon {payMkl.noInvoice}</h3>
            <input type="number" min={1} required value={payMklNom} onChange={(e) => setPayMklNom(parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border font-bold" />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayMkl(null)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button><button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan</button></div>
          </form>
        </div>
      )}

      {mklModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={saveMakloon} className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-3 text-xs">
            <h3 className="font-black text-sm">{mklEditId ? 'Edit Invoice Makloon' : 'Buat Invoice Makloon (Print & Press)'}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input required placeholder="Nama Klien / Brand *" value={mklKlien} onChange={(e) => setMklKlien(e.target.value)} className="px-3 py-2 rounded-xl border" />
              <input placeholder="Nama PO" value={mklNamaPo} onChange={(e) => setMklNamaPo(e.target.value)} className="px-3 py-2 rounded-xl border" />
              <input placeholder="No. WhatsApp" value={mklNoWa} onChange={(e) => setMklNoWa(e.target.value)} className="px-3 py-2 rounded-xl border" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={mklTanggal} onChange={(e) => setMklTanggal(e.target.value)} className="px-3 py-2 rounded-xl border" />
              {!mklEditId && <input type="number" min={0} placeholder="Pembayaran Awal (Rp)" value={mklBayarAwal} onChange={(e) => setMklBayarAwal(parseFloat(e.target.value) || 0)} className="px-3 py-2 rounded-xl border" />}
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center font-bold">
                <span>Rincian Meter (mendukung 3 angka di belakang koma)</span>
                <button type="button" onClick={() => setMklItems((p) => [...p, { layanan: 'Print + Press', deskripsi: '', meter: 1, hargaPerMeter: 17000, subtotal: 17000 }])} className="px-2 py-1 rounded bg-indigo-50 text-indigo-700 cursor-pointer">+ Tambah Baris</button>
              </div>
              {mklItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-5 gap-1.5 items-center">
                  <select value={it.layanan} onChange={(e) => setMklItems((p) => p.map((x, i) => i === idx ? { ...x, layanan: e.target.value } : x))} className="px-2 py-1.5 rounded-lg border">
                    <option value="Print + Press">Print + Press</option>
                    <option value="Print Saja">Print Saja</option>
                  </select>
                  <input placeholder="Deskripsi" value={it.deskripsi} onChange={(e) => setMklItems((p) => p.map((x, i) => i === idx ? { ...x, deskripsi: e.target.value } : x))} className="px-2 py-1.5 rounded-lg border" />
                  <input type="number" step="0.001" min="0.001" value={it.meter} onChange={(e) => setMklItems((p) => p.map((x, i) => i === idx ? { ...x, meter: parseFloat(e.target.value) || 0 } : x))} className="px-2 py-1.5 rounded-lg border" />
                  <input type="number" value={it.hargaPerMeter} onChange={(e) => setMklItems((p) => p.map((x, i) => i === idx ? { ...x, hargaPerMeter: parseFloat(e.target.value) || 0 } : x))} className="px-2 py-1.5 rounded-lg border" />
                  <div className="font-bold text-right">Rp {Math.round((it.meter || 0) * (it.hargaPerMeter || 0)).toLocaleString('id-ID')}</div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMklModal(false)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer">Simpan Invoice Makloon</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
