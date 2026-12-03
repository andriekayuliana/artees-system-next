import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';
import {
  GasUser,
  requireGasUser,
  isOwnerOrAdminRole,
  PRIVATE_MARKETPLACE_SHOPS,
  PrivateMarketplaceShopDef,
  resolvePrivateMarketplaceShop,
  findPrivateShopByKeyOrUsername,
  normalizeMarketplaceOrderNo,
  isOpeningReceivableOrder,
  formatWibCompactDate,
  formatWibDateOnly,
  makeRand3,
  logGasActivity,
} from './context';

export interface ParsedMarketplaceRow {
  externalOrderId: string;
  transactionType: string;
  orderDate: string;
  releaseDate: string;
  buyer: string;
  paymentMethod: string;
  courier: string;
  productSummary: string;
  grossAmount: number;
  feeAmount: number;
  feePct: number;
  netAmount: number;
  pph22: number;
  amsCommission: number;
  preOrderFee: number;
}

export interface ParsedWithdrawalRow {
  type: string;
  refId: string;
  requestTime: string;
  amount: number;
  status: string;
  successTime: string;
  bankAccount: string;
}

function parseExcelNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const s = String(val ?? '').trim();
  if (!s || s === '-') return 0;
  const cleaned = s.replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizeMarketplaceDate(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s || s === '-') return '';
  const m = s.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return s.slice(0, 10);
}

/**
 * Computes the true cell bounding range from all keys in the worksheet before
 * converting to a 2D array, bypassing broken/truncated `<dimension>` tags (e.g. TikTok exports).
 */
function sheetToMatrix(ws: XLSX.WorkSheet | undefined): any[][] {
  if (!ws) return [];
  let maxR = 0;
  let maxC = 0;
  let hasCell = false;
  for (const key of Object.keys(ws)) {
    if (key.startsWith('!')) continue;
    hasCell = true;
    const pos = XLSX.utils.decode_cell(key);
    if (pos.r > maxR) maxR = pos.r;
    if (pos.c > maxC) maxC = pos.c;
  }
  if (!hasCell) return [];
  const range = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
  return XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', range });
}

