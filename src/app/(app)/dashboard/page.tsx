import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const [totalOrders, activeOrders, unpaidOrders, customerCount] = await Promise.all([
    prisma.order.count({ where: { isDeleted: false } }),
    prisma.order.count({ where: { isDeleted: false, statusOrder: { notIn: ['Selesai', 'Dikirim', 'Dibatalkan'] } } }),
    prisma.order.findMany({
      where: { isDeleted: false, statusOrder: { notIn: ['Dibatalkan', 'Retur'] }, sisaTagihan: { gt: 0 } },
      select: { namaPelanggan: true, nomorWa: true, totalTagihan: true, totalBayar: true, sisaTagihan: true },
    }),
    prisma.customer.count(),
  ]);

  const totalPiutang = unpaidOrders.reduce((acc, o) => acc + (o.sisaTagihan || 0), 0);

  const byCustomer = new Map<string, { pelanggan: string; noWa: string; totalTagihan: number; totalBayar: number; sisa: number }>();
  for (const o of unpaidOrders) {
    const key = (o.namaPelanggan || 'Umum').trim().toLowerCase();
    const cur = byCustomer.get(key) || {
      pelanggan: o.namaPelanggan || 'Umum',
      noWa: o.nomorWa || '',
      totalTagihan: 0,
      totalBayar: 0,
      sisa: 0,
    };
    if (!cur.noWa && o.nomorWa && o.nomorWa !== '-') cur.noWa = o.nomorWa;
    cur.totalTagihan += o.totalTagihan || 0;
    cur.totalBayar += o.totalBayar || 0;
    cur.sisa += o.sisaTagihan || 0;
    byCustomer.set(key, cur);
  }
  const receivables = Array.from(byCustomer.values()).sort((a, b) => b.sisa - a.sisa);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-slate-900">Dashboard Ringkasan (Neon DB)</h1>
          <p className="text-xs text-slate-500">Query langsung dari PostgreSQL Singapore — tanpa delay Sheets</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Total Order Tercatat</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{totalOrders.toLocaleString('id-ID')}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Antrean Produksi Aktif</div>
          <div className="text-2xl font-black text-indigo-600 mt-1">{activeOrders.toLocaleString('id-ID')}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Total Piutang Belum Lunas</div>
          <div className="text-2xl font-black text-red-600 mt-1">Rp {Math.round(totalPiutang).toLocaleString('id-ID')}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">Pelanggan CRM</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{customerCount.toLocaleString('id-ID')}</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-red-600 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-black text-slate-900">💳 Laporan Piutang Tiap Konsumen</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-600">
              {receivables.length} Konsumen • Rp {Math.round(totalPiutang).toLocaleString('id-ID')}
            </span>
          </div>
        </div>

        {receivables.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Belum ada piutang konsumen (atau silakan jalankan migrasi data dari Google Sheets di menu <strong>Migrasi Sheets</strong>).
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {receivables.map((r) => {
              const pct = r.totalTagihan > 0 ? Math.min(100, Math.round((r.totalBayar / r.totalTagihan) * 100)) : 0;
              const waNum = r.noWa.replace(/[^0-9]/g, '').replace(/^0/, '62');
              const hr = new Date().getHours();
              const greet = hr < 11 ? 'pagi' : hr < 15 ? 'siang' : hr < 18 ? 'sore' : 'malam';
              const msg = encodeURIComponent(
                `*REMINDER PEMBAYARAN ORDER – ARTEES*\n\nHalo Kak, selamat ${greet}. 😊\n\nIzin mengingatkan kembali terkait pembayaran order Kakak.\n\n📋 *Detail Tagihan:*\nTotal Tagihan: Rp ${Math.round(r.sisa).toLocaleString('id-ID')}\n\nMohon bantuannya untuk melakukan pembayaran apabila belum diproses.\n\nJika pembayaran sudah dilakukan, silakan abaikan pesan ini dan mohon kirimkan bukti transfernya kepada kami.\n\nTerima kasih atas perhatian dan kerja samanya, Kak. 🙏\n\n*ARTEES – Printing Sublim*`
              );
              return (
                <div key={r.pelanggan} className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-white">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-extrabold text-indigo-600">{r.pelanggan}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">{pct}% Lunas</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{r.noWa || 'No. WA belum diisi'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Sisa Piutang</div>
                    <div className="text-xl font-black text-red-600">Rp {Math.round(r.sisa).toLocaleString('id-ID')}</div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Terbayar Rp {Math.round(r.totalBayar).toLocaleString('id-ID')} / Rp {Math.round(r.totalTagihan).toLocaleString('id-ID')}
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                      <div className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  {waNum ? (
                    <a
                      href={`https://wa.me/${waNum}?text=${msg}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 text-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100 transition"
                    >
                      💬 Tagih WA
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400 italic">No. WA belum diisi</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
