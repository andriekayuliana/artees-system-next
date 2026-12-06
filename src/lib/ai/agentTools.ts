import { prisma } from '@/lib/prisma';

export function isAiOwnerRole(role?: string | null): boolean {
  const r = String(role || '').toUpperCase();
  return r === 'OWNER' || r === 'SUPERADMIN';
}

export function isAiAdminRole(role?: string | null): boolean {
  const r = String(role || '').toUpperCase();
  return (
    r === 'ADMIN' ||
    r === 'ADMIN_OPERASIONAL' ||
    r === 'ADMIN_ORDER' ||
    r === 'OPERASIONAL'
  );
}

// v1 Scope: Strictly OWNER & ADMIN / ADMIN_ORDER only
export function isAiAllowedV1(role?: string | null): boolean {
  return isAiOwnerRole(role) || isAiAdminRole(role);
}

function getJakartaDateStr(daysOffset = 0): string {
  const now = new Date(Date.now() + daysOffset * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function maskSafeName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || s === '-') return 'Pelanggan';
  // Never expose phone-like digit sequences if mistakenly typed in name
  const cleaned = s.replace(/\d{6,}/g, '[NO]');
  return cleaned.slice(0, 48);
}

function normalizePlatformBucket(platform?: string | null, tipeOrder?: string | null): string {
  const t = String(tipeOrder || '').toLowerCase();
  const p = String(platform || '').toLowerCase();
  if (t.includes('makloon') || p.includes('makloon')) return 'Makloon';
  if (p.includes('shopee')) return 'Shopee';
  if (p.includes('tiktok')) return 'TikTok Shop';
  if (p.includes('tokopedia')) return 'Tokopedia';
  if (p.includes('lazada')) return 'Lazada';
  if (t === 'online') return platform || 'Online Lainnya';
  return 'Offline / Direct / Reseller';
}

export type OwnerPulseSnapshot = {
  generatedAt: string;
  todayWib: string;
  window7d: {
    sinceDate: string;
    ordersCount: number;
    totalPcs: number;
    grossAmount: number;
    adminFee: number;
    discount: number;
    netBill: number;
    paidAmount: number;
    unpaidAmount: number;
    byPlatform: Array<{
      channel: string;
      orders: number;
      pcs: number;
      gross: number;
      net: number;
      adminFee: number;
    }>;
  };
  window30d: {
    sinceDate: string;
    ordersCount: number;
    totalPcs: number;
    grossAmount: number;
    adminFee: number;
    discount: number;
    netBill: number;
    paidAmount: number;
    unpaidAmount: number;
    byPlatform: Array<{
      channel: string;
      orders: number;
      pcs: number;
      gross: number;
      net: number;
      adminFee: number;
    }>;
    topProducts: Array<{ namaModel: string; materialKain: string; pcs: number; orders: number }>;
    slowProducts: Array<{ namaModel: string; materialKain: string; pcs: number; orders: number }>;
  };
  receivables: {
    unpaidOrdersCount: number;
    totalSisaTagihan: number;
    makloonUnpaidCount: number;
    makloonSisaTagihan: number;
  };
  lowStockItems: Array<{ nama: string; kategori: string; stok: number; satuan: string; status: string }>;
  hppCount: number;
  expenses30d: number;
};

let pulseCache: { data: OwnerPulseSnapshot; expiresAt: number } | null = null;

export function invalidateOwnerPulseCache() {
  pulseCache = null;
}