function parseShopeeWorkbook(wb: XLSX.WorkBook) {
  const summaryWs = wb.Sheets['Summary'];
  const penghasilanWs = wb.Sheets['Penghasilan'];
  if (!penghasilanWs) throw new Error('Sheet "Penghasilan" tidak ditemukan pada file Shopee.');

  let shopeeUsername = '';
  let periodFrom = '';
  let periodTo = '';
  if (summaryWs) {
    const sRows = sheetToMatrix(summaryWs);
    for (const r of sRows) {
      const k = String(r[0] || '').trim().toLowerCase();
      const v = String(r[1] || '').trim();
      if (k.includes('username') && v) shopeeUsername = v.toLowerCase();
      else if (k === 'dari' && v) periodFrom = normalizeMarketplaceDate(v);
      else if (k === 'ke' && v) periodTo = normalizeMarketplaceDate(v);
    }
  }

  const pRows = sheetToMatrix(penghasilanWs);
  let headerIdx = -1;
  for (let i = 0; i < Math.min(10, pRows.length); i++) {
    const line = pRows[i].map((c: any) => String(c || '').trim().toLowerCase());
    if (line.includes('no. pesanan') && line.includes('total penghasilan')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) throw new Error('Header kolom "No. Pesanan" & "Total Penghasilan" tidak ditemukan di sheet Penghasilan.');

  const hdr = pRows[headerIdx].map((c: any) => String(c || '').trim());
  const col = (name: string) => hdr.findIndex((h) => h.toLowerCase() === name.toLowerCase());

  const iViewBy = col('Lihat berdasarkan');
  const iOrderNo = col('No. Pesanan');
  const iProductName = col('Nama Produk');
  const iOrderDate = col('Waktu Pesanan Dibuat');
  const iReleaseDate = col('Tanggal Dana Dilepaskan');
  const iType = col('Tipe Pesanan');
  const iNet = col('Total Penghasilan');
  const iGross = col('Harga Produk');
  const iPph = col('PPh 22');
  const iAms = col('Biaya Komisi AMS');
  const iPreOrder = col('Layanan Produk Pre-Order');
  const iBuyer = col('Username (Pembeli)');
  const iPayMethod = col('Metode pembayaran pembeli');
  const iCourier = col('Nama Kurir');

  const skuByOrder: Record<string, string[]> = {};
  for (let r = headerIdx + 1; r < pRows.length; r++) {
    const row = pRows[r];
    const no = String(row[iOrderNo] || '').trim();
    if (!no) continue;
    const viewType = iViewBy >= 0 ? String(row[iViewBy] || '').trim().toLowerCase() : 'order';
    if (viewType === 'sku' && iProductName >= 0) {
      const pName = String(row[iProductName] || '').trim();
      if (pName && pName !== '-') {
        if (!skuByOrder[no]) skuByOrder[no] = [];
        skuByOrder[no].push(pName);
      }
    }
  }

  const seenOrders = new Set<string>();
  const rows: ParsedMarketplaceRow[] = [];
  for (let r = headerIdx + 1; r < pRows.length; r++) {
    const row = pRows[r];
    const extId = normalizeMarketplaceOrderNo(String(row[iOrderNo] || ''));
    if (!extId) continue;
    const viewType = iViewBy >= 0 ? String(row[iViewBy] || '').trim().toLowerCase() : 'order';
    if (iViewBy >= 0 && viewType !== 'order') continue;
    if (seenOrders.has(extId)) continue;
    seenOrders.add(extId);

    const gross = Math.round(parseExcelNumber(iGross >= 0 ? row[iGross] : 0));
    const net = Math.round(parseExcelNumber(row[iNet]));
    const fee = gross - net;
    const feePct = gross > 0 ? Math.round((fee / gross) * 1000) / 10 : 0;

    rows.push({
      externalOrderId: extId,
      transactionType: iType >= 0 ? String(row[iType] || 'Normal Order').trim() : 'Normal Order',
      orderDate: normalizeMarketplaceDate(iOrderDate >= 0 ? row[iOrderDate] : ''),
      releaseDate: normalizeMarketplaceDate(iReleaseDate >= 0 ? row[iReleaseDate] : '') || formatWibDateOnly(),
      buyer: iBuyer >= 0 ? String(row[iBuyer] || '-').trim() : '-',
      paymentMethod: iPayMethod >= 0 ? String(row[iPayMethod] || 'Shopee').trim() : 'Shopee',
      courier: iCourier >= 0 ? String(row[iCourier] || '-').trim() : '-',
      productSummary: (skuByOrder[String(row[iOrderNo] || '').trim()] || []).join(' • ') || '-',
      grossAmount: gross,
      feeAmount: fee,
      feePct,
      netAmount: net,
      pph22: Math.round(Math.abs(parseExcelNumber(iPph >= 0 ? row[iPph] : 0))),
      amsCommission: Math.round(Math.abs(parseExcelNumber(iAms >= 0 ? row[iAms] : 0))),
      preOrderFee: Math.round(Math.abs(parseExcelNumber(iPreOrder >= 0 ? row[iPreOrder] : 0))),
    });
  }

  return {
    format: 'shopee' as const,
    detectedShop: findPrivateShopByKeyOrUsername(shopeeUsername),
    shopeeUsername,
    period: { from: periodFrom, to: periodTo },
    rows,
    withdrawals: [] as ParsedWithdrawalRow[],
  };
}

function parseTiktokWorkbook(wb: XLSX.WorkBook) {
  const detailWs = wb.Sheets['Detail pesanan'];
  if (!detailWs) throw new Error('Sheet "Detail pesanan" tidak ditemukan pada file TikTok.');

  let periodFrom = '';
  let periodTo = '';
  const laporanWs = wb.Sheets['Laporan'];
  if (laporanWs) {
    const lRows = sheetToMatrix(laporanWs);
    for (const r of lRows) {
      if (String(r[0] || '').trim().toLowerCase() === 'periode') {
        const parts = String(r[1] || '').split('-');
        if (parts[0]) periodFrom = normalizeMarketplaceDate(parts[0]);
        if (parts[1]) periodTo = normalizeMarketplaceDate(parts[1]);
        break;
      }
    }
  }

  const dRows = sheetToMatrix(detailWs);
  if (dRows.length < 2) throw new Error('Data pesanan kosong di sheet "Detail pesanan".');
  const hdr = dRows[0].map((c: any) => String(c || '').trim());
  const col = (name: string) => hdr.findIndex((h) => h.toLowerCase() === name.toLowerCase());

  const iId = col('ID Pesanan/Penyesuaian');
  const iRelatedId = col('ID pesanan terkait');
  const iType = col('Jenis transaksi');
  const iOrderDate = col('Waktu pemesanan');
  const iReleaseDate = col('Waktu pembayaran pesanan');
  const iNet = col('Jumlah penyelesaian pembayaran');
  const iGross = col('Total Pendapatan');
  const iTotalFee = col('Total Biaya');
  const iPreOrder = col('Biaya layanan pre-order');
  const iAms = col('Komisi Afiliasi');
  const iPph = col('PPh Pasal 22 dipungut');
  const iProduct = col('Detail produk terjual');

  if (iId === -1 || iNet === -1) {
    throw new Error('Kolom "ID Pesanan/Penyesuaian" atau "Jumlah penyelesaian pembayaran" tidak ditemukan.');
  }

  const rows: ParsedMarketplaceRow[] = [];
  for (let r = 1; r < dRows.length; r++) {
    const row = dRows[r];
    const extId = normalizeMarketplaceOrderNo(String(row[iId] || (iRelatedId >= 0 ? row[iRelatedId] : '') || ''));
    if (!extId) continue;

    const gross = Math.round(parseExcelNumber(iGross >= 0 ? row[iGross] : 0));
    const net = Math.round(parseExcelNumber(row[iNet]));
    const totalFeeRaw = iTotalFee >= 0 ? Math.abs(Math.round(parseExcelNumber(row[iTotalFee]))) : Math.max(0, gross - net);
    const fee = gross > 0 ? gross - net : totalFeeRaw;
    const feePct = gross > 0 ? Math.round((fee / gross) * 1000) / 10 : 0;

    rows.push({
      externalOrderId: extId,
      transactionType: iType >= 0 ? String(row[iType] || 'Pesanan').trim() : 'Pesanan',
      orderDate: normalizeMarketplaceDate(iOrderDate >= 0 ? row[iOrderDate] : ''),
      releaseDate: normalizeMarketplaceDate(iReleaseDate >= 0 ? row[iReleaseDate] : '') || formatWibDateOnly(),
      buyer: '-',
      paymentMethod: 'TikTok Shop',
      courier: '-',
      productSummary: iProduct >= 0 ? String(row[iProduct] || '-').trim() : '-',
      grossAmount: gross,
      feeAmount: fee,
      feePct,
      netAmount: net,
      pph22: Math.round(Math.abs(parseExcelNumber(iPph >= 0 ? row[iPph] : 0))),
      amsCommission: Math.round(Math.abs(parseExcelNumber(iAms >= 0 ? row[iAms] : 0))),
      preOrderFee: Math.round(Math.abs(parseExcelNumber(iPreOrder >= 0 ? row[iPreOrder] : 0))),
    });
  }

  const withdrawals: ParsedWithdrawalRow[] = [];
  const wdWs = wb.Sheets['Riwayat penarikan'];
  if (wdWs) {
    const wRows = sheetToMatrix(wdWs);
    if (wRows.length > 1) {
      const wHdr = wRows[0].map((c: any) => String(c || '').trim().toLowerCase());
      const wc = (n: string) => wHdr.findIndex((h) => h === n.toLowerCase());
      const wiType = wc('jenis transaksi');
      const wiRef = wc('id referensi');
      const wiReq = wc('waktu permintaan');
      const wiTot = wc('total');
      const wiSt = wc('status');
      const wiSuc = wc('waktu keberhasilan');
      const wiBank = wc('rekening bank');
      for (let r = 1; r < wRows.length; r++) {
        const row = wRows[r];
        if (!row[wiType] && !row[wiRef]) continue;
        withdrawals.push({
          type: String(row[wiType] || '-').trim(),
          refId: String(row[wiRef] || '-').trim(),
          requestTime: normalizeMarketplaceDate(row[wiReq]),
          amount: Math.round(parseExcelNumber(row[wiTot])),
          status: String(row[wiSt] || '-').trim(),
          successTime: normalizeMarketplaceDate(row[wiSuc]),
          bankAccount: String(row[wiBank] || '-').trim(),
        });
      }
    }
  }

  return {
    format: 'tiktok' as const,
    detectedShop: PRIVATE_MARKETPLACE_SHOPS[3], // TIKTOK_RISEON
    shopeeUsername: '',
    period: { from: periodFrom, to: periodTo },
    rows,
    withdrawals,
  };
}

function parseMarketplaceExcelBase64(fileBase64: string) {
  const cleanB64 = String(fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) throw new Error('File Excel kosong.');
  const buf = Buffer.from(cleanB64, 'base64');
  const wb = XLSX.read(buf, { type: 'buffer' });
  if (wb.Sheets['Penghasilan']) return parseShopeeWorkbook(wb);
  if (wb.Sheets['Detail pesanan']) return parseTiktokWorkbook(wb);
  throw new Error('Format file tidak dikenali. Pastikan upload file Excel asli "Income/Penghasilan" dari Shopee atau TikTok Shop.');
}

/**
 * Shared aggregator computing gross, marketplace fees, settled payouts,
 * and pending escrow separately for the 4 official private shops vs Fix-Price Resellers.
 */
export function buildMarketplaceShopBreakdown(orderRows: any[]) {
  const map: Record<
    string,
    {
      key: string;
      label: string;
      shortLabel: string;
      namaPelanggan: string;
      platform: string;
      shopeeUsername: string;
      isPrivateShop: boolean;
      totalOrders: number;
      grossTotal: number;
      feeTotal: number;
      avgFeePct: number;
      settledCount: number;
      settledNet: number;
      escrowPendingCount: number;
      escrowPendingAmount: number;
      legacyUnreconciledCount: number;
      legacyUnreconciledAmount: number;
    }
  > = {};

  for (const s of PRIVATE_MARKETPLACE_SHOPS) {
    map[s.key] = {
      key: s.key,
      label: s.label,
      shortLabel: s.shortLabel,
      namaPelanggan: s.namaPelanggan,
      platform: s.platform,
      shopeeUsername: s.shopeeUsername || '',
      isPrivateShop: true,
      totalOrders: 0,
      grossTotal: 0,
      feeTotal: 0,
      avgFeePct: 0,
      settledCount: 0,
      settledNet: 0,
      escrowPendingCount: 0,
      escrowPendingAmount: 0,
      legacyUnreconciledCount: 0,
      legacyUnreconciledAmount: 0,
    };
  }

  const resellerBucket = {
    key: 'RESELLER_FIX',
    label: 'Reseller Online (Harga Fix)',
    shortLabel: 'Reseller (Harga Fix)',
    namaPelanggan: 'Reseller',
    platform: 'Reseller Direct',
    shopeeUsername: '',
    isPrivateShop: false,
    totalOrders: 0,
    grossTotal: 0,
    feeTotal: 0,
    avgFeePct: 0,
    settledCount: 0,
    settledNet: 0,
    escrowPendingCount: 0,
    escrowPendingAmount: 0,
    legacyUnreconciledCount: 0,
    legacyUnreconciledAmount: 0,
  };

  for (const o of orderRows) {
    if (o.isDeleted || o.statusOrder === 'Dibatalkan' || o.statusOrder === 'Retur') continue;
    if (isOpeningReceivableOrder(o)) continue;
    if (String(o.tipeOrder || '').toLowerCase() !== 'online') continue;

    const shop = resolvePrivateMarketplaceShop(o);
    const target = shop ? map[shop.key] : resellerBucket;
    const fee = Math.max(0, Math.round(Number(o.biayaAdminMarketplace) || 0));
    const tagihan = Math.max(0, Math.round(Number(o.totalTagihan) || 0));
    const paid = Math.max(0, Math.round(Number(o.totalBayar) || 0));
    const sisa = Math.max(0, Math.round(Number(o.sisaTagihan) || 0));
    const gross = fee > 0 ? tagihan + fee : tagihan;
    const mpNo = normalizeMarketplaceOrderNo(o.nomorMarketplace);

    target.totalOrders++;
    target.grossTotal += gross;
    target.feeTotal += fee;

    if (sisa <= 0 && (paid > 0 || tagihan === 0)) {
      target.settledCount++;
      target.settledNet += paid || tagihan;
    } else if (sisa > 0) {
      if (shop && !mpNo) {
        target.legacyUnreconciledCount++;
        target.legacyUnreconciledAmount += sisa;
      } else {
        target.escrowPendingCount++;
        target.escrowPendingAmount += sisa;
      }
    }
  }

  const shops = Object.values(map).map((s) => ({
    ...s,
    avgFeePct: s.grossTotal > 0 ? Math.round((s.feeTotal / s.grossTotal) * 1000) / 10 : 0,
  }));

  return {
    shops,
    reseller: resellerBucket,
    totals: {
      settledNet: shops.reduce((a, b) => a + b.settledNet, 0),
      feeTotal: shops.reduce((a, b) => a + b.feeTotal, 0),
      escrowPendingCount: shops.reduce((a, b) => a + b.escrowPendingCount, 0),
      escrowPendingAmount: shops.reduce((a, b) => a + b.escrowPendingAmount, 0),
      legacyUnreconciledCount: shops.reduce((a, b) => a + b.legacyUnreconciledCount, 0),
      legacyUnreconciledAmount: shops.reduce((a, b) => a + b.legacyUnreconciledAmount, 0),
    },
  };
}

export async function handlePreviewMarketplaceReconcile(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'FINANCE') {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Finance yang berhak melakukan rekonsiliasi marketplace.');
  }

  const parsed = parseMarketplaceExcelBase64(payload?.fileBase64);
  const overrideShop = payload?.overrideShopKey ? findPrivateShopByKeyOrUsername(payload.overrideShopKey) : null;
  const effectiveShop: PrivateMarketplaceShopDef | null = overrideShop || parsed.detectedShop;
  if (!effectiveShop) {
    throw new Error(
      `Username Shopee "${parsed.shopeeUsername || '-'}" belum dikenali. Pilih toko secara manual pada dropdown toko sebelum upload.`
    );
  }

  const dbOrders = await prisma.order.findMany({
    where: {
      isDeleted: false,
      tipeOrder: 'Online',
      NOT: { statusOrder: { in: ['Dibatalkan', 'Retur'] } },
    },
    select: {
      id: true,
      nomorOrder: true,
      tanggalOrder: true,
      namaPelanggan: true,
      platform: true,
      akunToko: true,
      nomorMarketplace: true,
      totalPcs: true,
      totalTagihan: true,
      totalBayar: true,
      sisaTagihan: true,
      statusBayar: true,
      statusOrder: true,
      biayaAdminMarketplace: true,
      payments: { select: { noPayment: true } },
    },
  });

  const byMpNo: Record<string, any> = {};
  const fileMpSet = new Set(parsed.rows.map((r) => r.externalOrderId));
  const pendingEscrow: any[] = [];

  for (const ord of dbOrders) {
    const mpNo = normalizeMarketplaceOrderNo(ord.nomorMarketplace);
    if (mpNo && !byMpNo[mpNo]) byMpNo[mpNo] = ord;

    const shopOfOrder = resolvePrivateMarketplaceShop(ord);
    if (
      shopOfOrder &&
      shopOfOrder.key === effectiveShop.key &&
      mpNo &&
      !fileMpSet.has(mpNo) &&
      (Number(ord.sisaTagihan) || 0) > 0
    ) {
      pendingEscrow.push({
        orderId: ord.id,
        nomorOrder: ord.nomorOrder,
        nomorMarketplace: ord.nomorMarketplace,
        tanggalOrder: ord.tanggalOrder,
        akunToko: ord.akunToko || '-',
        totalPcs: ord.totalPcs || 0,
        totalTagihan: Math.round(ord.totalTagihan || 0),
        sisaTagihan: Math.round(ord.sisaTagihan || 0),
        statusOrder: ord.statusOrder,
      });
    }
  }

  const releaseMap: Record<string, { date: string; count: number; gross: number; fee: number; net: number }> = {};
  let grossTotal = 0;
  let feeTotal = 0;
  let netTotal = 0;
  let pph22Total = 0;
  let amsTotal = 0;
  let matchedReadyCount = 0;
  let matchedReadyNet = 0;
  let alreadySyncedCount = 0;
  let missingInAppCount = 0;

  const previewRows = parsed.rows.map((r) => {
    grossTotal += r.grossAmount;
    feeTotal += r.feeAmount;
    netTotal += r.netAmount;
    pph22Total += r.pph22;
    amsTotal += r.amsCommission;

    if (!releaseMap[r.releaseDate]) {
      releaseMap[r.releaseDate] = { date: r.releaseDate, count: 0, gross: 0, fee: 0, net: 0 };
    }
    releaseMap[r.releaseDate].count++;
    releaseMap[r.releaseDate].gross += r.grossAmount;
    releaseMap[r.releaseDate].fee += r.feeAmount;
    releaseMap[r.releaseDate].net += r.netAmount;

    const matchOrd = byMpNo[r.externalOrderId];
    if (!matchOrd) {
      missingInAppCount++;
      return { ...r, status: 'missing_in_app' as const };
    }

    const hasMpPay = (matchOrd.payments || []).some((p: any) => String(p.noPayment || '').toUpperCase() === `MP-${r.externalOrderId}`);
    const alreadyPaid = hasMpPay || ((Number(matchOrd.sisaTagihan) || 0) <= 0 && matchOrd.statusBayar === 'Lunas');
    const webTagihan = Math.round(Number(matchOrd.totalTagihan) || 0);
    const diff = r.netAmount - webTagihan;

    if (alreadyPaid) {
      alreadySyncedCount++;
      return {
        ...r,
        status: 'already_synced' as const,
        orderId: matchOrd.id,
        nomorOrder: matchOrd.nomorOrder,
        akunToko: matchOrd.akunToko || '-',
        webAppTagihan: webTagihan,
        diffVsWebApp: diff,
      };
    }

    matchedReadyCount++;
    matchedReadyNet += r.netAmount;
    return {
      ...r,
      status: 'matched_ready' as const,
      orderId: matchOrd.id,
      nomorOrder: matchOrd.nomorOrder,
      akunToko: matchOrd.akunToko || '-',
      webAppTagihan: webTagihan,
      diffVsWebApp: diff,
    };
  });

  const avgFeePct = grossTotal > 0 ? Math.round((feeTotal / grossTotal) * 1000) / 10 : 0;

  return {
    format: parsed.format,
    detectedShop: effectiveShop,
    shopeeUsername: parsed.shopeeUsername,
    period: parsed.period,
    summary: {
      fileOrderCount: parsed.rows.length,
      grossTotal,
      feeTotal,
      avgFeePct,
      netTotal,
      pph22Total,
      amsTotal,
      matchedReadyCount,
      matchedReadyNet,
      alreadySyncedCount,
      missingInAppCount,
      pendingEscrowCount: pendingEscrow.length,
      pendingEscrowAmount: pendingEscrow.reduce((s, x) => s + x.sisaTagihan, 0),
    },
    byReleaseDate: Object.values(releaseMap).sort((a, b) => a.date.localeCompare(b.date)),
    withdrawals: parsed.withdrawals,
    rows: previewRows,
    pendingEscrow,
  };
}

