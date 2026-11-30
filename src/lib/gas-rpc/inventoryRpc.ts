import { prisma } from '@/lib/prisma';
import {
  GasUser,
  requireGasUser,
  isOwnerRole,
  formatWibDateOnly,
  formatWibCompactDate,
  makeRand3,
  logGasActivity,
} from './context';

export async function handleGetInventory(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const kategFilter = filters?.kategori ? String(filters.kategori).toLowerCase().trim() : '';
  const search = filters?.search ? String(filters.search).toLowerCase().trim() : '';

  const rows = await prisma.inventoryItem.findMany({ where: { NOT: { status: 'Dihapus' } }, orderBy: { id: 'asc' } });
  const list: any[] = [];
  for (const r of rows) {
    const nama = (r.nama || '').toLowerCase();
    const kode = (r.kode || '').toLowerCase();
    const kateg = (r.kategori || '').toLowerCase();
    if (kategFilter && kateg !== kategFilter) continue;
    if (search && !nama.includes(search) && !kode.includes(search)) continue;
    list.push({
      barangId: r.id,
      kodeBarang: r.kode,
      namaBarang: r.nama,
      kategori: r.kategori,
      satuan: r.satuan,
      stok: r.stok,
      hargaBeli: r.hargaBeli,
      nilaiPersediaan: r.stok * r.hargaBeli,
      status: r.status,
    });
  }
  return list;
}

export async function handleGetCuttingDashboard(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const periode = filters?.periode ? String(filters.periode) : '30d';
  const lowThreshold = 20;
  const todayStr = formatWibDateOnly();
  const shiftDays = (d: number) => formatWibDateOnly(new Date(Date.now() + d * 86400000));
  let minDateStr = '';
  if (periode === 'today') minDateStr = todayStr;
  else if (periode === '7d') minDateStr = shiftDays(-6);
  else if (periode === '30d') minDateStr = shiftDays(-29);

  const [invRows, mutRows, ordRows] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { NOT: { status: 'Dihapus' } }, orderBy: { id: 'asc' } }),
    prisma.inventoryMutasi.findMany({ orderBy: { id: 'desc' } }),
    prisma.order.findMany({
      where: { isDeleted: false, NOT: { statusOrder: { in: ['Dibatalkan', 'Selesai', 'Dikirim'] } } },
      orderBy: { tanggalOrder: 'desc' },
      take: 40,
    }),
  ]);

  const kainList: any[] = [];
  const kainMap: Record<string, any> = {};
  let totalStokKg = 0;
  let lowStockCount = 0;

  for (const r of invRows) {
    if (r.kategori.toLowerCase().trim() !== 'kain') continue;
    totalStokKg += r.stok;
    if (r.stok <= lowThreshold) lowStockCount++;
    const item = {
      barangId: r.id,
      kodeBarang: r.kode,
      namaBarang: r.nama,
      satuan: r.satuan || 'Kg',
      stok: Math.round(r.stok * 100) / 100,
      terpakaiKg: 0,
      status: r.status,
    };
    kainList.push(item);
    kainMap[r.id] = item;
  }

  const history: any[] = [];
  const dailyMap: Record<string, number> = {};
  let totalKeluarKg = 0;
  let totalTransaksi = 0;

  for (const mr of mutRows) {
    const jenisLow = (mr.jenis || '').toLowerCase();
    if (!jenisLow.includes('cutting') && !kainMap[mr.barangId]) continue;
    if (!jenisLow.includes('keluar')) continue;
    const tglStr = (mr.tanggal || '').slice(0, 10);
    if (minDateStr && tglStr && tglStr < minDateStr) continue;

    const jmlKg = mr.jumlah || 0;
    totalKeluarKg += jmlKg;
    totalTransaksi++;
    if (kainMap[mr.barangId]) {
      kainMap[mr.barangId].terpakaiKg = Math.round((kainMap[mr.barangId].terpakaiKg + jmlKg) * 100) / 100;
    }
    if (tglStr) dailyMap[tglStr] = Math.round(((dailyMap[tglStr] || 0) + jmlKg) * 100) / 100;
    if (history.length < 60) {
      const info = kainMap[mr.barangId] || {};
      history.push({
        mutasiId: mr.id,
        tanggal: tglStr || '-',
        barangId: mr.barangId,
        kodeBarang: info.kodeBarang || mr.barangId,
        namaBarang: info.namaBarang || mr.barangId,
        jumlahKg: Math.round(jmlKg * 100) / 100,
        refTransaksi: mr.refTransaksi || 'Cutting Produksi',
        operator: mr.operator || '-',
        catatan: mr.catatan || '-',
      });
    }
  }

  const dailyTrend = Object.keys(dailyMap)
    .sort()
    .map((dStr) => {
      const p = dStr.split('-');
      return { date: dStr, label: p.length === 3 ? `${p[2]}/${p[1]}` : dStr, kg: dailyMap[dStr] };
    });

  let topKain: any = null;
  for (const k of kainList) {
    if (k.terpakaiKg > 0 && (!topKain || k.terpakaiKg > topKain.terpakaiKg)) {
      topKain = { namaBarang: k.namaBarang, kodeBarang: k.kodeBarang, terpakaiKg: k.terpakaiKg };
    }
  }

  return {
    kpi: {
      totalStokKg: Math.round(totalStokKg * 100) / 100,
      totalVarianKain: kainList.length,
      totalKeluarKg: Math.round(totalKeluarKg * 100) / 100,
      totalTransaksi,
      lowStockCount,
      lowThreshold,
      topKain,
    },
    kainList,
    dailyTrend,
    history,
    activeOrders: ordRows.map((o) => ({ orderId: o.id, nomorOrder: o.nomorOrder, pelanggan: o.namaPelanggan, totalPcs: o.totalPcs })),
  };
}

