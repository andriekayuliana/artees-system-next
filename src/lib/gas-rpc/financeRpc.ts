import { prisma } from '@/lib/prisma';
import {
  GasUser,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  isOpeningReceivableOrder,
  resolvePrivateMarketplaceShop,
  normalizeMarketplaceOrderNo,
  formatWibDateTime,
  formatWibDateOnly,
  formatWibCompactDate,
  makeRand3,
  logGasActivity,
  getSettingJson,
  setSettingJson,
  bumpSyncDomains,
} from './context';
import { getWorksheetKpiSummary, getTodayDailyChecklistSummary } from './productionRpc';
import { buildMarketplaceShopBreakdown } from './marketplaceRpc';
import { withServerMicroCache } from './mediaCache';

export async function handleGetFinanceSummary(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isOwner = isOwnerRole(user.role);
  const isAdmin = isOwnerOrAdminRole(user.role);
  if (!isOwner && !isAdmin) {
    throw new Error('Akses ditolak: Modul Keuangan hanya dapat diakses oleh Owner dan Admin.');
  }

  const periode = filters?.periode ? String(filters.periode) : 'all';
  const buku = filters?.buku ? String(filters.buku) : 'all';
  const dateFrom = filters?.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(String(filters.dateFrom).trim()) ? String(filters.dateFrom).trim() : '';
  const dateTo = filters?.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(String(filters.dateTo).trim()) ? String(filters.dateTo).trim() : '';
  const todayStr = formatWibDateOnly();
  const shiftDays = (d: number) => formatWibDateOnly(new Date(Date.now() + d * 86400000));
  let minDateStr = dateFrom;
  const maxDateStr = dateTo;
  if (!minDateStr && !maxDateStr) {
    if (periode === 'today') minDateStr = todayStr;
    else if (periode === '7d') minDateStr = shiftDays(-6);
    else if (periode === '30d') minDateStr = shiftDays(-29);
    else if (periode === '90d') minDateStr = shiftDays(-89);
  }

  return withServerMicroCache(
    `financeSummary:${periode}:${buku}:${minDateStr}:${maxDateStr}:${isOwner ? 'owner' : 'adm'}`,
    ['finance', 'order', 'inventory', 'hrd'],
    60000,
    async () => {
  const [biayaRows, orderRows, makloonRows, poRows, hppRows, poItemRows, supRows, invRows] = await Promise.all([
    prisma.financeBiaya.findMany({ orderBy: { id: 'desc' } }),
    prisma.order.findMany({
      select: {
        id: true,
        nomorOrder: true,
        tipeOrder: true,
        jenisPesanan: true,
        platform: true,
        nomorMarketplace: true,
        biayaAdminMarketplace: true,
        statusOrder: true,
        isDeleted: true,
        tanggalOrder: true,
        namaPelanggan: true,
        nomorWa: true,
        totalPcs: true,
        totalTagihan: true,
        totalBayar: true,
        sisaTagihan: true,
        deadline: true,
        catatan: true,
      },
      orderBy: { id: 'desc' },
    }),
    prisma.makloonInvoice.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }),
    prisma.purchasingPO.findMany({ orderBy: { id: 'desc' } }),
    isOwner ? prisma.financeHPP.findMany() : Promise.resolve([]),
    prisma.purchasingItem.findMany(),
    prisma.supplier.findMany(),
    prisma.inventoryItem.findMany({ select: { id: true, kode: true, nama: true, satuan: true } }),
  ]);

  const orderBukuMap: Record<string, string> = {};
  for (const o of orderRows) {
    const tag = (o.tipeOrder || 'Online').toLowerCase() === 'online' ? 'pajak' : 'nonpajak';
    orderBukuMap[o.id] = tag;
    orderBukuMap[o.nomorOrder] = tag;
  }

  let totalPemasukan = 0;
  let totalPengeluaran = 0;
  let pemasukanCount = 0;
  let pengeluaranCount = 0;
  const dailyMap: Record<string, { pemasukan: number; pengeluaran: number; inCount: number; outCount: number }> = {};
  const catOutMap: Record<string, { nominal: number; count: number }> = {};
  const catInMap: Record<string, { nominal: number; count: number }> = {};
  const arusKasList: any[] = [];

  for (const b of biayaRows) {
    const tglStr = (b.tanggal || '').slice(0, 10);
    if (minDateStr && (!tglStr || tglStr < minDateStr)) continue;
    if (maxDateStr && (!tglStr || tglStr > maxDateStr)) continue;

    const nominal = b.nominal || 0;
    const jenis = b.jenisArus || '';
    const kat = b.kategori || 'Lainnya';
    const refId = (b.refId || '').trim();
    const ketRaw = b.keterangan || '-';
    const katLow = kat.toLowerCase();

    let rowBuku = 'umum';
    if (/\[Buku:\s*Pajak\]/i.test(ketRaw)) rowBuku = 'pajak';
    else if (/\[Buku:\s*Non-Pajak\]/i.test(ketRaw)) rowBuku = 'nonpajak';
    else if (refId && orderBukuMap[refId]) rowBuku = orderBukuMap[refId];
    else if (refId.startsWith('MKL-') || katLow.includes('makloon')) rowBuku = 'nonpajak';
    else if (katLow.includes('retur')) rowBuku = 'pajak';

    if (buku === 'pajak' && rowBuku === 'nonpajak') continue;
    if (buku === 'nonpajak' && rowBuku === 'pajak') continue;

    if (tglStr && !dailyMap[tglStr]) dailyMap[tglStr] = { pemasukan: 0, pengeluaran: 0, inCount: 0, outCount: 0 };
    if (jenis === 'Pemasukan') {
      totalPemasukan += nominal;
      pemasukanCount++;
      if (tglStr) {
        dailyMap[tglStr].pemasukan += nominal;
        dailyMap[tglStr].inCount++;
      }
      if (!catInMap[kat]) catInMap[kat] = { nominal: 0, count: 0 };
      catInMap[kat].nominal += nominal;
      catInMap[kat].count++;
    } else if (jenis === 'Pengeluaran') {
      totalPengeluaran += nominal;
      pengeluaranCount++;
      if (tglStr) {
        dailyMap[tglStr].pengeluaran += nominal;
        dailyMap[tglStr].outCount++;
      }
      if (!catOutMap[kat]) catOutMap[kat] = { nominal: 0, count: 0 };
      catOutMap[kat].nominal += nominal;
      catOutMap[kat].count++;
    }

    if (arusKasList.length < 400) {
      arusKasList.push({
        biayaId: b.id,
        noTransaksi: b.noTransaksi,
        tanggal: tglStr || '-',
        jenisArus: jenis,
        kategori: kat,
        bukuTag: rowBuku,
        nominal,
        keterangan: ketRaw,
        createdBy: b.createdBy || '-',
      });
    }
  }

  let piutangPelanggan = 0;
  let totalOmzet = 0;
  let totalPcsTerjual = 0;
  const piutangList: any[] = [];

  for (const ord of orderRows) {
    if (ord.isDeleted || ord.statusOrder === 'Dibatalkan' || ord.statusOrder === 'Retur') continue;
    const isOrdOnline = (ord.tipeOrder || 'Online').toLowerCase() === 'online';
    if (buku === 'pajak' && !isOrdOnline) continue;
    if (buku === 'nonpajak' && isOrdOnline) continue;

    const isOpeningRec = isOpeningReceivableOrder(ord);
    const mpShop = resolvePrivateMarketplaceShop(ord);
    const mpNo = normalizeMarketplaceOrderNo(ord.nomorMarketplace);
    if (!isOpeningRec) {
      totalOmzet += ord.totalTagihan || 0;
      totalPcsTerjual += ord.totalPcs || 0;
    }
    if ((ord.sisaTagihan || 0) > 0) {
      piutangPelanggan += ord.sisaTagihan;
      piutangList.push({
        orderId: ord.id,
        nomorOrder: ord.nomorOrder,
        tipeOrder: ord.tipeOrder || 'Online',
        jenisPesanan: ord.jenisPesanan || 'Full Order',
        isOpeningReceivable: isOpeningRec,
        isPrivateMarketplace: !!mpShop,
        hasMarketplaceNo: !!mpNo,
        shopLabel: mpShop ? mpShop.shortLabel : '',
        nomorMarketplace: ord.nomorMarketplace || '-',
        biayaAdminMarketplace: Math.round(ord.biayaAdminMarketplace || 0),
        tanggalOrder: (ord.tanggalOrder || '-').slice(0, 10),
        pelanggan: ord.namaPelanggan || '-',
        nomorWa: ord.nomorWa || '-',
        totalTagihan: Math.round(ord.totalTagihan || 0),
        totalBayar: Math.round(ord.totalBayar || 0),
        sisaTagihan: Math.round(ord.sisaTagihan || 0),
        deadline: (ord.deadline || '-').slice(0, 10),
        catatan: ord.catatan || '-',
      });
    }
  }

  if (buku !== 'pajak') {
    for (const mkl of makloonRows) {
      const mSisa = Math.round(Number(mkl.sisaTagihan) || 0);
      if (mSisa <= 0) continue;
      piutangPelanggan += mSisa;
      const poInfo = mkl.namaPo && mkl.namaPo !== '-' ? `PO: ${mkl.namaPo}` : '-';
      piutangList.push({
        orderId: mkl.id,
        nomorOrder: mkl.noInvoice,
        tipeOrder: 'Makloon',
        jenisPesanan: mkl.layanan || 'Print + Press',
        isOpeningReceivable: false,
        isMakloonInvoice: true,
        isPrivateMarketplace: false,
        hasMarketplaceNo: false,
        shopLabel: '',
        nomorMarketplace: '-',
        biayaAdminMarketplace: 0,
        tanggalOrder: (mkl.tanggal || '-').slice(0, 10),
        pelanggan: (mkl.klien || '-').trim(),
        nomorWa: mkl.noWa || '-',
        totalTagihan: Math.round(Number(mkl.totalTagihan) || 0),
        totalBayar: Math.round(Number(mkl.totalBayar) || 0),
        sisaTagihan: mSisa,
        deadline: poInfo,
        catatan: mkl.catatan && mkl.catatan !== '-' ? `${poInfo} • ${mkl.catatan}` : poInfo,
      });
    }
    piutangList.sort((a, b) => String(b.tanggalOrder || '').localeCompare(String(a.tanggalOrder || '')) || String(b.nomorOrder || '').localeCompare(String(a.nomorOrder || '')));
  }

  const supNameMap: Record<string, string> = {};
  for (const s of supRows) supNameMap[s.id] = s.namaToko;
  const invInfoMap: Record<string, { kode: string; nama: string; satuan: string }> = {};
  for (const ir of invRows) invInfoMap[ir.id] = { kode: ir.kode, nama: ir.nama, satuan: ir.satuan };
  const poItemsMap: Record<string, any[]> = {};
  for (const pi of poItemRows) {
    if (!poItemsMap[pi.poId]) poItemsMap[pi.poId] = [];
    const bi = invInfoMap[pi.barangId];
    poItemsMap[pi.poId].push({
      itemId: pi.id,
      barangId: pi.barangId,
      kodeBarang: bi?.kode || pi.barangId,
      namaBarang: bi?.nama || pi.barangId,
      jumlah: pi.jumlah,
      satuan: pi.satuan || bi?.satuan || '',
      hargaSatuan: pi.hargaSatuan || 0,
      subtotal: pi.subtotal || 0,
    });
  }

  let utangSupplier = 0;
  let utangSupplierCount = 0;
  let menungguHargaPoCount = 0;
  const poSupplierList: any[] = [];
  for (const po of poRows) {
    if (po.totalNilai <= 0 || po.statusBayar === 'Menunggu Harga') menungguHargaPoCount++;
    if (po.statusBayar !== 'Lunas') {
      utangSupplier += po.totalNilai || 0;
      utangSupplierCount++;
    }
    poSupplierList.push({
      poId: po.id,
      nomorPO: po.noPo,
      tanggalPO: (po.tanggal || '').slice(0, 10),
      supplierId: po.supplierId,
      supplierNama: supNameMap[po.supplierId] || po.supplierId || '-',
      totalNilai: Math.round(po.totalNilai || 0),
      metodeBayar: po.metodeBayar || '-',
      jatuhTempo: po.jatuhTempo || '-',
      statusBayar: po.statusBayar,
      statusTerima: po.statusTerima,
      tanggalTerima: (po.tglTerima || '').slice(0, 10),
      penerima: po.penerima || '-',
      catatan: po.catatan || '-',
      items: poItemsMap[po.id] || [],
    });
  }

  const dailyCashflow = Object.keys(dailyMap)
    .sort()
    .map((dStr) => {
      const p = dStr.split('-');
      const masuk = Math.round(dailyMap[dStr].pemasukan);
      const keluar = Math.round(dailyMap[dStr].pengeluaran);
      return {
        date: dStr,
        label: p.length === 3 ? `${p[2]}/${p[1]}` : dStr,
        pemasukan: masuk,
        pengeluaran: keluar,
        netto: masuk - keluar,
        inCount: dailyMap[dStr].inCount || 0,
        outCount: dailyMap[dStr].outCount || 0,
      };
    });

  const buildCat = (mapObj: Record<string, { nominal: number; count: number }>, totalSum: number) =>
    Object.keys(mapObj)
      .map((k) => {
        const val = Math.round(mapObj[k].nominal);
        return {
          kategori: k,
          nominal: val,
          count: mapObj[k].count || 0,
          pct: totalSum > 0 ? Math.round((val / totalSum) * 1000) / 10 : 0,
        };
      })
      .sort((a, b) => b.nominal - a.nominal);

  const marketplaceBreakdown = buildMarketplaceShopBreakdown(orderRows);
  const marketplacePayoutHistory = biayaRows
    .filter((b) => String(b.kategori || '') === 'Pencairan Marketplace')
    .slice(0, 40)
    .map((b) => ({
      biayaId: b.id,
      noTransaksi: b.noTransaksi,
      tanggal: (b.tanggal || '').slice(0, 10) || '-',
      shopKey: b.refId || '-',
      nominal: Math.round(b.nominal || 0),
      keterangan: b.keterangan || '-',
      createdBy: b.createdBy || '-',
    }));

  const res: any = {
    totalPemasukan: Math.round(totalPemasukan),
    totalPengeluaran: Math.round(totalPengeluaran),
    saldoKasRiil: Math.round(totalPemasukan - totalPengeluaran),
    pemasukanCount,
    pengeluaranCount,
    piutangPelanggan: Math.round(piutangPelanggan),
    piutangCount: piutangList.length,
    piutangList,
    marketplaceBreakdown,
    marketplacePayoutHistory,
    utangSupplier: Math.round(utangSupplier),
    utangSupplierCount,
    menungguHargaPoCount,
    poSupplierList,
    totalOmzet: Math.round(totalOmzet),
    totalPcsTerjual,
    dailyCashflow,
    expenseByCategory: buildCat(catOutMap, totalPengeluaran),
    incomeByCategory: buildCat(catInMap, totalPemasukan),
    arusKasList,
    isOwner,
  };

  if (isOwner) {
    let defaultHppVal = 60000;
    if (hppRows.length > 0) {
      const last = hppRows[hppRows.length - 1].nilaiHpp;
      if (last > 0) defaultHppVal = last;
    }
    const totalEstimasiHPP = totalPcsTerjual * defaultHppVal;
    res.totalEstimasiHPP = Math.round(totalEstimasiHPP);
    res.labaKotor = Math.round(totalOmzet - totalEstimasiHPP);
    res.labaBersih = Math.round(totalPemasukan - totalPengeluaran);
  }
  return res;
    }
  );
}