export async function handleApplyMarketplaceReconcile(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'FINANCE') {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Finance yang berhak menerapkan rekonsiliasi.');
  }

  const shop = findPrivateShopByKeyOrUsername(payload?.shopKey);
  if (!shop) throw new Error('Identitas toko marketplace tidak valid.');
  const rows: any[] = Array.isArray(payload?.rows) ? payload.rows : [];
  if (rows.length === 0) throw new Error('Tidak ada baris siap sinkron untuk diproses.');

  const compactDate = formatWibCompactDate();
  const todayStr = formatWibDateOnly();
  let appliedCount = 0;
  let totalNetApplied = 0;
  let totalFeeApplied = 0;
  const byDateBatch: Record<string, { net: number; fee: number; count: number }> = {};

  await prisma.$transaction(async (tx) => {
    for (const r of rows) {
      const ordId = String(r.orderId || '').trim();
      const extId = normalizeMarketplaceOrderNo(r.externalOrderId);
      if (!ordId || !extId) continue;

      const ord = await tx.order.findUnique({
        where: { id: ordId },
        include: { payments: { select: { noPayment: true } } },
      });
      if (!ord || ord.isDeleted || ord.statusOrder === 'Dibatalkan') continue;

      const mpPayNo = `MP-${extId}`;
      const alreadyDone =
        (ord.payments || []).some((p) => String(p.noPayment || '').toUpperCase() === mpPayNo) ||
        ((Number(ord.sisaTagihan) || 0) <= 0 && ord.statusBayar === 'Lunas');
      if (alreadyDone) continue;

      const gross = Math.round(Number(r.grossAmount) || 0);
      const fee = Math.round(Number(r.feeAmount) || 0);
      const net = Math.round(Number(r.netAmount) || 0);
      const releaseDate = normalizeMarketplaceDate(r.releaseDate) || todayStr;
      const newPaid = (Number(ord.totalBayar) || 0) + net;
      const newSisa = Math.max(0, net - newPaid);

      await tx.order.update({
        where: { id: ord.id },
        data: {
          namaPelanggan: shop.namaPelanggan,
          platform: shop.platform,
          nomorMarketplace: extId,
          hargaKotor: gross > 0 ? gross : net + fee,
          biayaAdminMarketplace: Math.max(0, fee),
          totalTagihan: net,
          totalBayar: newPaid,
          sisaTagihan: newSisa,
          statusBayar: newSisa <= 0 ? 'Lunas' : 'DP / Sebagian',
        },
      });

      await tx.orderPayment.create({
        data: {
          id: `PAY-ID-${compactDate}-${Math.floor(Math.random() * 100000)}-${appliedCount}`,
          noPayment: mpPayNo,
          orderId: ord.id,
          tanggal: releaseDate,
          tahap: 'Pencairan Marketplace',
          metode: shop.platform,
          nominal: net,
          buktiUrl: '',
          catatan: `Rekon ${shop.shortLabel} | Kotor Rp ${gross.toLocaleString('id-ID')} • Potongan Rp ${fee.toLocaleString('id-ID')}`,
          createdBy: user.namaLengkap,
        },
      });

      if (!byDateBatch[releaseDate]) byDateBatch[releaseDate] = { net: 0, fee: 0, count: 0 };
      byDateBatch[releaseDate].net += net;
      byDateBatch[releaseDate].fee += fee;
      byDateBatch[releaseDate].count++;

      appliedCount++;
      totalNetApplied += net;
      totalFeeApplied += fee;
    }

    for (const [relDate, batch] of Object.entries(byDateBatch)) {
      if (batch.net === 0) continue;
      await tx.financeBiaya.create({
        data: {
          id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 100000)}-${makeRand3()}`,
          noTransaksi: `RKN-${relDate.replace(/-/g, '')}-${makeRand3()}`,
          tanggal: relDate,
          jenisArus: 'Pemasukan',
          kategori: 'Pencairan Marketplace',
          nominal: batch.net,
          refId: shop.key,
          keterangan: `Pencairan ${shop.shortLabel} (${batch.count} Order • Potongan MP Rp ${batch.fee.toLocaleString('id-ID')}) [Buku: Pajak]`,
          createdBy: user.namaLengkap,
        },
      });
    }
  });

  if (appliedCount === 0) {
    throw new Error('Semua order pada daftar ini sudah pernah disinkronkan sebelumnya.');
  }

  await logGasActivity(
    user.userId,
    user.username,
    'Rekonsiliasi Marketplace',
    'Finance',
    shop.key,
    '-',
    `Rp ${totalNetApplied.toLocaleString('id-ID')}`,
    `${shop.shortLabel}: ${appliedCount} order cair (Potongan Rp ${totalFeeApplied.toLocaleString('id-ID')})`
  );

  return {
    success: true,
    appliedCount,
    totalNetApplied,
    totalFeeApplied,
    message: `Berhasil menyinkronkan ${appliedCount} order ${shop.shortLabel} — Dana bersih Rp ${totalNetApplied.toLocaleString('id-ID')} masuk Buku Kas!`,
  };
}