export async function getOwnerBusinessPulse(forceFresh = false): Promise<OwnerPulseSnapshot> {
  const now = Date.now();
  if (!forceFresh && pulseCache && pulseCache.expiresAt > now) {
    return pulseCache.data;
  }

  const todayWib = getJakartaDateStr(0);
  const since7 = getJakartaDateStr(-6);
  const since30 = getJakartaDateStr(-29);

  const [orders30, makloonUnpaid, lowStock, hppCount, biaya30, unpaidOrdersAgg] =
    await Promise.all([
      prisma.order.findMany({
        where: {
          isDeleted: false,
          tanggalOrder: { gte: since30 },
        },
        select: {
          id: true,
          tanggalOrder: true,
          tipeOrder: true,
          platform: true,
          totalPcs: true,
          hargaKotor: true,
          diskon: true,
          biayaAdminMarketplace: true,
          totalTagihan: true,
          totalBayar: true,
          sisaTagihan: true,
          items: {
            select: {
              namaModel: true,
              materialKain: true,
              totalPcs: true,
            },
          },
        },
        orderBy: { tanggalOrder: 'desc' },
        take: 1200,
      }),
      prisma.makloonInvoice.aggregate({
        where: { isDeleted: false, sisaTagihan: { gt: 0 } },
        _count: { _all: true },
        _sum: { sisaTagihan: true },
      }),
      prisma.inventoryItem.findMany({
        where: {
          OR: [{ status: { in: ['Menipis', 'Habis', 'Kritis', 'Rendah'] } }, { stok: { lte: 5 } }],
        },
        select: { nama: true, kategori: true, stok: true, satuan: true, status: true },
        take: 8,
      }),
      prisma.financeHPP.count(),
      prisma.financeBiaya.aggregate({
        where: { tanggal: { gte: since30 }, jenisArus: { in: ['Keluar', 'Biaya', 'Pengeluaran'] } },
        _sum: { nominal: true },
      }),
      prisma.order.aggregate({
        where: { isDeleted: false, sisaTagihan: { gt: 0 } },
        _count: { _all: true },
        _sum: { sisaTagihan: true },
      }),
    ]);

  const aggregateWindow = (rows: typeof orders30) => {
    const channelMap = new Map<
      string,
      { channel: string; orders: number; pcs: number; gross: number; net: number; adminFee: number }
    >();
    let totalPcs = 0;
    let grossAmount = 0;
    let adminFee = 0;
    let discount = 0;
    let netBill = 0;
    let paidAmount = 0;
    let unpaidAmount = 0;

    for (const o of rows) {
      const ch = normalizePlatformBucket(o.platform, o.tipeOrder);
      const cur = channelMap.get(ch) || {
        channel: ch,
        orders: 0,
        pcs: 0,
        gross: 0,
        net: 0,
        adminFee: 0,
      };
      cur.orders += 1;
      cur.pcs += o.totalPcs || 0;
      cur.gross += o.hargaKotor || 0;
      cur.net += o.totalTagihan || 0;
      cur.adminFee += o.biayaAdminMarketplace || 0;
      channelMap.set(ch, cur);

      totalPcs += o.totalPcs || 0;
      grossAmount += o.hargaKotor || 0;
      adminFee += o.biayaAdminMarketplace || 0;
      discount += o.diskon || 0;
      netBill += o.totalTagihan || 0;
      paidAmount += o.totalBayar || 0;
      unpaidAmount += Math.max(0, o.sisaTagihan || 0);
    }

    return {
      ordersCount: rows.length,
      totalPcs,
      grossAmount: Math.round(grossAmount),
      adminFee: Math.round(adminFee),
      discount: Math.round(discount),
      netBill: Math.round(netBill),
      paidAmount: Math.round(paidAmount),
      unpaidAmount: Math.round(unpaidAmount),
      byPlatform: Array.from(channelMap.values()).sort((a, b) => b.pcs - a.pcs),
    };
  };

  const orders7 = orders30.filter((o) => o.tanggalOrder >= since7);
  const w7 = aggregateWindow(orders7);
  const w30 = aggregateWindow(orders30);

  const prodMap = new Map<
    string,
    { namaModel: string; materialKain: string; pcs: number; orders: number }
  >();
  for (const o of orders30) {
    for (const it of o.items) {
      const key = `${it.namaModel}::${it.materialKain || '-'}`;
      const cur = prodMap.get(key) || {
        namaModel: it.namaModel,
        materialKain: it.materialKain || '-',
        pcs: 0,
        orders: 0,
      };
      cur.pcs += it.totalPcs || 0;
      cur.orders += 1;
      prodMap.set(key, cur);
    }
  }
  const prodSorted = Array.from(prodMap.values()).sort((a, b) => b.pcs - a.pcs);

  const snapshot: OwnerPulseSnapshot = {
    generatedAt: new Date().toISOString(),
    todayWib,
    window7d: { sinceDate: since7, ...w7 },
    window30d: {
      sinceDate: since30,
      ...w30,
      topProducts: prodSorted.slice(0, 6),
      slowProducts: prodSorted.length > 6 ? prodSorted.slice(-4).reverse() : [],
    },
    receivables: {
      unpaidOrdersCount: unpaidOrdersAgg._count._all || 0,
      totalSisaTagihan: Math.round(unpaidOrdersAgg._sum.sisaTagihan || 0),
      makloonUnpaidCount: makloonUnpaid._count._all || 0,
      makloonSisaTagihan: Math.round(makloonUnpaid._sum.sisaTagihan || 0),
    },
    lowStockItems: lowStock,
    hppCount,
    expenses30d: Math.round(biaya30._sum.nominal || 0),
  };

  pulseCache = { data: snapshot, expiresAt: now + 5 * 60 * 1000 };
  return snapshot;
}