export async function handleGetHPP(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang dapat melihat konfigurasi HPP Rahasia.');
  }
  const rows = await prisma.financeHPP.findMany({ orderBy: { id: 'asc' } });
  return rows.map((r) => ({
    hppId: r.id,
    namaModel: r.namaModel,
    nilaiHpp: r.nilaiHpp,
    tanggalBerlaku: r.tglBerlaku || '-',
    diaturOleh: r.diaturOleh || '-',
    catatan: r.catatan || '-',
  }));
}

export async function handleSaveHPP(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) throw new Error('Akses ditolak: Hanya Owner yang memiliki wewenang untuk mengatur HPP Rahasia.');

  const modelName = String(payload?.namaModel || 'Jersey Fullprint').trim();
  const nilaiHpp = parseFloat(payload?.nilaiHpp) || 0;
  if (nilaiHpp <= 0) throw new Error('Nilai HPP tunggal harus lebih besar dari 0.');
  const todayStr = formatWibDateOnly();

  let targetId = payload?.hppId;
  if (!targetId) {
    const existing = await prisma.financeHPP.findFirst({
      where: { namaModel: { equals: modelName, mode: 'insensitive' } },
    });
    if (existing) targetId = existing.id;
  }

  if (targetId) {
    await prisma.financeHPP.update({
      where: { id: targetId },
      data: {
        namaModel: modelName,
        nilaiHpp,
        tglBerlaku: todayStr,
        diaturOleh: user.namaLengkap,
        catatan: payload?.catatan || 'Diperbarui oleh ' + user.namaLengkap,
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit HPP', 'Finance', targetId, '-', `Rp ${nilaiHpp}`, `Perubahan HPP produk ${modelName}`);
    return { success: true, message: `Nilai HPP "${modelName}" berhasil diperbarui!` };
  }

  const hppId = `HPP-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`;
  await prisma.financeHPP.create({
    data: {
      id: hppId,
      namaModel: modelName,
      nilaiHpp,
      tglBerlaku: todayStr,
      diaturOleh: user.namaLengkap,
      catatan: payload?.catatan || 'Diinput oleh ' + user.namaLengkap + ' atas instruksi Owner',
    },
  });
  await logGasActivity(user.userId, user.username, 'Update HPP', 'Finance', hppId, '-', `Rp ${nilaiHpp}`, `Penetapan HPP produk ${modelName}`);
  return { success: true, message: `Nilai HPP "${modelName}" (Rp ${nilaiHpp.toLocaleString('id-ID')}) berhasil disimpan!` };
}

export async function handleDeleteHPP(hppId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) throw new Error('Akses ditolak: Hanya Owner yang dapat menghapus konfigurasi HPP.');
  const hpp = await prisma.financeHPP.findUnique({ where: { id: hppId } });
  if (!hpp) throw new Error('Data HPP tidak ditemukan.');
  await prisma.financeHPP.delete({ where: { id: hppId } });
  await logGasActivity(user.userId, user.username, 'Hapus HPP', 'Finance', hppId, hpp.namaModel, 'Dihapus', 'Hapus konfigurasi HPP');
  return { success: true, message: `Konfigurasi HPP "${hpp.namaModel}" berhasil dihapus.` };
}

export async function handleRecordBiaya(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'FINANCE') {
    throw new Error('Akses ditolak: Anda tidak memiliki akses input keuangan.');
  }
  const todayStr = formatWibDateOnly();
  const nominal = parseFloat(payload?.nominal) || 0;

  if (payload?.biayaId) {
    await prisma.financeBiaya.update({
      where: { id: payload.biayaId },
      data: {
        tanggal: payload.tanggal || todayStr,
        jenisArus: payload.jenisArus || 'Pengeluaran',
        kategori: payload.kategori || 'Operasional Kantor',
        nominal,
        keterangan: payload.keterangan || '-',
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Biaya', 'Finance', payload.biayaId, '-', `${payload.jenisArus}: Rp ${nominal}`, payload.keterangan || '');
    return { success: true, message: 'Transaksi keuangan berhasil diperbarui!' };
  }

  const compact = formatWibCompactDate();
  const biayaId = `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`;
  const noTrans = `TRX-${compact}-${makeRand3()}`;
  await prisma.financeBiaya.create({
    data: {
      id: biayaId,
      noTransaksi: noTrans,
      tanggal: payload?.tanggal || todayStr,
      jenisArus: payload?.jenisArus || 'Pengeluaran',
      kategori: payload?.kategori || 'Operasional Kantor',
      nominal,
      refId: '-',
      keterangan: payload?.keterangan || '-',
      createdBy: user.namaLengkap,
    },
  });
  await logGasActivity(user.userId, user.username, 'Catat Biaya', 'Finance', biayaId, '-', `${payload?.jenisArus}: Rp ${nominal}`, payload?.keterangan || '');
  return { success: true, message: `Transaksi keuangan ${noTrans} berhasil disimpan!` };
}

export async function handleDeleteBiaya(biayaId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat menghapus transaksi keuangan.');
  const b = await prisma.financeBiaya.findUnique({ where: { id: biayaId } });
  if (!b) throw new Error('Transaksi kas tidak ditemukan.');
  await prisma.financeBiaya.delete({ where: { id: biayaId } });
  await logGasActivity(user.userId, user.username, 'Hapus Biaya', 'Finance', biayaId, b.noTransaksi, 'Dihapus', 'Hapus transaksi kas');
  return { success: true, message: `Transaksi ${b.noTransaksi} berhasil dihapus.` };
}

export async function handleGetMakloonInvoices(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Invoice Makloon hanya untuk Owner & Admin.');
  const [rows, linkMap] = await Promise.all([
    prisma.makloonInvoice.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }),
    getSettingJson<Record<string, { refOrderId?: string }>>('MAKLOON_INVOICE_LINK_JSON', {}),
  ]);
  return rows.map((r) => ({
    makloonId: r.id,
    nomorInvoice: r.noInvoice,
    tanggal: (r.tanggal || '-').slice(0, 10),
    klien: r.klien,
    noWa: r.noWa || '-',
    layanan: r.layanan,
    refOrderId: linkMap[r.id]?.refOrderId || '',
    items: (() => {
      try {
        return JSON.parse(r.itemsJson || '[]');
      } catch {
        return [];
      }
    })(),
    totalMeter: Math.round((r.totalMeter || 0) * 1000) / 1000,
    totalTagihan: Math.round(r.totalTagihan || 0),
    totalBayar: Math.round(r.totalBayar || 0),
    sisaTagihan: Math.round(r.sisaTagihan || 0),
    statusBayar: r.statusBayar,
    metodeBayar: r.metodeBayar || 'Transfer',
    catatan: r.catatan || '-',
    createdBy: r.createdBy || '-',
    namaPo: r.namaPo || '-',
  }));
}

export async function handleSaveMakloonInvoice(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const klien = String(payload?.klien || '').trim();
  if (!klien) throw new Error('Nama klien makloon wajib diisi.');
  const items = Array.isArray(payload?.items) ? payload.items : [];
  if (items.length === 0) throw new Error('Minimal 1 baris item meter / bahan makloon wajib diisi.');

  const refOrderId = String(payload?.refOrderId || '').trim();
  let totalMeter = 0;
  let totalTagihan = 0;
  const svcTypes = new Set<string>();
  const cleanItems = items.map((it: any) => {
    const qtyVal = parseFloat(it.meter) || 0;
    const harga = parseFloat(it.hargaPerMeter) || 0;
    const sub = Math.round(qtyVal * harga);
    const lay =
      it.layanan === 'Bahan Kain'
        ? 'Bahan Kain'
        : it.layanan === 'Print Saja'
          ? 'Print Saja'
          : 'Print + Press';
    svcTypes.add(lay);
    if (lay !== 'Bahan Kain') {
      totalMeter += qtyVal;
    }
    totalTagihan += sub;
    return {
      layanan: lay,
      deskripsi: String(it.deskripsi || (lay === 'Bahan Kain' ? 'Bahan Kain Artees' : 'Cetak Sublim')).trim(),
      meter: Math.round(qtyVal * 1000) / 1000,
      satuan: lay === 'Bahan Kain' ? (String(it.satuan || 'Kg').trim() || 'Kg') : 'm',
      barangId: lay === 'Bahan Kain' && it.barangId ? String(it.barangId).trim() : '',
      hargaPerMeter: Math.round(harga),
      subtotal: sub,
    };
  });

  totalMeter = Math.round(totalMeter * 1000) / 1000;
  totalTagihan = Math.round(totalTagihan);
  if (totalTagihan <= 0) throw new Error('Total tagihan makloon harus lebih besar dari 0.');
  const layananSummary = Array.from(svcTypes).join(' & ') || 'Print + Press';
  const todayStr = formatWibDateOnly();
  const tgl = payload.tanggal || todayStr;

  const saveLink = async (id: string) => {
    const linkMap = await getSettingJson<Record<string, { refOrderId?: string }>>('MAKLOON_INVOICE_LINK_JSON', {});
    if (refOrderId) linkMap[id] = { refOrderId };
    else delete linkMap[id];
    await setSettingJson('MAKLOON_INVOICE_LINK_JSON', linkMap);
  };

  if (payload?.makloonId) {
    const existing = await prisma.makloonInvoice.findUnique({ where: { id: payload.makloonId } });
    if (!existing) throw new Error('Invoice makloon tidak ditemukan.');
    const sisaEdit = Math.max(0, totalTagihan - existing.totalBayar);
    const stEdit = sisaEdit <= 0 ? 'Lunas' : existing.totalBayar > 0 ? 'DP' : 'Belum Lunas';
    await prisma.makloonInvoice.update({
      where: { id: existing.id },
      data: {
        tanggal: tgl,
        klien,
        noWa: payload.noWa || '-',
        layanan: layananSummary,
        itemsJson: JSON.stringify(cleanItems),
        totalMeter,
        totalTagihan,
        sisaTagihan: sisaEdit,
        statusBayar: stEdit,
        metodeBayar: payload.metodeBayar || 'Transfer',
        catatan: payload.catatan || '-',
        namaPo: String(payload.namaPo || '-').trim() || '-',
      },
    });
    await saveLink(existing.id);
    await bumpSyncDomains(['finance', 'order']);
    await logGasActivity(user.userId, user.username, 'Edit Invoice Makloon', 'Invoice', existing.id, '-', `Rp ${totalTagihan}`, `Update makloon ${existing.noInvoice}`);
    return { success: true, message: `Invoice Makloon ${existing.noInvoice} berhasil diperbarui!` };
  }

  const bayarAwal = Math.min(totalTagihan, Math.max(0, parseFloat(payload.totalBayar) || 0));
  const sisa = Math.max(0, totalTagihan - bayarAwal);
  const statusBayar = sisa <= 0 ? 'Lunas' : bayarAwal > 0 ? 'DP' : 'Belum Lunas';
  const compact = formatWibCompactDate();
  const makloonId = `MKL-${compact}-${makeRand3()}`;
  const count = await prisma.makloonInvoice.count();
  const noInvoice = `INV-MKL-${compact.slice(0, 6)}-${String(count + 1).padStart(4, '0')}`;

  await prisma.makloonInvoice.create({
    data: {
      id: makloonId,
      noInvoice,
      tanggal: tgl,
      klien,
      noWa: payload.noWa || '-',
      layanan: layananSummary,
      itemsJson: JSON.stringify(cleanItems),
      totalMeter,
      totalTagihan,
      totalBayar: bayarAwal,
      sisaTagihan: sisa,
      statusBayar,
      metodeBayar: payload.metodeBayar || 'Transfer',
      catatan: payload.catatan || '-',
      createdBy: user.namaLengkap,
      isDeleted: false,
      namaPo: String(payload.namaPo || '-').trim() || '-',
    },
  });
  await saveLink(makloonId);

  if (bayarAwal > 0) {
    await prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: noInvoice,
        tanggal: tgl,
        jenisArus: 'Pemasukan',
        kategori: 'Omzet Makloon Print & Press',
        nominal: bayarAwal,
        refId: makloonId,
        keterangan: `Pembayaran Makloon ${noInvoice} (${klien})`,
        createdBy: user.namaLengkap,
      },
    });
  }

  await bumpSyncDomains(['finance', 'order']);
  await logGasActivity(user.userId, user.username, 'Buat Invoice Makloon', 'Invoice', makloonId, '-', `${noInvoice} (Rp ${totalTagihan})`, klien);
  return { success: true, message: `Invoice Makloon ${noInvoice} berhasil dibuat!`, makloonId };
}

