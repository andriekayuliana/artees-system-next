'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, Lock } from 'lucide-react';

type WorksheetOrder = {
  id: string;
  nomorOrder: string;
  tipeOrder: string;
  tanggalOrder: string;
  deadline: string;
  namaPelanggan: string;
  akunToko: string;
  totalPcs: number;
  statusOrder: string;
  desainSent: boolean;
  cuttingDone: boolean;
  items: Array<{ id: string; namaModel: string; materialKain: string; modelLengan: string; ukuran: string; fotoDepan: string; fotoBelakang: string; catatanItem: string }>;
  namesets: Array<{ id: string; namaPemain: string; nomorPunggung: string; ukuran: string; keterangan: string }>;
  sublim: { status: string } | null;
  qc: { jmlSiapJahit: number } | null;
  konveksiKirim: Array<{ id: string; noSuratJalan: string; jmlKirim: number }>;
};

export default function WorksheetPage() {
  const [tab, setTab] = useState<'online' | 'offline'>('online');
  const [orders, setOrders] = useState<WorksheetOrder[]>([]);
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<'all' | 'sublim' | 'qc' | 'kirim' | 'deadline'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Online' | 'Offline' | 'Makloon'>('Online');
  const [q, setQ] = useState('');
  const [selectedOfflineId, setSelectedOfflineId] = useState('');

  async function load() {
    setLoading(true);
    const res = await fetch('/api/worksheet');
    const data = await res.json();
    const list: WorksheetOrder[] = data.orders || [];
    setOrders(list);
    setRole(String(data.role || '').toUpperCase());
    const offList = list.filter((x) => x.tipeOrder === 'Offline');
    if (offList.length > 0 && !selectedOfflineId) setSelectedOfflineId(offList[0].id);
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isAdmin = role === 'OWNER' || role === 'ADMIN';
  const canSublim = isAdmin || role === 'SUBLIM';
  const canQc = isAdmin || role === 'QC';
  const canPacking = isAdmin || role === 'PACKING';
  const todayStr = new Date().toISOString().slice(0, 10);

  async function toggleFloor(orderId: string, action: 'desain' | 'sublim' | 'qc' | 'kirim') {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        if (action === 'desain') return { ...o, desainSent: !o.desainSent };
        if (action === 'sublim') return { ...o, sublim: { status: o.sublim?.status === 'Selesai' ? 'Belum Mulai' : 'Selesai' } };
        if (action === 'qc') return { ...o, qc: { jmlSiapJahit: (o.qc?.jmlSiapJahit || 0) >= o.totalPcs ? 0 : o.totalPcs } };
        if (action === 'kirim') return { ...o, statusOrder: o.statusOrder === 'Dikirim' ? 'Siap Produksi' : 'Dikirim' };
        return o;
      })
    );
    const res = await fetch('/api/worksheet', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, orderId }),
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.error || 'Gagal update status');
      load();
    }
  }

  async function togglePlayerStep(orderId: string, namesetId: string, stepKey: 'sublim' | 'qc' | 'packing') {
    const tag = stepKey === 'sublim' ? '[S:OK]' : stepKey === 'qc' ? '[Q:OK]' : '[P:OK]';
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          namesets: o.namesets.map((ns) => {
            if (ns.id !== namesetId) return ns;
            const has = ns.keterangan.includes(tag);
            const next = has ? ns.keterangan.replaceAll(tag, '').trim() : `${ns.keterangan} ${tag}`.trim();
            return { ...ns, keterangan: next || '-' };
          }),
        };
      })
    );
    const res = await fetch('/api/worksheet', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'playerStep', namesetId, stepKey }),
    });
    if (!res.ok) load();
  }

  const deadlineCount = orders.filter((o) => o.statusOrder !== 'Dikirim' && o.statusOrder !== 'Selesai' && o.deadline && o.deadline <= todayStr).length;

  const visibleOrders = orders.filter((o) => {
    if (typeFilter !== 'all' && o.tipeOrder !== typeFilter) return false;
    const shipped = o.statusOrder === 'Dikirim' || o.statusOrder === 'Selesai';
    const subOk = o.sublim?.status === 'Selesai';
    const qcOk = (o.qc?.jmlSiapJahit || 0) >= o.totalPcs;

    if (stageFilter === 'sublim' && (shipped || subOk)) return false;
    if (stageFilter === 'qc' && (shipped || !subOk || qcOk)) return false;
    if (stageFilter === 'kirim' && (shipped || !qcOk)) return false;
    if (stageFilter === 'deadline' && (shipped || !o.deadline || o.deadline > todayStr)) return false;

    if (q) {
      const s = q.toLowerCase();
      if (!o.nomorOrder.toLowerCase().includes(s) && !o.namaPelanggan.toLowerCase().includes(s)) return false;
    }
    return true;
  });

  const offlineOrders = orders.filter((o) => o.tipeOrder === 'Offline');
  const activeOffline = offlineOrders.find((o) => o.id === selectedOfflineId) || offlineOrders[0] || null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-slate-900">Lembar Kerja Lantai Produksi</h1>
          <p className="text-xs text-slate-500">Real-time toggle per tahap & kunci otomatis setelah Surat Jalan Konveksi terbit</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setTab('online')} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${tab === 'online' ? 'bg-indigo-600 text-white' : 'bg-white border'}`}>
            Tab 1: Grid Lantai Produksi
          </button>
          <button onClick={() => setTab('offline')} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${tab === 'offline' ? 'bg-indigo-600 text-white' : 'bg-white border'}`}>
            Tab 2: Offline / Nameset ({offlineOrders.length})
          </button>
          <button onClick={load} className="px-3 py-1.5 rounded-xl border bg-white text-indigo-600 text-xs font-bold flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {tab === 'online' ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            {[
              { key: 'all', label: 'TOTAL PESANAN', val: orders.length, cls: 'border-blue-200 bg-blue-50/40' },
              { key: 'sublim', label: 'BELUM SUBLIM', val: orders.filter((o) => o.statusOrder !== 'Dikirim' && o.sublim?.status !== 'Selesai').length, cls: 'border-orange-200 bg-orange-50/40' },
              { key: 'qc', label: 'BELUM QC', val: orders.filter((o) => o.statusOrder !== 'Dikirim' && o.sublim?.status === 'Selesai' && (o.qc?.jmlSiapJahit || 0) < o.totalPcs).length, cls: 'border-red-200 bg-red-50/40' },
              { key: 'kirim', label: 'SIAP KIRIM', val: orders.filter((o) => o.statusOrder !== 'Dikirim' && (o.qc?.jmlSiapJahit || 0) >= o.totalPcs).length, cls: 'border-purple-200 bg-purple-50/40' },
              { key: 'deadline', label: 'PERHATIAN DEADLINE', val: deadlineCount, cls: 'border-amber-300 bg-amber-50' },
            ].map((k) => (
              <button
                key={k.key}
                onClick={() => {
                  const st = k.key as typeof stageFilter;
                  setStageFilter(st);
                  if (st === 'deadline') setTypeFilter('all');
                }}
                className={`p-3 rounded-xl border text-left cursor-pointer transition ${k.cls} ${stageFilter === k.key ? 'ring-2 ring-indigo-600' : ''}`}
              >
                <div className="text-[10px] font-black text-slate-600">{k.label}</div>
                <div className="text-xl font-black text-slate-900 mt-1">{k.val} <span className="text-xs font-semibold">Order</span></div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="px-3 py-1.5 text-xs rounded-xl border bg-white font-semibold">
              <option value="Online">Order Online</option>
              <option value="Offline">Order Offline</option>
              <option value="Makloon">Order Makloon</option>
              <option value="all">Semua Tipe</option>
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari No. Order / Pelanggan..." className="px-3 py-1.5 text-xs rounded-xl border bg-white" />
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Memuat kartu produksi...</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {visibleOrders.map((ord) => {
                const subOk = ord.sublim?.status === 'Selesai';
                const qcOk = (ord.qc?.jmlSiapJahit || 0) >= ord.totalPcs;
                const kirimOk = ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai';
                const lockedSJ = ord.konveksiKirim.length > 0;
                const item0 = ord.items[0];
                return (
                  <div key={ord.id} className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-col justify-between gap-2 shadow-sm text-xs">
                    <div>
                      {item0?.fotoDepan ? (
                        <img src={item0.fotoDepan} alt={ord.nomorOrder} className="w-full h-36 object-cover rounded-xl bg-slate-100 mb-2" />
                      ) : (
                        <div className="w-full h-36 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-2 text-[11px]">Tanpa Foto</div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-black text-indigo-700">{ord.nomorOrder}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">{ord.totalPcs} Pcs</span>
                      </div>
                      <div className="font-bold text-slate-900 truncate">{ord.namaPelanggan}</div>
                      <div className="text-[11px] text-slate-500 truncate">{item0?.namaModel || '-'} • {item0?.ukuran || '-'}</div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="grid grid-cols-4 gap-1 text-[10px] font-extrabold">
                        <button
                          disabled={!canSublim || lockedSJ}
                          onClick={() => toggleFloor(ord.id, 'desain')}
                          className={`py-1.5 rounded-lg border cursor-pointer disabled:opacity-75 ${ord.desainSent ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600'}`}
                        >
                          {ord.desainSent ? 'DESAIN OK' : 'DESAIN'}
                        </button>
                        <button
                          disabled={!canSublim || lockedSJ}
                          onClick={() => toggleFloor(ord.id, 'sublim')}
                          className={`py-1.5 rounded-lg border cursor-pointer disabled:opacity-75 ${subOk ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-slate-600'}`}
                        >
                          {subOk ? 'SUBLIM OK' : 'SUBLIM'}
                        </button>
                        <button
                          disabled={!canQc || lockedSJ}
                          onClick={() => toggleFloor(ord.id, 'qc')}
                          className={`py-1.5 rounded-lg border cursor-pointer disabled:opacity-75 ${qcOk ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-600'}`}
                        >
                          {qcOk ? 'QC OK' : 'QC'}
                        </button>
                        <button
                          disabled={!canPacking}
                          onClick={() => toggleFloor(ord.id, 'kirim')}
                          className={`py-1.5 rounded-lg border cursor-pointer disabled:opacity-60 ${kirimOk ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600'}`}
                        >
                          {kirimOk ? 'TERKIRIM' : 'KIRIM'}
                        </button>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>{ord.tanggalOrder}</span>
                        <span className="flex items-center gap-0.5">
                          {lockedSJ && <Lock className="w-2.5 h-2.5 text-amber-600" />}
                          {kirimOk ? 'Selesai' : qcOk ? 'Siap Kirim' : 'Proses'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {offlineOrders.map((po) => (
              <button
                key={po.id}
                onClick={() => setSelectedOfflineId(po.id)}
                className={`px-3 py-2 rounded-xl border text-left text-xs shrink-0 cursor-pointer ${activeOffline?.id === po.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white'}`}
              >
                <div className="font-black">{po.nomorOrder}</div>
                <div className="text-[11px] opacity-85">{po.namaPelanggan} • {po.totalPcs} Pcs</div>
              </button>
            ))}
          </div>

          {activeOffline && (
            <div className="bg-white rounded-2xl border p-4 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-3">
                <div>
                  <div className="font-black text-base">{activeOffline.namaPelanggan} ({activeOffline.nomorOrder})</div>
                  <div className="text-xs text-slate-500">Total: {activeOffline.totalPcs} Pcs • Deadline: {activeOffline.deadline}</div>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="px-3 py-1 rounded-lg bg-orange-50 text-orange-700">
                    Sublim: {activeOffline.namesets.filter((x) => x.keterangan.includes('[S:OK]')).length}/{activeOffline.namesets.length}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-red-50 text-red-700">
                    QC: {activeOffline.namesets.filter((x) => x.keterangan.includes('[Q:OK]')).length}/{activeOffline.namesets.length}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700">
                    Packing: {activeOffline.namesets.filter((x) => x.keterangan.includes('[P:OK]')).length}/{activeOffline.namesets.length}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="p-2.5">No</th>
                      <th className="p-2.5">Nama di Baju</th>
                      <th className="p-2.5">No. Punggung</th>
                      <th className="p-2.5">Ukuran</th>
                      <th className="p-2.5">Keterangan</th>
                      <th className="p-2.5 text-center">Sublimasi</th>
                      <th className="p-2.5 text-center">QC Jahit</th>
                      <th className="p-2.5 text-center">Packing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeOffline.namesets.map((ns, idx) => {
                      const sOk = ns.keterangan.includes('[S:OK]');
                      const qOk = ns.keterangan.includes('[Q:OK]');
                      const pOk = ns.keterangan.includes('[P:OK]');
                      const cleanKet = ns.keterangan.replace(/\[[SQP]:OK\]/g, '').trim() || '-';
                      return (
                        <tr key={ns.id}>
                          <td className="p-2.5 font-bold">{idx + 1}</td>
                          <td className="p-2.5 font-bold">{ns.namaPemain}</td>
                          <td className="p-2.5 font-black text-indigo-600">{ns.nomorPunggung}</td>
                          <td className="p-2.5">{ns.ukuran}</td>
                          <td className="p-2.5 text-slate-500">{cleanKet}</td>
                          <td className="p-2.5 text-center">
                            <button disabled={!canSublim} onClick={() => togglePlayerStep(activeOffline.id, ns.id, 'sublim')} className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${sOk ? 'bg-orange-500 text-white border-orange-500' : 'bg-white'}`}>
                              {sOk ? '✔ SUBLIM OK' : '○ Sublim'}
                            </button>
                          </td>
                          <td className="p-2.5 text-center">
                            <button disabled={!canQc} onClick={() => togglePlayerStep(activeOffline.id, ns.id, 'qc')} className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${qOk ? 'bg-red-600 text-white border-red-600' : 'bg-white'}`}>
                              {qOk ? '✔ QC OK' : '○ Cek QC'}
                            </button>
                          </td>
                          <td className="p-2.5 text-center">
                            <button disabled={!canPacking} onClick={() => togglePlayerStep(activeOffline.id, ns.id, 'packing')} className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${pOk ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white'}`}>
                              {pOk ? '✔ PACKING OK' : '○ Packing'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