export async function handleGetInventoryDashboard(_filters: any, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const rawItems = await handleGetInventory({}, token, cookieUser);
  const itemMap: Record<string, any> = {};
  const catMap: Record<string, { kategori: string; count: number; nilai: number }> = {};
  let totalNilai = 0;
  let lowStockCount = 0;
  let kainNilai = 0;
  let kainKg = 0;

  const items = rawItems.map((it) => {
    const sat = String(it.satuan || '').toLowerCase();
    const minThresh = sat === 'kg' ? 20 : sat === 'roll' ? 5 : sat === 'liter' ? 4 : 10;
    const stStatus = it.stok <= minThresh * 0.5 ? 'Kritis' : it.stok <= minThresh ? 'Menipis' : 'Aman';
    if (stStatus !== 'Aman') lowStockCount++;
    totalNilai += it.nilaiPersediaan || 0;
    const kat = it.kategori || 'Lainnya';
    if (kat.toLowerCase().trim() === 'kain') {
      kainNilai += it.nilaiPersediaan || 0;
      kainKg += it.stok || 0;
    }
    if (!catMap[kat]) catMap[kat] = { kategori: kat, count: 0, nilai: 0 };
    catMap[kat].count++;
    catMap[kat].nilai += it.nilaiPersediaan || 0;

    const enriched = {
      ...it,
      stok: Math.round((it.stok || 0) * 100) / 100,
      nilaiPersediaan: Math.round(it.nilaiPersediaan || 0),
      minThreshold: minThresh,
      stockStatus: stStatus,
    };
    itemMap[it.barangId] = enriched;
    return enriched;
  });

  const minDateStr = formatWibDateOnly(new Date(Date.now() - 29 * 86400000));
  const mutRows = await prisma.inventoryMutasi.findMany({ orderBy: { id: 'desc' } });
  let mutasiMasukCount = 0;
  let mutasiKeluarCount = 0;
  const mutasiHistory: any[] = [];

  for (const mr of mutRows) {
    const tglStr = (mr.tanggal || '').slice(0, 10);
    const isMasuk = (mr.jenis || '').toLowerCase().includes('masuk');
    if (tglStr && tglStr >= minDateStr) {
      if (isMasuk) mutasiMasukCount++;
      else mutasiKeluarCount++;
    }
    if (mutasiHistory.length < 60) {
      const bInfo = itemMap[mr.barangId] || {};
      mutasiHistory.push({
        mutasiId: mr.id,
        tanggal: tglStr || '-',
        barangId: mr.barangId,
        kodeBarang: bInfo.kodeBarang || mr.barangId,
        namaBarang: bInfo.namaBarang || mr.barangId,
        jenis: mr.jenis,
        isMasuk,
        jumlah: mr.jumlah || 0,
        satuan: mr.satuan || bInfo.satuan || '',
        refTransaksi: mr.refTransaksi || '-',
        operator: mr.operator || '-',
        catatan: mr.catatan || '-',
      });
    }
  }

  return {
    kpi: {
      totalNilaiPersediaan: Math.round(totalNilai),
      totalSku: items.length,
      lowStockCount,
      kainNilai: Math.round(kainNilai),
      kainKg: Math.round(kainKg * 100) / 100,
      mutasiMasukCount,
      mutasiKeluarCount,
    },
    categoryBreakdown: Object.values(catMap)
      .map((c) => ({ ...c, nilai: Math.round(c.nilai), pct: totalNilai > 0 ? Math.round((c.nilai / totalNilai) * 1000) / 10 : 0 }))
      .sort((a, b) => b.nilai - a.nilai),
    items,
    mutasiHistory,
  };
}