export async function handlePayMakloonInvoice(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const inv = await prisma.makloonInvoice.findUnique({ where: { id: payload.makloonId } });
  if (!inv) throw new Error('Invoice makloon tidak ditemukan.');
  const nomBayar = parseFloat(payload.nominal) || 0;
  if (nomBayar <= 0) throw new Error('Nominal pembayaran harus lebih besar dari 0.');

  const newBayar = Math.min(inv.totalTagihan, inv.totalBayar + nomBayar);
  const newSisa = Math.max(0, inv.totalTagihan - newBayar);
  const newStatus = newSisa <= 0 ? 'Lunas' : 'DP';
  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();

  await prisma.$transaction([
    prisma.makloonInvoice.update({
      where: { id: inv.id },
      data: {
        totalBayar: Math.round(newBayar),
        sisaTagihan: Math.round(newSisa),
        statusBayar: newStatus,
        ...(payload.metodeBayar ? { metodeBayar: payload.metodeBayar } : {}),
      },
    }),
    prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: inv.noInvoice,
        tanggal: payload.tanggal || todayStr,
        jenisArus: 'Pemasukan',
        kategori: 'Omzet Makloon Print & Press',
        nominal: Math.round(nomBayar),
        refId: inv.id,
        keterangan: `Pembayaran Makloon ${inv.noInvoice} (${inv.klien})`,
        createdBy: user.namaLengkap,
      },
    }),
  ]);

  await bumpSyncDomains(['finance', 'order']);
  await logGasActivity(user.userId, user.username, 'Bayar Invoice Makloon', 'Invoice', inv.id, `Rp ${inv.totalBayar}`, `Rp ${newBayar}`, inv.noInvoice);
  return { success: true, message: `Pembayaran Makloon ${inv.noInvoice} Rp ${Math.round(nomBayar).toLocaleString('id-ID')} berhasil dicatat!` };
}

