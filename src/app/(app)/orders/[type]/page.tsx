'use client';

import { useEffect, useState, use } from 'react';
import { Plus, Search, RefreshCw, Copy, Trash2, Upload, CreditCard, Eye } from 'lucide-react';

type OrderItemDraft = {
  namaModel: string;
  materialKain: string;
  ukuran: string;
  modelLengan: string;
  namaPemain: string;
  noPunggung: string;
  totalPcs: number;
  hargaSatuan: number;
  catatanItem: string;
  fotoDepan: string;
  fotoBelakang: string;
  fotoKerah: string;
  fotoBawah: string;
};

type OrderRow = {
  id: string;
  nomorOrder: string;
  tipeOrder: string;
  tanggalOrder: string;
  deadline: string;
  namaPelanggan: string;
  nomorWa: string;
  platform: string;
  akunToko: string;
  nomorMarketplace: string;
  totalPcs: number;
  totalTagihan: number | null;
  sisaTagihan: number | null;
  statusBayar: string;
  statusOrder: string;
  catatan: string;
  items: OrderItemDraft[];
};

type Customer = { id: string; namaPelanggan: string; nomorWa: string; platformUtama: string; akunToko: string };

const SIZES = ['XS (Dewasa)', 'S (Dewasa)', 'M (Dewasa)', 'L (Dewasa)', 'XL (Dewasa)', 'XXL (Dewasa)', '3XL (Dewasa)', '4XL (Dewasa)', '5XL (Dewasa)'];