export async function handleAdjustInventoryStock(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const item = await prisma.inventoryItem.findUnique({ where: { id: payload.barangId } });
  if (!item) throw new Error('Barang tidak ditemukan di inventaris.');
  const jml = parseFloat(payload.jumlah) || 0;
  if (jml <= 0) throw new Error('Jumlah penyesuaian harus lebih besar dari 0.');
  const tipe = String(payload.tipe || 'Keluar');
  let newStok = tipe === 'Masuk' ? item.stok + jml : item.stok - jml;
  if (newStok < 0) throw new Error(`Stok fisik tidak mencukupi! Sisa stok saat ini: ${item.stok} ${item.satuan}`);
  newStok = Math.round(newStok * 100) / 100;

  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();
  const jenisLabel = tipe === 'Masuk' ? 'Masuk (Opname/Restock)' : 'Keluar (Pemakaian/Opname)';

  await prisma.$transaction([
    prisma.inventoryItem.update({ where: { id: item.id }, data: { stok: newStok, nilaiPersediaan: newStok * item.hargaBeli } }),
    prisma.inventoryMutasi.create({
      data: {
        id: `MUT-${compact}-${Math.floor(Math.random() * 10000)}`,
        tanggal: todayStr,
        barangId: item.id,
        jenis: jenisLabel,
        jumlah: jml,
        satuan: item.satuan,
        refTransaksi: payload.refTransaksi || 'Penyesuaian Gudang',
        operator: user.namaLengkap,
        catatan: payload.catatan || 'Penyesuaian stok manual',
      },
    }),
  ]);
  await logGasActivity(user.userId, user.username, 'Penyesuaian Stok', 'Inventory', item.id, `${item.stok} ${item.satuan}`, `${newStok} ${item.satuan}`, `${jenisLabel}: ${jml} ${item.satuan}`);
  return { success: true, message: `Stok berhasil disesuaikan (${item.stok} → ${newStok} ${item.satuan}).`, sisaStok: newStok };
}

export async function handleCuttingKain(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const item = await prisma.inventoryItem.findUnique({ where: { id: payload.barangId } });
  if (!item) throw new Error('Barang/Kain tidak ditemukan di inventaris.');
  const jmlKeluarKg = parseFloat(payload.jumlahKg) || 0;
  if (jmlKeluarKg <= 0) throw new Error('Jumlah kain keluar harus lebih besar dari 0 Kg.');
  if (jmlKeluarKg > item.stok) throw new Error(`Stok kain tidak mencukupi! Sisa stok fisik saat ini: ${item.stok} Kg (Diminta: ${jmlKeluarKg} Kg).`);

  const newStok = Math.round((item.stok - jmlKeluarKg) * 100) / 100;
  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();

  await prisma.$transaction([
    prisma.inventoryItem.update({ where: { id: item.id }, data: { stok: newStok, nilaiPersediaan: newStok * item.hargaBeli } }),
    prisma.inventoryMutasi.create({
      data: {
        id: `MUT-${compact}-${Math.floor(Math.random() * 10000)}`,
        tanggal: todayStr,
        barangId: item.id,
        jenis: 'Keluar (Cutting)',
        jumlah: jmlKeluarKg,
        satuan: 'Kg',
        refTransaksi: payload.orderId || 'Cutting Produksi',
        operator: user.namaLengkap,
        catatan: payload.catatan || 'Penggunaan kain untuk produksi jersey',
      },
    }),
  ]);
  await logGasActivity(user.userId, user.username, 'Cutting Kain', 'Inventory', item.id, `${item.stok} Kg`, `${newStok} Kg`, `Pengeluaran kain ${jmlKeluarKg} Kg`);
  return { success: true, message: `Pengeluaran kain ${jmlKeluarKg} Kg berhasil dicatat! Sisa stok kain: ${newStok} Kg.`, sisaStok: newStok };
}