export async function handleDeleteMakloonInvoice(makloonId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const inv = await prisma.makloonInvoice.findUnique({ where: { id: makloonId } });
  if (!inv) throw new Error('Invoice makloon tidak ditemukan.');
  await prisma.makloonInvoice.update({ where: { id: makloonId }, data: { isDeleted: true } });
  await bumpSyncDomains(['finance', 'order']);
  await logGasActivity(user.userId, user.username, 'Hapus Invoice Makloon', 'Invoice', makloonId, inv.noInvoice, 'Dihapus', 'Soft delete makloon');
  return { success: true, message: `Invoice Makloon ${inv.noInvoice} berhasil dihapus.` };
}

export async function handleGetDashboardAnalytics(filterObj: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isOwner = isOwnerRole(user.role);
  const canSeeFinance = isOwnerOrAdminRole(user.role) || user.role === 'FINANCE';
  const period = filterObj?.period || '30days';
  const todayStr = formatWibDateOnly();
  const shiftDays = (d: number) => formatWibDateOnly(new Date(Date.now() + d * 86400000));
  const curMonthStart = todayStr.slice(0, 8) + '01';
  const curY = parseInt(todayStr.slice(0, 4), 10);
  const curM = parseInt(todayStr.slice(5, 7), 10);
  const prevY = curM === 1 ? curY - 1 : curY;
  const prevM = curM === 1 ? 12 : curM - 1;
  const prevMonthPrefix = `${prevY}-${String(prevM).padStart(2, '0')}`;
  const prevMonthLastDay = new Date(curY, curM - 1, 0).getDate();

  let startStr = '';
  let endStr = todayStr;
  if (period === 'today') startStr = todayStr;
  else if (period === '7days') startStr = shiftDays(-6);
  else if (period === '30days') startStr = shiftDays(-29);
  else if (period === 'month') startStr = curMonthStart;
  else if (period === 'lastMonth') {
    startStr = `${prevMonthPrefix}-01`;
    endStr = `${prevMonthPrefix}-${String(prevMonthLastDay).padStart(2, '0')}`;
  } else if (period === 'custom') {
    startStr = filterObj?.startDate || '';
    endStr = filterObj?.endDate || todayStr;
  }

  return withServerMicroCache(
    `dashboard:${period}:${startStr}:${endStr}:${isOwner ? 'owner' : canSeeFinance ? 'fin' : 'ops'}`,
    ['dashboard', 'order', 'stage', 'finance', 'inventory'],
    60000,
    async () => {
  const [orderRows, biayaRows, hppRows, masterModels, invRows, makloonRows, wsKpi, todayChecklistSummary, makloonKainMap, makloonInvLinkMap, readyOrderMap] = await Promise.all([
    prisma.order.findMany({
      where: { isDeleted: false, NOT: { statusOrder: { in: ['Dibatalkan', 'Retur'] } } },
      select: {
        id: true,
        nomorOrder: true,
        tipeOrder: true,
        jenisPesanan: true,
        tanggalOrder: true,
        deadline: true,
        namaPelanggan: true,
        nomorWa: true,
        platform: true,
        nomorMarketplace: true,
        biayaAdminMarketplace: true,
        statusOrder: true,
        totalPcs: true,
        totalTagihan: true,
        totalBayar: true,
        sisaTagihan: true,
        qc: { select: { jmlSiapJahit: true } },
        items: { select: { id: true, jenisProduk: true, namaModel: true, totalPcs: true, subtotal: true } },
      },
    }),
    prisma.financeBiaya.findMany(),
    isOwner ? prisma.financeHPP.findMany() : Promise.resolve([]),
    isOwner ? prisma.masterModel.findMany({ where: { isActive: true } }) : Promise.resolve([]),
    prisma.inventoryItem.findMany(),
    prisma.makloonInvoice.findMany({ where: { isDeleted: false } }),
    getWorksheetKpiSummary().catch(() => null),
    getTodayDailyChecklistSummary().catch(() => null),
    isOwner ? getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_KAIN_JSON', {}) : Promise.resolve({} as Record<string, any>),
    isOwner ? getSettingJson<Record<string, { refOrderId?: string }>>('MAKLOON_INVOICE_LINK_JSON', {}) : Promise.resolve({} as Record<string, { refOrderId?: string }>),
    isOwner ? getSettingJson<Record<string, Array<{ itemId?: string }>>>('READY_ORDER_ITEMS_JSON', {}) : Promise.resolve({} as Record<string, Array<{ itemId?: string }>>),
  ]);
  const isReadyDispatchItem = (ord: any, itm: any): boolean => {
    if (String(itm?.jenisProduk || '').trim().toLowerCase() === 'ready stock') return true;
    if (String(ord?.jenisPesanan || '').trim().toLowerCase() === 'ready stock') return true;
    const readyList = readyOrderMap?.[ord?.id];
    if (Array.isArray(readyList) && itm?.id && readyList.some((rl) => rl?.itemId === itm.id)) return true;
    return false;
  };
  const invById: Record<string, any> = {};
  for (const ir of invRows) invById[ir.id] = ir;

  const hppMap: Record<string, number> = {};
  let defaultHppVal = 60000;
  for (const h of hppRows) {
    if (h.namaModel && h.nilaiHpp > 0) {
      hppMap[h.namaModel.trim().toLowerCase()] = h.nilaiHpp;
      defaultHppVal = h.nilaiHpp;
    }
  }
  const jahitMap: Record<string, number> = {};
  for (const m of masterModels) jahitMap[m.namaModel.trim().toLowerCase()] = m.tarifJahit || 0;

  const pipe = {
    belumSublimPcs: wsKpi?.belumSublimPcs || 0,
    belumQcPcs: wsKpi?.belumQcPcs || 0,
    diKonveksiPcs: 0,
    siapKirimPcs: wsKpi?.siapKirimPcs || 0,
    selesaiPcs: wsKpi?.selesaiPcs || 0,
    aktifOrders: wsKpi?.totalOrders || 0,
    aktifPcs: wsKpi?.totalPcs || 0,
  };

  let totalOrders = 0,
    totalPcs = 0,
    totalOmzet = 0,
    totalPiutang = 0,
    totalTerbayar = 0,
    totalHppBahan = 0,
    totalTarifJahit = 0,
    totalEstimasiHPP = 0,
    onlineOrders = 0,
    onlinePcs = 0,
    onlineOmzet = 0,
    offlineOrders = 0,
    offlinePcs = 0,
    offlineOmzet = 0;

  const dailyMap: Record<string, any> = {};
  const channelMap: Record<string, any> = {};
  const customerMap: Record<string, any> = {};
  const modelMap: Record<string, any> = {};
  const profitByModelMap: Record<string, any> = {};
  const profitByOrderList: any[] = [];
  const receivableMap: Record<string, any> = {};
  const deadlineAlerts: any[] = [];
  const mergeReceivableEntry = (entry: {
    pelanggan: string;
    noWa?: string;
    orderId: string;
    nomorOrder: string;
    tipe: string;
    tanggal: string;
    deadline: string;
    totalTagihan: number;
    totalBayar: number;
    sisa: number;
    isLate: boolean;
  }) => {
    if (!canSeeFinance || entry.sisa <= 0) return;
    const oCust = (entry.pelanggan || 'Umum').trim() || 'Umum';
    const oWa = String(entry.noWa || '').trim();
    const rKey = oCust.toLowerCase();
    if (!receivableMap[rKey]) {
      receivableMap[rKey] = {
        pelanggan: oCust,
        noWa: oWa && oWa !== '-' ? oWa : '',
        orderCount: 0,
        totalTagihan: 0,
        totalBayar: 0,
        sisaPiutang: 0,
        hasLate: false,
        nearestDeadline: '',
        orders: [],
      };
    }
    const rec = receivableMap[rKey];
    if (!rec.noWa && oWa && oWa !== '-') rec.noWa = oWa;
    rec.orderCount++;
    rec.totalTagihan += Math.round(entry.totalTagihan || 0);
    rec.totalBayar += Math.round(entry.totalBayar || 0);
    rec.sisaPiutang += Math.round(entry.sisa || 0);
    if (entry.isLate) rec.hasLate = true;
    const isYmd = /^\d{4}-\d{2}-\d{2}$/.test(entry.deadline);
    if (isYmd && (!rec.nearestDeadline || entry.deadline < rec.nearestDeadline)) {
      rec.nearestDeadline = entry.deadline;
    }
    rec.orders.push({
      orderId: entry.orderId,
      nomorOrder: entry.nomorOrder,
      tipe: entry.tipe,
      tanggal: entry.tanggal,
      deadline: entry.deadline,
      sisa: Math.round(entry.sisa || 0),
      isLate: entry.isLate,
    });
  };

  for (const o of orderRows) {
    const isOpeningRec = isOpeningReceivableOrder(o);
    const oDate = (o.tanggalOrder || '').slice(0, 10);
    const oDeadline = (o.deadline || '').slice(0, 10);
    const oPcs = isOpeningRec ? 0 : (o.totalPcs || 1);
    const oTagihan = o.totalTagihan || 0;
    const oBayar = o.totalBayar || 0;
    const oSisa = o.sisaTagihan || 0;
    const oCust = (o.namaPelanggan || 'Umum').trim();
    const oWa = (o.nomorWa || '').trim();
    const mpShop = resolvePrivateMarketplaceShop(o);
    const oPlat = mpShop
      ? mpShop.shortLabel
      : (o.tipeOrder === 'Offline' ? 'Offline / Tim' : (o.platform || 'Reseller').trim());

    if (canSeeFinance && oSisa > 0 && !mpShop) {
      mergeReceivableEntry({
        pelanggan: oCust,
        noWa: oWa,
        orderId: o.id,
        nomorOrder: o.nomorOrder,
        tipe: isOpeningRec ? 'Piutang Awal' : o.tipeOrder,
        tanggal: oDate,
        deadline: oDeadline,
        totalTagihan: oTagihan,
        totalBayar: oBayar,
        sisa: oSisa,
        isLate: !!(oDeadline && oDeadline < todayStr),
      });
    }

    if (isOpeningRec) {
      // Opening receivables represent pre-app balances: count toward totalPiutang only, not new sales omzet/Pcs/HPP.
      if (canSeeFinance && oSisa > 0) totalPiutang += oSisa;
      continue;
    }

    const isMakloonDoneQc = String(o.tipeOrder || '').toLowerCase() === 'makloon' && (Number(o.qc?.jmlSiapJahit) || 0) >= oPcs;
    if (o.statusOrder !== 'Selesai' && o.statusOrder !== 'Dikirim' && !isMakloonDoneQc && oDeadline && /^\d{4}-\d{2}-\d{2}$/.test(oDeadline) && oDeadline <= todayStr) {
      deadlineAlerts.push({
        orderId: o.id,
        nomorOrder: o.nomorOrder,
        pelanggan: oCust,
        tipe: o.tipeOrder,
        deadline: oDeadline,
        totalPcs: oPcs,
        status: o.statusOrder,
        isLate: oDeadline < todayStr,
      });
    }

    if (period !== 'all') {
      if (!oDate) continue;
      if (startStr && oDate < startStr) continue;
      if (endStr && oDate > endStr) continue;
    }

    totalOrders++;
    totalPcs += oPcs;
    totalOmzet += oTagihan;
    totalTerbayar += oBayar;
    totalPiutang += oSisa;
    if (o.tipeOrder === 'Offline') {
      offlineOrders++;
      offlinePcs += oPcs;
      offlineOmzet += oTagihan;
    } else {
      onlineOrders++;
      onlinePcs += oPcs;
      onlineOmzet += oTagihan;
    }

    const dKey = oDate || todayStr;
    if (!dailyMap[dKey]) dailyMap[dKey] = { date: dKey, omzet: 0, pcs: 0, orders: 0, onlinePcs: 0, offlinePcs: 0 };
    dailyMap[dKey].omzet += oTagihan;
    dailyMap[dKey].pcs += oPcs;
    dailyMap[dKey].orders++;
    if (o.tipeOrder === 'Offline') dailyMap[dKey].offlinePcs += oPcs;
    else dailyMap[dKey].onlinePcs += oPcs;

    if (!channelMap[oPlat]) channelMap[oPlat] = { name: oPlat, orders: 0, pcs: 0, omzet: 0 };
    channelMap[oPlat].orders++;
    channelMap[oPlat].pcs += oPcs;
    channelMap[oPlat].omzet += oTagihan;

    if (!customerMap[oCust]) customerMap[oCust] = { name: oCust, orders: 0, pcs: 0, omzet: 0 };
    customerMap[oCust].orders++;
    customerMap[oCust].pcs += oPcs;
    customerMap[oCust].omzet += oTagihan;

    let ordHppBahan = 0;
    let ordJahit = 0;
    if (o.items.length > 0) {
      for (const it of o.items) {
        const mName = (it.namaModel || 'Jersey Custom').trim();
        const mPcs = it.totalPcs || 1;
        const mSub = it.subtotal || 0;
        if (!modelMap[mName]) modelMap[mName] = { namaModel: mName, pcs: 0, omzet: 0 };
        modelMap[mName].pcs += mPcs;
        modelMap[mName].omzet += mSub;

        if (isOwner) {
          const skipReadyHpp = isReadyDispatchItem(o, it) && mSub <= 0;
          const mKey = mName.toLowerCase();
          const hppUnit = hppMap[mKey] || defaultHppVal;
          const jahitUnit = jahitMap[mKey] || 0;
          const lineHpp = skipReadyHpp ? 0 : mPcs * hppUnit;
          const lineJahit = skipReadyHpp ? 0 : mPcs * jahitUnit;
          ordHppBahan += lineHpp;
          ordJahit += lineJahit;
          if (!profitByModelMap[mName]) {
            profitByModelMap[mName] = {
              namaModel: mName,
              pcs: 0,
              omzet: 0,
              hppUnit,
              jahitUnit,
              hppBahan: 0,
              tarifJahit: 0,
              isDefaultHpp: !hppMap[mKey],
            };
          }
          profitByModelMap[mName].pcs += mPcs;
          profitByModelMap[mName].omzet += mSub;
          profitByModelMap[mName].hppBahan += lineHpp;
          profitByModelMap[mName].tarifJahit += lineJahit;
        }
      }
    } else if (isOwner && String(o.jenisPesanan || '').trim().toLowerCase() !== 'ready stock') {
      ordHppBahan += oPcs * defaultHppVal;
    }

    if (isOwner) {
      const ordModal = ordHppBahan + ordJahit;
      totalHppBahan += ordHppBahan;
      totalTarifJahit += ordJahit;
      totalEstimasiHPP += ordModal;
      profitByOrderList.push({
        orderId: o.id,
        nomorOrder: o.nomorOrder,
        pelanggan: oCust,
        pcs: oPcs,
        omzet: Math.round(oTagihan),
        hppBahan: Math.round(ordHppBahan),
        tarifJahit: Math.round(ordJahit),
        totalModal: Math.round(ordModal),
        laba: Math.round(oTagihan - ordModal),
        marginPct: oTagihan > 0 ? Math.round(((oTagihan - ordModal) / oTagihan) * 100) : 0,
      });
    }
  }

  if (canSeeFinance) {
    for (const mr of makloonRows) {
      const mSisa = Math.round(Number(mr.sisaTagihan) || 0);
      if (mSisa <= 0) continue;
      mergeReceivableEntry({
        pelanggan: (mr.klien || 'Umum').trim(),
        noWa: mr.noWa || '',
        orderId: mr.id,
        nomorOrder: mr.noInvoice,
        tipe: 'Invoice Makloon',
        tanggal: (mr.tanggal || '').slice(0, 10),
        deadline: mr.namaPo && mr.namaPo !== '-' ? `PO: ${mr.namaPo}` : '-',
        totalTagihan: Number(mr.totalTagihan) || 0,
        totalBayar: Number(mr.totalBayar) || 0,
        sisa: mSisa,
        isLate: false,
      });
    }
  }

  let kasMasuk = totalTerbayar;
  let kasKeluar = 0;
  for (const br of biayaRows) {
    const bDate = (br.tanggal || '').slice(0, 10);
    if (period !== 'all' && bDate) {
      if (startStr && bDate < startStr) continue;
      if (endStr && bDate > endStr) continue;
    }
    if (br.jenisArus === 'Pemasukan') {
      const bKat = String(br.kategori || '');
      if (bKat === 'Pencairan Marketplace' || bKat === 'Pemasukan Order Pelanggan') continue;
      kasMasuk += br.nominal;
    } else kasKeluar += br.nominal;
  }

  const calcMakloonInvKainMargin = (mr: any) => {
    if (!isOwner) return { jual: 0, modal: 0, laba: 0, qtyKg: 0, label: '-' };
    let parsedItems: any[] = [];
    try {
      parsedItems = JSON.parse(mr.itemsJson || '[]');
    } catch { }
    let jual = 0;
    let modal = 0;
    let qtyKg = 0;
    const labels: string[] = [];
    const linkedOrdId = makloonInvLinkMap?.[mr.id]?.refOrderId || '';
    const linkedUsage = linkedOrdId ? makloonKainMap?.[linkedOrdId] : null;
    for (const it of parsedItems) {
      if (it?.layanan !== 'Bahan Kain') continue;
      const kg = Number(it.meter) || 0;
      const sub = Number(it.subtotal) || Math.round(kg * (Number(it.hargaPerMeter) || 0));
      jual += sub;
      qtyKg += kg;
      if (it.deskripsi) labels.push(String(it.deskripsi));
      if (it.barangId && invById[it.barangId]) {
        modal += Math.round(kg * (Number(invById[it.barangId].hargaBeli) || 0));
      } else if (linkedUsage) {
        const uBuy = Number(invById[linkedUsage.barangId]?.hargaBeli ?? linkedUsage.hargaBeliUnit) || 0;
        modal += Math.round(kg * uBuy);
      }
    }
    if (modal === 0 && linkedUsage && jual > 0) {
      const uBuy = Number(invById[linkedUsage.barangId]?.hargaBeli ?? linkedUsage.hargaBeliUnit) || 0;
      modal = Math.round((Number(linkedUsage.jumlahKg) || qtyKg || 0) * uBuy);
      if (labels.length === 0 && linkedUsage.namaBarang) labels.push(linkedUsage.namaBarang);
    }
    const laba = Math.round(jual - modal);
    return {
      jual: Math.round(jual),
      modal: Math.round(modal),
      laba,
      qtyKg: Math.round(qtyKg * 100) / 100,
      label: labels.join(', ') || (linkedUsage?.namaBarang || 'Bahan Kain'),
    };
  };

  const jerseyOmzet = totalOmzet;
  let makloonOmzet = 0;
  let makloonMeter = 0;
  let makloonKainJual = 0;
  let makloonKainModal = 0;
  let makloonKainLaba = 0;
  const makloonProfitRows: any[] = [];
  for (const mr of makloonRows) {
    const mDate = (mr.tanggal || '').slice(0, 10);
    if (period !== 'all') {
      if (!mDate) continue;
      if (startStr && mDate < startStr) continue;
      if (endStr && mDate > endStr) continue;
    }
    makloonOmzet += mr.totalTagihan || 0;
    makloonMeter += mr.totalMeter || 0;
    totalOmzet += mr.totalTagihan || 0;
    if (isOwner) {
      const km = calcMakloonInvKainMargin(mr);
      if (km.jual > 0 || km.modal > 0) {
        makloonKainJual += km.jual;
        makloonKainModal += km.modal;
        makloonKainLaba += km.laba;
        makloonProfitRows.push({
          makloonId: mr.id,
          nomorInvoice: mr.noInvoice,
          klien: mr.klien,
          namaPo: mr.namaPo || '-',
          kainLabel: km.label,
          qtyKg: km.qtyKg,
          hargaJualTotal: km.jual,
          hargaBeliModal: km.modal,
          laba: km.laba,
        });
      }
    }
    const mdKey = mDate || todayStr;
    if (!dailyMap[mdKey]) dailyMap[mdKey] = { date: mdKey, omzet: 0, pcs: 0, orders: 0, onlinePcs: 0, offlinePcs: 0 };
    dailyMap[mdKey].omzet += mr.totalTagihan || 0;
  }

  let dailyTrend = Object.keys(dailyMap)
    .sort()
    .map((k) => dailyMap[k]);
  if (dailyTrend.length > 14) dailyTrend = dailyTrend.slice(dailyTrend.length - 14);

  const estimasiLaba = isOwner ? (jerseyOmzet - totalEstimasiHPP) + makloonKainLaba : null;
  const marginBase = jerseyOmzet + makloonKainJual;
  const marginPct = isOwner && marginBase > 0 && estimasiLaba !== null ? Math.round((estimasiLaba / marginBase) * 100) : null;

  let monthlyCompare: any = null;
  if (canSeeFinance) {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const curMonthPrefix = todayStr.slice(0, 7);
    const momThis = { orders: 0, pcs: 0, omzet: 0, jerseyOmzet: 0, modal: 0, makloonKainLaba: 0, kasMasuk: 0, kasKeluar: 0 };
    const momLast = { orders: 0, pcs: 0, omzet: 0, jerseyOmzet: 0, modal: 0, makloonKainLaba: 0, kasMasuk: 0, kasKeluar: 0 };
    const weeklyBuckets = [
      { label: 'Minggu 1 (1-7)', thisOmzet: 0, lastOmzet: 0, thisPcs: 0, lastPcs: 0 },
      { label: 'Minggu 2 (8-14)', thisOmzet: 0, lastOmzet: 0, thisPcs: 0, lastPcs: 0 },
      { label: 'Minggu 3 (15-21)', thisOmzet: 0, lastOmzet: 0, thisPcs: 0, lastPcs: 0 },
      { label: 'Minggu 4 (22-31)', thisOmzet: 0, lastOmzet: 0, thisPcs: 0, lastPcs: 0 },
    ];
    const bucketIdx = (ymd: string) => {
      const dn = parseInt(ymd.slice(8, 10), 10) || 1;
      return dn <= 7 ? 0 : dn <= 14 ? 1 : dn <= 21 ? 2 : 3;
    };

    for (const o of orderRows) {
      if (isOpeningReceivableOrder(o)) continue;
      const moDate = (o.tanggalOrder || '').slice(0, 10);
      const moPref = moDate.slice(0, 7);
      if (moPref !== curMonthPrefix && moPref !== prevMonthPrefix) continue;
      const t = moPref === curMonthPrefix ? momThis : momLast;
      const bIdx = bucketIdx(moDate);
      t.orders++;
      t.pcs += o.totalPcs;
      t.omzet += o.totalTagihan;
      t.jerseyOmzet += o.totalTagihan;
      t.kasMasuk += o.totalBayar;
      if (moPref === curMonthPrefix) {
        weeklyBuckets[bIdx].thisOmzet += o.totalTagihan;
        weeklyBuckets[bIdx].thisPcs += o.totalPcs;
      } else {
        weeklyBuckets[bIdx].lastOmzet += o.totalTagihan;
        weeklyBuckets[bIdx].lastPcs += o.totalPcs;
      }
      if (isOwner) {
        if (o.items.length > 0) {
          for (const mi of o.items) {
            if (isReadyDispatchItem(o, mi) && (mi.subtotal || 0) <= 0) continue;
            const mn = mi.namaModel.trim().toLowerCase();
            t.modal += (mi.totalPcs || 1) * ((hppMap[mn] || defaultHppVal) + (jahitMap[mn] || 0));
          }
        } else if (String(o.jenisPesanan || '').trim().toLowerCase() !== 'ready stock') {
          t.modal += o.totalPcs * defaultHppVal;
        }
      }
    }
    for (const mr of makloonRows) {
      const md2 = (mr.tanggal || '').slice(0, 10);
      const mp2 = md2.slice(0, 7);
      if (mp2 !== curMonthPrefix && mp2 !== prevMonthPrefix) continue;
      const wb = bucketIdx(md2);
      const kmMom = isOwner ? calcMakloonInvKainMargin(mr).laba : 0;
      if (mp2 === curMonthPrefix) {
        momThis.omzet += mr.totalTagihan;
        momThis.makloonKainLaba += kmMom;
        weeklyBuckets[wb].thisOmzet += mr.totalTagihan;
      } else {
        momLast.omzet += mr.totalTagihan;
        momLast.makloonKainLaba += kmMom;
        weeklyBuckets[wb].lastOmzet += mr.totalTagihan;
      }
    }
    for (const mbr of biayaRows) {
      const mbDate = (mbr.tanggal || '').slice(0, 10);
      const mbPref = mbDate.slice(0, 7);
      if (mbPref !== curMonthPrefix && mbPref !== prevMonthPrefix) continue;
      const tgtM = mbPref === curMonthPrefix ? momThis : momLast;
      if (mbr.jenisArus === 'Pemasukan') tgtM.kasMasuk += mbr.nominal;
      else tgtM.kasKeluar += mbr.nominal;
    }
    const pctDiff = (curV: number, prevV: number) => (prevV <= 0 ? (curV > 0 ? 100 : 0) : Math.round(((curV - prevV) / prevV) * 100));
    const thisLaba = isOwner ? Math.round((momThis.jerseyOmzet - momThis.modal) + momThis.makloonKainLaba) : null;
    const lastLaba = isOwner ? Math.round((momLast.jerseyOmzet - momLast.modal) + momLast.makloonKainLaba) : null;
    monthlyCompare = {
      thisMonthLabel: `${monthNames[curM - 1]} ${curY}`,
      lastMonthLabel: `${monthNames[prevM - 1]} ${prevY}`,
      thisMonth: { orders: momThis.orders, pcs: momThis.pcs, omzet: Math.round(momThis.omzet), kasMasuk: Math.round(momThis.kasMasuk), kasKeluar: Math.round(momThis.kasKeluar), laba: thisLaba },
      lastMonth: { orders: momLast.orders, pcs: momLast.pcs, omzet: Math.round(momLast.omzet), kasMasuk: Math.round(momLast.kasMasuk), kasKeluar: Math.round(momLast.kasKeluar), laba: lastLaba },
      diffOmzetPct: pctDiff(momThis.omzet, momLast.omzet),
      diffPcsPct: pctDiff(momThis.pcs, momLast.pcs),
      diffOrdersPct: pctDiff(momThis.orders, momLast.orders),
      diffKasMasukPct: pctDiff(momThis.kasMasuk, momLast.kasMasuk),
      diffLabaPct: isOwner && thisLaba !== null && lastLaba !== null ? pctDiff(thisLaba, lastLaba) : null,
      weeklyBuckets,
    };
  }

  let profitBreakdown: any = null;
  if (isOwner) {
    profitBreakdown = {
      byModel: Object.values(profitByModelMap)
        .map((pm: any) => {
          const totMod = pm.hppBahan + pm.tarifJahit;
          const lb = pm.omzet - totMod;
          return {
            namaModel: pm.namaModel,
            pcs: pm.pcs,
            omzet: Math.round(pm.omzet),
            hppUnit: pm.hppUnit,
            jahitUnit: pm.jahitUnit,
            hppBahan: Math.round(pm.hppBahan),
            tarifJahit: Math.round(pm.tarifJahit),
            totalModal: Math.round(totMod),
            laba: Math.round(lb),
            marginPct: pm.omzet > 0 ? Math.round((lb / pm.omzet) * 100) : 0,
            isDefaultHpp: pm.isDefaultHpp,
          };
        })
        .sort((a: any, b: any) => b.laba - a.laba),
      byOrder: profitByOrderList,
      makloonKain: makloonProfitRows,
    };
  }

  const marketplaceBreakdown = buildMarketplaceShopBreakdown(orderRows);
  const resellerOfflinePiutang = Object.values(receivableMap).reduce((s: number, r: any) => s + (Number(r.sisaPiutang) || 0), 0);

  return {
    isOwner,
    canSeeFinance,
    period,
    startDate: startStr,
    endDate: endStr,
    kpi: {
      totalOrders,
      totalPcs,
      totalOmzet: canSeeFinance ? totalOmzet : null,
      totalPiutang: canSeeFinance ? resellerOfflinePiutang : null,
      marketplaceEscrowNew: canSeeFinance ? marketplaceBreakdown.totals.escrowPendingAmount : null,
      marketplaceEscrowCount: marketplaceBreakdown.totals.escrowPendingCount,
      marketplaceLegacyAmount: canSeeFinance ? marketplaceBreakdown.totals.legacyUnreconciledAmount : null,
      marketplaceLegacyCount: marketplaceBreakdown.totals.legacyUnreconciledCount,
      marketplaceFeeTotal: canSeeFinance ? marketplaceBreakdown.totals.feeTotal : null,
      marketplaceSettledNet: canSeeFinance ? marketplaceBreakdown.totals.settledNet : null,
      onlineOrders,
      onlinePcs,
      onlineOmzet: canSeeFinance ? onlineOmzet : null,
      offlineOrders,
      offlinePcs,
      offlineOmzet: canSeeFinance ? offlineOmzet : null,
      makloonOmzet: canSeeFinance ? Math.round(makloonOmzet) : null,
      makloonMeter: Math.round(makloonMeter * 10) / 10,
      makloonKainJual: isOwner ? Math.round(makloonKainJual) : null,
      makloonKainModal: isOwner ? Math.round(makloonKainModal) : null,
      makloonKainLaba: isOwner ? Math.round(makloonKainLaba) : null,
      estimasiHppBahan: isOwner ? Math.round(totalHppBahan) : null,
      estimasiTarifJahit: isOwner ? Math.round(totalTarifJahit) : null,
      estimasiHpp: isOwner ? Math.round(totalEstimasiHPP) : null,
      estimasiLaba: estimasiLaba !== null ? Math.round(estimasiLaba) : null,
      marginPct,
      kasMasuk: canSeeFinance ? kasMasuk : null,
      kasKeluar: canSeeFinance ? kasKeluar : null,
    },
    profitBreakdown,
    monthlyCompare,
    pipeline: pipe,
    dailyTrend,
    channels: Object.values(channelMap).sort((a: any, b: any) => b.pcs - a.pcs),
    topCustomers: Object.values(customerMap).sort((a: any, b: any) => b.pcs - a.pcs).slice(0, 5),
    topModels: Object.values(modelMap).sort((a: any, b: any) => b.pcs - a.pcs).slice(0, 5),
    customerReceivables: canSeeFinance
      ? Object.values(receivableMap).sort((a: any, b: any) => b.sisaPiutang - a.sisaPiutang)
      : [],
    marketplaceBreakdown: canSeeFinance ? marketplaceBreakdown : null,
    deadlineAlerts: deadlineAlerts.sort((a, b) => a.deadline.localeCompare(b.deadline)),
    lowStockItems: invRows
      .filter((r) => r.status !== 'Dihapus' && r.stok <= 5)
      .sort((a, b) => a.stok - b.stok)
      .slice(0, 5)
      .map((r) => ({ nama: r.nama, stok: r.stok, satuan: r.satuan || 'Kg' })),
    todayChecklistSummary,
  };
    }
  );
}