function compressPhoto(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 900;
        let w = img.width || 900;
        let h = img.height || 900;
        if (w > maxDim || h > maxDim) {
          if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.76));
          return;
        }
        resolve(dataUrl);
      } catch { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function OrdersTypePage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = use(params);
  const tipeOrder = type.toLowerCase() === 'offline' ? 'Offline' : type.toLowerCase() === 'makloon' ? 'Makloon' : 'Online';

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [canSeeFinance, setCanSeeFinance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [saving, setSaving] = useState(false);
  const [pelanggan, setPelanggan] = useState('');
  const [noWa, setNoWa] = useState('');
  const [platform, setPlatform] = useState(tipeOrder === 'Offline' ? 'Direct' : 'Shopee');
  const [akunToko, setAkunToko] = useState('');
  const [deadline, setDeadline] = useState(new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<OrderItemDraft[]>([]);

  // Payment & Detail Modals
  const [payOrder, setPayOrder] = useState<OrderRow | null>(null);
  const [payNominal, setPayNominal] = useState(0);
  const [payMetode, setPayMetode] = useState('Transfer Bank');
  const [detailOrder, setDetailOrder] = useState<OrderRow | null>(null);

  async function load(term = q) {
    setLoading(true);
    const [oRes, cRes] = await Promise.all([
      fetch(`/api/orders?tipe=${encodeURIComponent(tipeOrder)}&q=${encodeURIComponent(term)}`),
      fetch('/api/customers'),
    ]);
    const oData = await oRes.json();
    const cData = await cRes.json();
    setOrders(oData.items || []);
    setCanSeeFinance(!!oData.canSeeFinance);
    setCustomers(cData.items || []);
    setLoading(false);
  }

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipeOrder]);

  function openNewModal() {
    setEditId('');
    setPelanggan('');
    setNoWa('');
    setPlatform(tipeOrder === 'Offline' ? 'Direct' : 'Shopee');
    setAkunToko('');
    setDeadline(new Date().toISOString().slice(0, 10));
    setItems([
      {
        namaModel: 'Jersey Fullprint Oneck',
        materialKain: 'Milano Dryfit Premium 160gsm',
        ukuran: 'L (Dewasa)',
        modelLengan: 'Pendek',
        namaPemain: '',
        noPunggung: '',
        totalPcs: 1,
        hargaSatuan: 110000,
        catatanItem: '',
        fotoDepan: '',
        fotoBelakang: '',
        fotoKerah: '',
        fotoBawah: '',
      },
    ]);
    setModalOpen(true);
  }

  function openEditModal(o: OrderRow) {
    setEditId(o.id);
    setPelanggan(o.namaPelanggan);
    setNoWa(o.nomorWa);
    setPlatform(o.platform || 'Shopee');
    setAkunToko(o.akunToko === '-' ? '' : o.akunToko);
    setDeadline(o.deadline && o.deadline !== '-' ? o.deadline.slice(0, 10) : new Date().toISOString().slice(0, 10));
    setItems(
      (o.items || []).map((it) => ({
        namaModel: it.namaModel || 'Jersey Custom',
        materialKain: it.materialKain || 'Milano Dryfit Premium 160gsm',
        ukuran: it.ukuran || 'L (Dewasa)',
        modelLengan: it.modelLengan || 'Pendek',
        namaPemain: it.namaPemain || '',
        noPunggung: it.noPunggung || '',
        totalPcs: it.totalPcs || 1,
        hargaSatuan: it.hargaSatuan || 0,
        catatanItem: it.catatanItem || '',
        fotoDepan: it.fotoDepan || '',
        fotoBelakang: it.fotoBelakang || '',
        fotoKerah: it.fotoKerah || '',
        fotoBawah: it.fotoBawah || '',
      }))
    );
    setModalOpen(true);
  }

  function handleCustomerNameChange(val: string) {
    setPelanggan(val);
    const hit = customers.find((c) => c.namaPelanggan.toLowerCase() === val.trim().toLowerCase());
    if (hit) {
      if (hit.nomorWa && hit.nomorWa !== '-') setNoWa(hit.nomorWa);
      if (hit.platformUtama) setPlatform(hit.platformUtama);
    }
  }

  async function handlePhotoUpload(idx: number, slot: 'fotoDepan' | 'fotoBelakang' | 'fotoKerah' | 'fotoBawah', file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const comp = await compressPhoto(String(ev.target?.result || ''));
      setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [slot]: comp } : it)));
    };
    reader.readAsDataURL(file);
  }

  function handleCsvImport(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const lines = String(ev.target?.result || '').split(/\r?\n/);
      const imported: OrderItemDraft[] = [];
      for (const raw of lines) {
        const line = raw.replace(/^\uFEFF/, '').trim();
        if (!line || /^sep\s*=/i.test(line)) continue;
        const cols = line.includes(';') ? line.split(';') : line.includes('\t') ? line.split('\t') : line.split(',');
        if (cols[0]?.toLowerCase().includes('model')) continue;
        if (!cols.some((c) => c.trim())) continue;
        imported.push({
          namaModel: cols[0]?.trim() || 'Jersey Fullprint Oneck',
          materialKain: cols[1]?.trim() || 'Milano Dryfit Premium 160gsm',
          ukuran: cols[2]?.trim() || 'L (Dewasa)',
          modelLengan: cols[3]?.toLowerCase().includes('panjang') ? 'Panjang' : 'Pendek',
          namaPemain: cols[4]?.trim() || '',
          noPunggung: cols[5]?.trim() || '',
          totalPcs: 1,
          hargaSatuan: parseFloat(String(cols[6] || '').replace(/[^\d.-]/g, '')) || 110000,
          catatanItem: '',
          fotoDepan: '',
          fotoBelakang: '',
          fotoKerah: '',
          fotoBawah: '',
        });
      }
      if (imported.length > 0) setItems(imported);
    };
    reader.readAsText(file);
  }

  async function handleSaveOrder(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: editId || undefined,
          tipeOrder,
          namaPelanggan: pelanggan,
          nomorWa: noWa,
          platform,
          akunToko: akunToko || '-',
          deadline,
          items,
        }),
      });
      if (res.ok) {
        setModalOpen(false);
        load();
      } else {
        const d = await res.json();
        alert(d.error || 'Gagal menyimpan order.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payOrder) return;
    const res = await fetch(`/api/orders/${payOrder.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nominal: payNominal, metode: payMetode }),
    });
    if (res.ok) {
      setPayOrder(null);
      load();
    }
  }

  async function handleDelete(o: OrderRow) {
    if (!confirm(`Hapus pesanan ${o.nomorOrder}?`)) return;
    await fetch(`/api/orders?id=${encodeURIComponent(o.id)}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Order {tipeOrder}</h1>
          <p className="text-xs text-slate-500">Kelola pesanan {tipeOrder} langsung di Neon PostgreSQL</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); load(e.target.value); }}
              placeholder="Cari No. Order / Pelanggan..."
              className="pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none"
            />
          </div>
          <button onClick={() => load()} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-indigo-600 text-xs font-bold flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang Data
          </button>
          {canSeeFinance && (
            <button onClick={openNewModal} className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Plus className="w-4 h-4" /> Input Order {tipeOrder}
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
            <tr>
              <th className="p-3">No. Order</th>
              <th className="p-3">Tgl & Deadline</th>
              <th className="p-3">Pelanggan</th>
              <th className="p-3">{tipeOrder === 'Online' ? 'Platform / Penerima' : 'Keterangan'}</th>
              <th className="p-3">Jumlah</th>
              {canSeeFinance && <th className="p-3">Tagihan / Sisa</th>}
              <th className="p-3">Status</th>
              <th className="p-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-400">Memuat pesanan...</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-slate-400">Belum ada pesanan {tipeOrder}.</td></tr>
            ) : (
              orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="p-3 font-extrabold text-indigo-600">{o.nomorOrder}</td>
                  <td className="p-3">
                    <div>{o.tanggalOrder}</div>
                    <div className="text-[10px] text-red-600 font-semibold">DL: {o.deadline}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{o.namaPelanggan}</div>
                    <div className="text-[10px] text-slate-400">{o.nomorWa}</div>
                  </td>
                  <td className="p-3">{o.platform} • {o.akunToko}</td>
                  <td className="p-3 font-bold">{o.totalPcs} PCS</td>
                  {canSeeFinance && (
                    <td className="p-3">
                      <div className="font-bold">Rp {Math.round(o.totalTagihan || 0).toLocaleString('id-ID')}</div>
                      {(o.sisaTagihan || 0) > 0 && (
                        <div className="text-[10px] text-red-600 font-bold">Sisa: Rp {Math.round(o.sisaTagihan || 0).toLocaleString('id-ID')}</div>
                      )}
                    </td>
                  )}
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${o.statusBayar === 'Lunas' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                      {o.statusBayar}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      <button onClick={() => setDetailOrder(o)} className="px-2 py-1 rounded border text-slate-700 font-semibold cursor-pointer"><Eye className="w-3.5 h-3.5" /></button>
                      {canSeeFinance && (o.sisaTagihan || 0) > 0 && (
                        <button onClick={() => { setPayOrder(o); setPayNominal(Math.round(o.sisaTagihan || 0)); }} className="px-2 py-1 rounded bg-emerald-600 text-white font-bold flex items-center gap-1 cursor-pointer">
                          <CreditCard className="w-3 h-3" /> Bayar
                        </button>
                      )}
                      {canSeeFinance && (
                        <>
                          <button onClick={() => openEditModal(o)} className="px-2 py-1 rounded border text-indigo-600 font-bold cursor-pointer">Edit</button>
                          <button onClick={() => handleDelete(o)} className="px-2 py-1 rounded border text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 overflow-y-auto">
          <form onSubmit={handleSaveOrder} className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b flex items-center justify-between bg-slate-50">
              <h3 className="text-sm font-black">{editId ? 'Edit Pesanan' : `Input Order ${tipeOrder} Baru`}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="px-2 py-1 rounded border text-xs font-bold cursor-pointer">✕</button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Nama Pelanggan / Tim *</label>
                  <input list="crmCustomerList" required value={pelanggan} onChange={(e) => handleCustomerNameChange(e.target.value)} className="w-full px-3 py-2 rounded-xl border" placeholder="Ketik / pilih CRM..." />
                  <datalist id="crmCustomerList">
                    {customers.map((c) => <option key={c.id} value={c.namaPelanggan} />)}
                  </datalist>
                </div>
                <div>
                  <label className="font-bold block mb-1">Nomor WhatsApp *</label>
                  <input required value={noWa} onChange={(e) => setNoWa(e.target.value)} className="w-full px-3 py-2 rounded-xl border" placeholder="0812..." />
                </div>
                <div>
                  <label className="font-bold block mb-1">Nama Penerima *</label>
                  <input required value={akunToko} onChange={(e) => setAkunToko(e.target.value)} className="w-full px-3 py-2 rounded-xl border" placeholder="Contoh: Budi Santoso" />
                </div>
                <div>
                  <label className="font-bold block mb-1">Target Deadline *</label>
                  <input type="date" required value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-full px-3 py-2 rounded-xl border" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                <span className="font-black text-slate-800">Rincian Baju ({items.length} Baris)</span>
                <div className="flex items-center gap-2">
                  <label className="px-2.5 py-1.5 rounded-lg border bg-slate-50 font-bold cursor-pointer flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> Import CSV
                    <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => handleCsvImport(e.target.files?.[0])} />
                  </label>
                  <button
                    type="button"
                    onClick={() => setItems((p) => [...p, { ...p[p.length - 1], namaPemain: '', noPunggung: '' }])}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold cursor-pointer"
                  >
                    + Tambah Baris
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {items.map((it, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3 bg-slate-50/70 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-indigo-700">Baju #{idx + 1}</span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => setItems((p) => [...p, { ...it }])} className="px-2 py-0.5 rounded border bg-white font-bold flex items-center gap-1 cursor-pointer">
                          <Copy className="w-3 h-3" /> Duplikat
                        </button>
                        {items.length > 1 && (
                          <button type="button" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="px-2 py-0.5 rounded border bg-white text-red-600 font-bold cursor-pointer">Hapus</button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input placeholder="Model Jersey" value={it.namaModel} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, namaModel: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white" />
                      <input placeholder="Bahan Kain" value={it.materialKain} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, materialKain: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white" />
                      <select value={it.ukuran} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, ukuran: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white">
                        {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <select value={it.modelLengan} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, modelLengan: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white">
                        <option value="Pendek">Lengan Pendek</option>
                        <option value="Panjang">Lengan Panjang</option>
                      </select>
                      <input placeholder="Nama di Baju (Opsional)" value={it.namaPemain} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, namaPemain: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white" />
                      <input placeholder="No. Punggung" value={it.noPunggung} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, noPunggung: e.target.value } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white" />
                      <input type="number" min={1} placeholder="Qty" value={it.totalPcs} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, totalPcs: parseInt(e.target.value, 10) || 1 } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white font-bold" />
                      <input type="number" min={0} placeholder="Harga Satuan" value={it.hargaSatuan} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, hargaSatuan: parseFloat(e.target.value) || 0 } : x))} className="px-2.5 py-1.5 rounded-lg border bg-white" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(['fotoDepan', 'fotoBelakang', 'fotoKerah'] as const).map((slot) => (
                        <label key={slot} className="px-2 py-1 rounded border bg-white cursor-pointer text-[11px] font-semibold">
                          {it[slot] ? `✔ ${slot.replace('foto', '')}` : `+ ${slot.replace('foto', 'Foto ')}`}
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(idx, slot, e.target.files?.[0])} />
                        </label>
                      ))}
                      <input placeholder="Catatan baju (misal warna/kerah)..." value={it.catatanItem} onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, catatanItem: e.target.value } : x))} className="flex-1 px-2.5 py-1 rounded-lg border bg-white" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t bg-slate-50 flex items-center justify-between">
              <div className="text-xs font-extrabold">
                Total: {items.reduce((a, b) => a + (b.totalPcs || 1), 0)} PCS • Rp{' '}
                {items.reduce((a, b) => a + (b.totalPcs || 1) * (b.hargaSatuan || 0), 0).toLocaleString('id-ID')}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer">Batal</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                  {saving ? 'Menyimpan...' : 'Simpan Order'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {payOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handlePaySubmit} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 shadow-2xl text-xs">
            <h3 className="text-sm font-black">💳 Input Pembayaran {payOrder.nomorOrder}</h3>
            <p className="text-slate-500">Pelanggan: <strong>{payOrder.namaPelanggan}</strong></p>
            <div>
              <label className="font-bold block mb-1">Nominal Pembayaran (Rp)</label>
              <input type="number" min={1} required value={payNominal} onChange={(e) => setPayNominal(parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 rounded-xl border font-bold" />
            </div>
            <div>
              <label className="font-bold block mb-1">Metode</label>
              <select value={payMetode} onChange={(e) => setPayMetode(e.target.value)} className="w-full px-3 py-2 rounded-xl border">
                <option value="Transfer Bank">Transfer Bank</option>
                <option value="Tunai / Cash">Tunai / Cash</option>
                <option value="QRIS">QRIS</option>
                <option value="Marketplace Settlement">Marketplace Settlement</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayOrder(null)} className="px-4 py-2 rounded-xl border font-bold cursor-pointer">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">Simpan Bayar</button>
            </div>
          </form>
        </div>
      )}

      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setDetailOrder(null)}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-black text-sm">Detail {detailOrder.nomorOrder}</h3>
              <button onClick={() => setDetailOrder(null)} className="px-2 py-0.5 rounded border cursor-pointer">✕</button>
            </div>
            <div><strong>Pelanggan:</strong> {detailOrder.namaPelanggan} ({detailOrder.nomorWa})</div>
            <div><strong>Penerima / Akun:</strong> {detailOrder.akunToko} • <strong>Deadline:</strong> {detailOrder.deadline}</div>
            <div><strong>Catatan:</strong> {detailOrder.catatan}</div>
            <div className="border-t pt-2 space-y-1 max-h-60 overflow-y-auto">
              {(detailOrder.items || []).map((it, idx) => (
                <div key={idx} className="p-2 rounded-lg bg-slate-50 border flex justify-between">
                  <div><strong>{it.namaModel}</strong> • {it.materialKain} • {it.ukuran} ({it.modelLengan})</div>
                  <div className="font-bold">{it.totalPcs} PCS</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