export async function handleSaveInventoryItem(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const stok = parseFloat(payload.stok) || 0;
  const harga = parseFloat(payload.hargaBeli) || 0;
  const nilai = stok * harga;

  if (payload?.barangId) {
    await prisma.inventoryItem.update({
      where: { id: payload.barangId },
      data: {
        kode: payload.kodeBarang || '-',
        nama: payload.namaBarang,
        kategori: payload.kategori || 'Kain',
        satuan: payload.satuan || 'Kg',
        stok,
        hargaBeli: harga,
        nilaiPersediaan: nilai,
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Barang Inventaris', 'Inventory', payload.barangId, '-', payload.namaBarang, `Stok: ${stok}`);
    return { success: true, message: `Data barang "${payload.namaBarang}" berhasil diperbarui!` };
  }

  const compact = formatWibCompactDate();
  const newId = `BRG-${compact}-${Math.floor(Math.random() * 10000)}`;
  const newKode = payload.kodeBarang || `K-${makeRand3()}`;
  await prisma.inventoryItem.create({
    data: {
      id: newId,
      kode: newKode,
      nama: payload.namaBarang,
      kategori: payload.kategori || 'Kain',
      satuan: payload.satuan || 'Kg',
      stok,
      hargaBeli: harga,
      nilaiPersediaan: nilai,
      status: 'Aktif',
    },
  });
  await logGasActivity(user.userId, user.username, 'Tambah Barang Inventaris', 'Inventory', newId, '-', payload.namaBarang, `Stok awal: ${stok}`);
  return { success: true, message: `Barang baru "${payload.namaBarang}" berhasil ditambahkan!` };
}

export async function handleDeleteInventoryItem(barangId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const item = await prisma.inventoryItem.findUnique({ where: { id: barangId } });
  if (!item) throw new Error('Barang tidak ditemukan.');
  await prisma.inventoryItem.update({ where: { id: barangId }, data: { status: 'Dihapus' } });
  await logGasActivity(user.userId, user.username, 'Hapus Barang Inventaris', 'Inventory', barangId, 'Aktif', 'Dihapus', 'Hapus barang: ' + item.nama);
  return { success: true, message: `Barang "${item.nama}" berhasil dihapus dari daftar aktif.` };
}

export async function handleGetPurchasing(_filters: any, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const rows = await prisma.purchasingPO.findMany({ orderBy: { id: 'desc' } });
  return rows.map((r) => ({
    poId: r.id,
    nomorPO: r.noPo,
    tanggalPO: r.tanggal,
    supplierId: r.supplierId,
    totalNilai: r.totalNilai,
    metodeBayar: r.metodeBayar || '-',
    jatuhTempo: r.jatuhTempo || '-',
    statusBayar: r.statusBayar,
    statusTerima: r.statusTerima,
    tanggalTerima: r.tglTerima || '-',
    penerima: r.penerima || '-',
    catatan: r.catatan || '-',
  }));
}

export async function handleSavePurchasingPO(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();
  const poId = `PO-ID-${compact}-${Math.floor(Math.random() * 10000)}`;
  const count = await prisma.purchasingPO.count();
  const nomorPO = `PO-${compact}-${String(count + 1).padStart(4, '0')}`;

  let totalNilai = 0;
  const itemsToCreate: any[] = [];
  if (Array.isArray(payload?.items)) {
    for (const it of payload.items) {
      const jml = parseFloat(it.jumlah) || 0;
      const hrg = parseFloat(it.harga) || 0;
      const sub = jml * hrg;
      totalNilai += sub;
      itemsToCreate.push({
        id: `POI-${compact}-${Math.floor(Math.random() * 100000)}`,
        poId,
        barangId: it.barangId,
        jumlah: jml,
        satuan: it.satuan || 'Pcs',
        hargaSatuan: hrg,
        subtotal: sub,
      });
    }
  }

  await prisma.$transaction([
    prisma.purchasingPO.create({
      data: {
        id: poId,
        noPo: nomorPO,
        tanggal: payload.tanggalPO || todayStr,
        supplierId: payload.supplierNama || 'Supplier Umum',
        totalNilai,
        metodeBayar: payload.metodeBayar || 'Transfer Lunas',
        jatuhTempo: payload.jatuhTempo || '-',
        statusBayar: payload.metodeBayar === 'Termin 30 Hari (Kertas/Tinta)' ? 'Belum Lunas' : 'Lunas',
        statusTerima: 'Belum Diterima',
        tglTerima: '-',
        penerima: '-',
        catatan: payload.catatan || '-',
      },
    }),
    ...(itemsToCreate.length > 0 ? [prisma.purchasingItem.createMany({ data: itemsToCreate })] : []),
  ]);

  await logGasActivity(user.userId, user.username, 'Buat PO Purchasing', 'Purchasing', poId, '-', `${nomorPO} (Rp ${totalNilai})`, 'Pemesanan bahan ke supplier');
  return { success: true, message: `Purchase Order ${nomorPO} berhasil dibuat (Total: Rp ${totalNilai.toLocaleString('id-ID')})!`, nomorPO };
}

export async function handleTerimaPO(poId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const po = await prisma.purchasingPO.findUnique({ where: { id: poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.statusTerima === 'Lengkap') throw new Error('Barang pada PO ini sudah pernah diterima lengkap sebelumnya.');

  const todayStr = formatWibDateOnly();
  const compact = formatWibCompactDate();
  const poItems = await prisma.purchasingItem.findMany({ where: { poId } });

  for (const pi of poItems) {
    const inv = await prisma.inventoryItem.findUnique({ where: { id: pi.barangId } });
    if (inv) {
      const stokBaru = inv.stok + pi.jumlah;
      await prisma.$transaction([
        prisma.inventoryItem.update({
          where: { id: inv.id },
          data: { stok: stokBaru, hargaBeli: pi.hargaSatuan, nilaiPersediaan: stokBaru * pi.hargaSatuan },
        }),
        prisma.inventoryMutasi.create({
          data: {
            id: `MUT-${compact}-${Math.floor(Math.random() * 10000)}`,
            tanggal: todayStr,
            barangId: inv.id,
            jenis: 'Masuk (PO Supplier)',
            jumlah: pi.jumlah,
            satuan: pi.satuan,
            refTransaksi: po.noPo,
            operator: user.namaLengkap,
            catatan: 'Penerimaan lengkap dari supplier',
          },
        }),
      ]);
    }
  }

  await prisma.$transaction([
    prisma.purchasingPO.update({ where: { id: poId }, data: { statusTerima: 'Lengkap', tglTerima: todayStr, penerima: user.namaLengkap } }),
    prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compact}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: po.noPo,
        tanggal: todayStr,
        jenisArus: 'Pengeluaran',
        kategori: 'Pembelian Bahan Baku & Consumable',
        nominal: po.totalNilai,
        refId: poId,
        keterangan: `Pembelian PO bahan dari ${po.supplierId}`,
        createdBy: user.namaLengkap,
      },
    }),
  ]);

  await logGasActivity(user.userId, user.username, 'Terima PO Lengkap', 'Purchasing', poId, 'Belum Diterima', 'Lengkap', 'Stok inventaris bertambah');
  return { success: true, message: 'Penerimaan barang PO berhasil dikonfirmasi lengkap. Stok inventaris telah otomatis bertambah!' };
}

export async function handleUpdatePurchasingPO(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const po = await prisma.purchasingPO.findUnique({ where: { id: payload.poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.statusTerima === 'Lengkap' && !isOwnerRole(user.role)) throw new Error('PO yang sudah diterima lengkap hanya dapat diedit oleh Owner.');

  await prisma.purchasingPO.update({
    where: { id: po.id },
    data: {
      ...(payload.tanggalPO ? { tanggal: payload.tanggalPO } : {}),
      ...(payload.supplierNama ? { supplierId: payload.supplierNama } : {}),
      ...(payload.totalNilai !== undefined ? { totalNilai: parseFloat(payload.totalNilai) || 0 } : {}),
      ...(payload.metodeBayar ? { metodeBayar: payload.metodeBayar } : {}),
      ...(payload.statusBayar ? { statusBayar: payload.statusBayar } : {}),
      ...(payload.catatan !== undefined ? { catatan: payload.catatan || '-' } : {}),
    },
  });
  await logGasActivity(user.userId, user.username, 'Edit PO Purchasing', 'Purchasing', po.id, '-', JSON.stringify(payload), 'Perubahan data PO');
  return { success: true, message: 'Data Purchase Order berhasil diperbarui!' };
}

export async function handleDeletePurchasingPO(poId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const po = await prisma.purchasingPO.findUnique({ where: { id: poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.statusTerima === 'Lengkap' && !isOwnerRole(user.role)) throw new Error('PO yang sudah diterima lengkap hanya dapat dihapus oleh Owner.');

  await prisma.$transaction([
    prisma.purchasingItem.deleteMany({ where: { poId } }),
    prisma.purchasingPO.delete({ where: { id: poId } }),
  ]);
  await logGasActivity(user.userId, user.username, 'Hapus PO Purchasing', 'Purchasing', poId, po.noPo, 'Dihapus', 'PO dibatalkan/dihapus');
  return { success: true, message: `Purchase Order ${po.noPo} berhasil dihapus.` };
}

export async function handleGetPurchasingDashboard(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const periode = filters?.periode ? String(filters.periode) : 'all';
  const todayStr = formatWibDateOnly();
  const shiftDays = (d: number) => formatWibDateOnly(new Date(Date.now() + d * 86400000));
  let minDateStr = '';
  if (periode === 'today') minDateStr = todayStr;
  else if (periode === '30d') minDateStr = shiftDays(-29);
  else if (periode === '90d') minDateStr = shiftDays(-89);

  const [invRows, supRows, poItemRows, poRows] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { NOT: { status: 'Dihapus' } } }),
    prisma.supplier.findMany({ where: { NOT: { status: 'Nonaktif' } } }),
    prisma.purchasingItem.findMany(),
    prisma.purchasingPO.findMany({ orderBy: { id: 'desc' } }),
  ]);

  const invMap: Record<string, any> = {};
  const lowStockAlerts: any[] = [];
  for (const ir of invRows) {
    const satL = (ir.satuan || '').toLowerCase();
    const minThresh = satL === 'kg' ? 20 : satL === 'roll' ? 5 : satL === 'liter' ? 4 : 10;
    invMap[ir.id] = { kodeBarang: ir.kode, namaBarang: ir.nama, satuan: ir.satuan, stok: ir.stok };
    if (ir.stok <= minThresh) {
      lowStockAlerts.push({
        barangId: ir.id,
        kodeBarang: ir.kode,
        namaBarang: ir.nama,
        stok: Math.round(ir.stok * 100) / 100,
        satuan: ir.satuan,
        isKritis: ir.stok <= minThresh * 0.5,
      });
    }
  }

  const supMap: Record<string, string> = {};
  const suppliers = supRows.map((sr) => {
    supMap[sr.id] = sr.namaToko;
    return {
      supplierId: sr.id,
      namaToko: sr.namaToko,
      kontak: sr.kontak || '-',
      noWa: sr.noWa || '-',
      alamat: sr.alamat || '-',
      jenisBarang: sr.jenisBarang || '-',
      catatan: sr.catatan || '-',
    };
  });

  const itemsByPo: Record<string, any[]> = {};
  for (const pir of poItemRows) {
    const bInfo = invMap[pir.barangId] || {};
    if (!itemsByPo[pir.poId]) itemsByPo[pir.poId] = [];
    itemsByPo[pir.poId].push({
      barangId: pir.barangId,
      kodeBarang: bInfo.kodeBarang || pir.barangId,
      namaBarang: bInfo.namaBarang || pir.barangId,
      jumlah: pir.jumlah,
      satuan: pir.satuan || bInfo.satuan || '',
      hargaSatuan: pir.hargaSatuan,
      subtotal: pir.subtotal,
    });
  }

  const poList: any[] = [];
  let totalBelanja = 0;
  let hutangNominal = 0;
  let hutangCount = 0;
  let menungguTerimaCount = 0;
  const dailyMap: Record<string, number> = {};
  const supSpendMap: Record<string, { nama: string; totalNilai: number; count: number }> = {};

  for (const r of poRows) {
    const tglStr = (r.tanggal || '').slice(0, 10);
    if (minDateStr && tglStr && tglStr < minDateStr) continue;
    const supNama = supMap[r.supplierId] || r.supplierId || '-';
    totalBelanja += r.totalNilai;
    if (r.statusBayar !== 'Lunas') {
      hutangNominal += r.totalNilai;
      hutangCount++;
    }
    if (r.statusTerima !== 'Lengkap') menungguTerimaCount++;
    if (tglStr) dailyMap[tglStr] = Math.round((dailyMap[tglStr] || 0) + r.totalNilai);
    if (!supSpendMap[supNama]) supSpendMap[supNama] = { nama: supNama, totalNilai: 0, count: 0 };
    supSpendMap[supNama].totalNilai += r.totalNilai;
    supSpendMap[supNama].count++;

    poList.push({
      poId: r.id,
      nomorPO: r.noPo,
      tanggalPO: tglStr || '-',
      supplierId: r.supplierId,
      supplierNama: supNama,
      totalNilai: Math.round(r.totalNilai),
      metodeBayar: r.metodeBayar || '-',
      jatuhTempo: r.jatuhTempo || '-',
      statusBayar: r.statusBayar,
      statusTerima: r.statusTerima,
      tanggalTerima: (r.tglTerima || '').slice(0, 10),
      penerima: r.penerima || '-',
      catatan: r.catatan || '-',
      items: itemsByPo[r.id] || [],
    });
  }

  const supplierBreakdown = Object.values(supSpendMap)
    .map((s) => ({ nama: s.nama, totalNilai: Math.round(s.totalNilai), count: s.count, pct: totalBelanja > 0 ? Math.round((s.totalNilai / totalBelanja) * 1000) / 10 : 0 }))
    .sort((a, b) => b.totalNilai - a.totalNilai);

  return {
    kpi: {
      totalBelanja: Math.round(totalBelanja),
      totalPO: poList.length,
      hutangNominal: Math.round(hutangNominal),
      hutangCount,
      menungguTerimaCount,
      topSupplier: supplierBreakdown[0] || null,
    },
    dailyTrend: Object.keys(dailyMap)
      .sort()
      .map((d) => {
        const p = d.split('-');
        return { date: d, label: p.length === 3 ? `${p[2]}/${p[1]}` : d, nilai: dailyMap[d] };
      }),
    supplierBreakdown,
    poList,
    suppliers,
    lowStockAlerts,
  };
}

export async function handleLunasiPO(poId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const po = await prisma.purchasingPO.findUnique({ where: { id: poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.statusBayar === 'Lunas') return { success: true, message: `PO ${po.noPo} sudah berstatus Lunas.` };
  await prisma.purchasingPO.update({ where: { id: poId }, data: { statusBayar: 'Lunas' } });
  await logGasActivity(user.userId, user.username, 'Pelunasan PO', 'Purchasing', poId, po.statusBayar, 'Lunas', `Pelunasan PO ${po.noPo}`);
  return { success: true, message: `Pembayaran PO ${po.noPo} berhasil ditandai LUNAS!` };
}

export async function handleSaveSupplier(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const namaToko = String(payload?.namaToko || '').trim();
  if (!namaToko) throw new Error('Nama toko/supplier wajib diisi.');
  if (payload?.supplierId) {
    await prisma.supplier.update({
      where: { id: payload.supplierId },
      data: {
        namaToko,
        kontak: payload.kontak || '-',
        noWa: payload.noWa || '-',
        alamat: payload.alamat || '-',
        jenisBarang: payload.jenisBarang || '-',
        catatan: payload.catatan || '-',
      },
    });
    await logGasActivity(user.userId, user.username, 'Update Supplier', 'Purchasing', payload.supplierId, '-', namaToko, 'Pembaruan data supplier');
    return { success: true, message: `Data supplier "${namaToko}" berhasil diperbarui!` };
  }
  const supId = `SUP-${formatWibCompactDate()}-${makeRand3()}`;
  await prisma.supplier.create({
    data: {
      id: supId,
      namaToko,
      kontak: payload.kontak || '-',
      noWa: payload.noWa || '-',
      alamat: payload.alamat || '-',
      jenisBarang: payload.jenisBarang || '-',
      catatan: payload.catatan || '-',
      status: 'Aktif',
    },
  });
  await logGasActivity(user.userId, user.username, 'Tambah Supplier', 'Purchasing', supId, '-', namaToko, 'Supplier baru ditambahkan');
  return { success: true, message: `Supplier "${namaToko}" berhasil ditambahkan!` };
}