// Targeted Smart Lookup: returns max 8-12 masked rows depending on prompt + strict RBAC!
export async function smartLookupForPrompt(
  prompt: string,
  role: string,
  mode: string
): Promise<string> {
  const isOwner = isAiOwnerRole(role);
  const q = String(prompt || '').trim();
  const qLower = q.toLowerCase();
  const sections: string[] = [];

  // 1) Owner Analytics context (strictly Owner only!)
  if (
    isOwner &&
    (mode === 'owner_consultant' ||
      mode === 'funnel_audit' ||
      /omzet|penjualan|profit|margin|hpp|shopee|tiktok|makloon|turun|naik|piutang|tagihan|rekap|evaluasi|analis|stok/i.test(
        qLower
      ))
  ) {
    const pulse = await getOwnerBusinessPulse(false);
    sections.push(
      `DATA BISNIS RIIL ARTEES x RISEON (Update ${pulse.todayWib} WIB, Read-Only):\n` +
        `- 7 Hari Terakhir (${pulse.window7d.sinceDate} s/d ${pulse.todayWib}): ${pulse.window7d.ordersCount} order, ${pulse.window7d.totalPcs} pcs, Kotor Rp${pulse.window7d.grossAmount.toLocaleString('id-ID')}, Admin MP Rp${pulse.window7d.adminFee.toLocaleString('id-ID')}, Diskon Rp${pulse.window7d.discount.toLocaleString('id-ID')}, Tagihan Bersih Rp${pulse.window7d.netBill.toLocaleString('id-ID')}.\n` +
        `  Per Channel 7d: ${pulse.window7d.byPlatform.map((c) => `${c.channel}: ${c.orders} ord / ${c.pcs} pcs / Bersih Rp${Math.round(c.net).toLocaleString('id-ID')}`).join(' | ') || 'Belum ada order'}\n` +
        `- 30 Hari Terakhir (${pulse.window30d.sinceDate} s/d ${pulse.todayWib}): ${pulse.window30d.ordersCount} order, ${pulse.window30d.totalPcs} pcs, Kotor Rp${pulse.window30d.grossAmount.toLocaleString('id-ID')}, Admin MP Rp${pulse.window30d.adminFee.toLocaleString('id-ID')}, Diskon Rp${pulse.window30d.discount.toLocaleString('id-ID')}, Tagihan Bersih Rp${pulse.window30d.netBill.toLocaleString('id-ID')}.\n` +
        `  Per Channel 30d: ${pulse.window30d.byPlatform.map((c) => `${c.channel}: ${c.orders} ord / ${c.pcs} pcs / Bersih Rp${Math.round(c.net).toLocaleString('id-ID')}`).join(' | ') || 'Belum ada order'}\n` +
        `- Produk Terlaris 30d: ${pulse.window30d.topProducts.map((p) => `${p.namaModel} (${p.materialKain}): ${p.pcs} pcs`).join(', ') || '-'}\n` +
        `- Piutang Order Berjalan: ${pulse.receivables.unpaidOrdersCount} order (Rp${pulse.receivables.totalSisaTagihan.toLocaleString('id-ID')}); Makloon Belum Lunas: ${pulse.receivables.makloonUnpaidCount} inv (Rp${pulse.receivables.makloonSisaTagihan.toLocaleString('id-ID')}).\n` +
        `- Biaya Operasional Tercatat 30d: Rp${pulse.expenses30d.toLocaleString('id-ID')}.\n` +
        `- Stok Menipis: ${pulse.lowStockItems.map((i) => `${i.nama}: ${i.stok} ${i.satuan}`).join(', ') || 'Aman'}.`
    );

    if (/hpp|modal|margin/i.test(qLower)) {
      const hppRows = await prisma.financeHPP.findMany({
        select: { namaModel: true, nilaiHpp: true },
        take: 15,
      });
      if (hppRows.length) {
        sections.push(
          `REFERENSI HPP INTERNAL OWNER (${hppRows.length} item):\n` +
            hppRows
              .map((h) => `- ${h.namaModel}: Rp${Math.round(h.nilaiHpp).toLocaleString('id-ID')}`)
              .join('\n')
        );
      }
    }

    if (/repeat|reseller|pelanggan lama|follow/i.test(qLower)) {
      const topCust = await prisma.customer.findMany({
        where: { totalOrder: { gte: 2 } },
        select: { namaPelanggan: true, platformUtama: true, totalOrder: true },
        orderBy: { totalOrder: 'desc' },
        take: 8,
      });
      if (topCust.length) {
        sections.push(
          `KANDIDAT REPEAT ORDER (CRM):\n` +
            topCust
              .map(
                (c) =>
                  `- ${maskSafeName(c.namaPelanggan)} (${c.platformUtama || 'Direct'}) — ${c.totalOrder}x order`
              )
              .join('\n')
        );
      }
    }
  }

  // 2) Specific Order Lookup (Allowed for OWNER & ADMIN / ADMIN_ORDER; zero global revenue exposed!)
  const ordMatch = q.match(/ORD-[\w-]+/i) || q.match(/\b\d{10,20}\b/);
  const searchTokenMatch = q.match(/(?:order|pesanan|atas nama|cek|status|tagihan)\s+([a-z0-9._-]{3,28})/i);
  const searchKey = ordMatch ? ordMatch[0] : searchTokenMatch ? searchTokenMatch[1] : '';

  if (
    searchKey &&
    !['saya', 'hari', 'ini', 'bulan', 'kemarin', 'status', 'tolong', 'buat', 'cara'].includes(
      searchKey.toLowerCase()
    )
  ) {
    const foundOrders = await prisma.order.findMany({
      where: {
        isDeleted: false,
        OR: [
          { nomorOrder: { contains: searchKey, mode: 'insensitive' } },
          { nomorMarketplace: { contains: searchKey, mode: 'insensitive' } },
          { namaPelanggan: { contains: searchKey, mode: 'insensitive' } },
        ],
      },
      select: {
        nomorOrder: true,
        tanggalOrder: true,
        namaPelanggan: true,
        platform: true,
        tipeOrder: true,
        totalPcs: true,
        statusOrder: true,
        statusBayar: true,
        sisaTagihan: true,
        deadline: true,
        desainSent: true,
        cuttingDone: true,
        sublim: { select: { status: true } },
        qc: { select: { jmlSiapJahit: true } },
        packing: { select: { status: true, noResi: true, kurir: true } },
        items: { select: { namaModel: true, ukuran: true, totalPcs: true }, take: 5 },
      },
      orderBy: { tanggalOrder: 'desc' },
      take: 5,
    });

    if (foundOrders.length > 0) {
      sections.push(
        `HASIL PENCARIAN ORDER TERKAIT "${searchKey}" (PII nomor WA & alamat disensor):\n` +
          foundOrders
            .map((o) => {
              const tahap = [
                o.desainSent ? 'Desain OK' : 'Menunggu Desain',
                o.sublim?.status ? `Sublim: ${o.sublim.status}` : '',
                o.cuttingDone ? 'Cutting OK' : '',
                o.qc?.jmlSiapJahit ? `QC OK (${o.qc.jmlSiapJahit})` : '',
                o.packing?.status ? `Packing: ${o.packing.status}` : '',
              ]
                .filter(Boolean)
                .join(' -> ');
              const itemSummary = o.items
                .map((it) => `${it.namaModel} [${it.ukuran}] x${it.totalPcs}`)
                .join('; ');
              return `- ${o.nomorOrder} | ${maskSafeName(o.namaPelanggan)} (${o.platform || o.tipeOrder}) | ${o.totalPcs} pcs | Tgl: ${o.tanggalOrder} | Deadline: ${o.deadline || '-'} | Status: ${o.statusOrder} (${tahap}) | Bayar: ${o.statusBayar}, Sisa Tagihan: Rp${Math.round(o.sisaTagihan || 0).toLocaleString('id-ID')} | Item: ${itemSummary}${o.packing?.noResi && o.packing.noResi !== '-' ? ` | Resi (${o.packing.kurir || '-'}): ${o.packing.noResi}` : ''}`;
            })
            .join('\n')
      );
    }
  }

  // 3) Deadline / Unpaid / Ready Stock quick lookup for Admin CS
  if (/deadline|terlambat|telat|mendesak|belum kirim/i.test(qLower)) {
    const todayWib = getJakartaDateStr(0);
    const plus2Wib = getJakartaDateStr(2);
    const urgent = await prisma.order.findMany({
      where: {
        isDeleted: false,
        statusOrder: { notIn: ['Selesai', 'Dikirim', 'Dibatalkan'] },
        deadline: { notIn: ['-', ''], lte: plus2Wib },
      },
      select: {
        nomorOrder: true,
        namaPelanggan: true,
        platform: true,
        deadline: true,
        statusOrder: true,
        totalPcs: true,
      },
      orderBy: { deadline: 'asc' },
      take: 8,
    });
    if (urgent.length) {
      sections.push(
        `ORDER DEADLINE DEKAT / LEWAT (<= ${plus2Wib}, hari ini ${todayWib}):\n` +
          urgent
            .map(
              (u) =>
                `- ${u.nomorOrder} | ${maskSafeName(u.namaPelanggan)} (${u.platform}) | ${u.totalPcs} pcs | Deadline: ${u.deadline} | Status: ${u.statusOrder}`
            )
            .join('\n')
      );
    }
  }

  if (/ready stock|stok ready|stok jadi/i.test(qLower)) {
    const readyItems = await prisma.inventoryItem.findMany({
      where: {
        stok: { gt: 0 },
        OR: [
          { kategori: { contains: 'Ready', mode: 'insensitive' } },
          { kategori: { contains: 'Jersey', mode: 'insensitive' } },
        ],
      },
      select: { kode: true, nama: true, stok: true, satuan: true },
      take: 10,
    });
    if (readyItems.length) {
      sections.push(
        `STOK JERSEY READY TERSEDIA:\n` +
          readyItems
            .map((r) => `- [${r.kode}] ${r.nama}: ${r.stok} ${r.satuan}`)
            .join('\n')
      );
    }
  }

  if (!isOwner && /omzet|profit|laba|hpp|keuangan|gaji|biaya operasional/i.test(qLower)) {
    sections.push(
      'CATATAN KEAMANAN SERVER: Akses role ini TIDAK memiliki izin melihat data omzet global, HPP internal, margin, atau biaya operasional perusahaan.'
    );
  }

  return sections.join('\n\n');
}