/**
 * Creates or updates a pre-app Opening Receivable ("Piutang Awal") without Pcs or production items.
 */
export async function handleSaveOpeningReceivable(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'FINANCE') {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Finance yang berhak mencatat piutang awal.');
  }

  const namaPelanggan = String(payload?.namaPelanggan || '').trim();
  if (!namaPelanggan) throw new Error('Nama konsumen wajib diisi.');
  const nominalPiutang = parseFloat(payload?.nominalPiutang);
  if (!Number.isFinite(nominalPiutang) || nominalPiutang <= 0) {
    throw new Error('Nominal piutang harus lebih dari Rp 0.');
  }

  const tipeRaw = String(payload?.tipeOrder || 'Offline').trim();
  const tipeOrder = tipeRaw === 'Online' || tipeRaw === 'Makloon' ? tipeRaw : 'Offline';
  const nomorWa = String(payload?.nomorWa || '').trim() || '-';
  const todayStr = formatWibDateOnly();
  const tanggalOrder = String(payload?.tanggalOrder || '').trim().slice(0, 10) || todayStr;
  const deadline = String(payload?.deadline || '').trim().slice(0, 10) || '-';
  const catatan = String(payload?.catatan || '').trim() || 'Piutang awal sebelum penggunaan web app';
  const now = formatWibDateTime();
  const compactDate = formatWibCompactDate();

  const editOrderId = String(payload?.orderId || '').trim();
  let orderId = editOrderId;
  let nomorOrder = '';

  if (editOrderId) {
    const existing = await prisma.order.findFirst({
      where: { OR: [{ id: editOrderId }, { nomorOrder: editOrderId }] },
    });
    if (!existing || existing.isDeleted) throw new Error('Data piutang awal tidak ditemukan.');
    if (!isOpeningReceivableOrder(existing)) {
      throw new Error('Order produksi reguler tidak dapat diedit melalui form Piutang Awal.');
    }
    const alreadyPaid = Number(existing.totalBayar) || 0;
    if (nominalPiutang < alreadyPaid) {
      throw new Error(`Nominal piutang (Rp ${nominalPiutang.toLocaleString('id-ID')}) tidak boleh lebih kecil dari pembayaran yang sudah tercatat (Rp ${alreadyPaid.toLocaleString('id-ID')}).`);
    }
    const sisaTagihan = nominalPiutang - alreadyPaid;
    const statusBayar = sisaTagihan <= 0 ? 'Lunas' : alreadyPaid > 0 ? 'DP / Sebagian' : 'Belum Bayar';
    orderId = existing.id;
    nomorOrder = existing.nomorOrder;

    await prisma.order.update({
      where: { id: existing.id },
      data: {
        tipeOrder,
        tanggalOrder,
        namaPelanggan,
        nomorWa,
        hargaKotor: nominalPiutang,
        totalTagihan: nominalPiutang,
        sisaTagihan,
        statusBayar,
        deadline,
        catatan,
      },
    });
    await logGasActivity(
      user.userId,
      user.username,
      'Edit Piutang Awal',
      'Finance',
      existing.id,
      String(existing.totalTagihan || 0),
      String(nominalPiutang),
      `${namaPelanggan} (${nomorOrder})`
    );
  } else {
    orderId = `ORD-ID-${compactDate}-${Date.now().toString().slice(-6)}-${makeRand3()}`;
    nomorOrder = `PTG-${compactDate}-${makeRand3()}`;
    await prisma.order.create({
      data: {
        id: orderId,
        nomorOrder,
        tipeOrder,
        tanggalOrder,
        namaPelanggan,
        nomorWa,
        platform: 'Piutang Awal',
        akunToko: '-',
        nomorMarketplace: '-',
        sumberPesanan: 'Saldo Piutang Lama',
        jenisPesanan: 'Piutang Awal',
        totalPcs: 0,
        hargaKotor: nominalPiutang,
        diskon: 0,
        biayaTambahan: 0,
        biayaAdminMarketplace: 0,
        totalTagihan: nominalPiutang,
        totalBayar: 0,
        sisaTagihan: nominalPiutang,
        statusBayar: 'Belum Bayar',
        statusOrder: 'Selesai',
        deadline,
        catatan,
        createdAt: now,
        createdBy: user.namaLengkap,
        isDeleted: false,
      },
    });
    await logGasActivity(
      user.userId,
      user.username,
      'Input Piutang Awal',
      'Finance',
      orderId,
      '-',
      `Rp ${nominalPiutang.toLocaleString('id-ID')}`,
      `${namaPelanggan} (${nomorOrder})`
    );
  }

  // Sinkronisasi ringan ke CRM Pelanggan agar konsumen juga muncul di tab Data Pelanggan
  try {
    const existingCust = await prisma.customer.findFirst({
      where: { namaPelanggan: { equals: namaPelanggan, mode: 'insensitive' } },
    });
    if (existingCust) {
      if (nomorWa && nomorWa !== '-' && (!existingCust.nomorWa || existingCust.nomorWa === '-')) {
        await prisma.customer.update({ where: { id: existingCust.id }, data: { nomorWa } });
      }
    } else {
      await prisma.customer.create({
        data: {
          id: `CUST-${compactDate}-${Math.floor(Math.random() * 10000)}`,
          namaPelanggan,
          nomorWa,
          platformUtama: tipeOrder,
          akunToko: '-',
          alamat: '-',
          catatan: 'Auto dari Piutang Awal ' + nomorOrder,
          totalOrder: 0,
          createdAt: now,
          createdBy: user.namaLengkap,
        },
      });
    }
  } catch { }

  return {
    success: true,
    orderId,
    nomorOrder,
    message: editOrderId
      ? `Piutang awal ${nomorOrder} (${namaPelanggan}) berhasil diperbarui.`
      : `Piutang awal ${nomorOrder} (${namaPelanggan}) sebesar Rp ${nominalPiutang.toLocaleString('id-ID')} berhasil dicatat.`,
  };
}

/**
 * Soft-deletes an Opening Receivable if no payments have been recorded against it yet.
 */
export async function handleDeleteOpeningReceivable(orderId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'FINANCE') {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Finance yang berhak menghapus piutang awal.');
  }
  const existing = await prisma.order.findFirst({
    where: { OR: [{ id: orderId }, { nomorOrder: orderId }] },
    include: { payments: { select: { id: true } } },
  });
  if (!existing || existing.isDeleted) throw new Error('Data piutang awal tidak ditemukan.');
  if (!isOpeningReceivableOrder(existing)) {
    throw new Error('Data ini bukan Piutang Awal dan tidak dapat dihapus dari modul Piutang.');
  }
  if ((existing.payments && existing.payments.length > 0) || (Number(existing.totalBayar) || 0) > 0) {
    throw new Error('Piutang awal ini sudah memiliki riwayat pembayaran. Hapus riwayat pembayaran di tombol Bayar / Cicil terlebih dahulu.');
  }
  await prisma.order.update({ where: { id: existing.id }, data: { isDeleted: true } });
  await logGasActivity(
    user.userId,
    user.username,
    'Hapus Piutang Awal',
    'Finance',
    existing.id,
    `Rp ${(existing.sisaTagihan || 0).toLocaleString('id-ID')}`,
    'Dihapus',
    `${existing.namaPelanggan} (${existing.nomorOrder})`
  );
  return { success: true, message: `Piutang awal ${existing.nomorOrder} berhasil dihapus.` };
}
