import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';
import { publishRealtimeEvent } from '@/lib/realtime/ablyServer';
import { callAiProvider } from '@/lib/ai/aiClient';
import {
  GasUser,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  isKepalaProduksiRole,
  canEditInventoryMutasiRole,
  formatWibDateOnly,
  formatWibDateTime,
  formatWibCompactDate,
  makeRand3,
  logGasActivity,
  getSettingJson,
  setSettingJson,
  bumpSyncDomains,
} from './context';
import { validateAndNormalizeDataUri } from '@/lib/mediaSecurity';

export async function handleGetInventory(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
  const kategFilter = filters?.kategori ? String(filters.kategori).toLowerCase().trim() : '';
  const search = filters?.search ? String(filters.search).toLowerCase().trim() : '';

  const rows = await prisma.inventoryItem.findMany({
    where: {
      NOT: { status: 'Dihapus' },
      kategori: { not: 'Jersey Ready' },
    },
    orderBy: { id: 'asc' },
  });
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
      hargaBeli: canSeePrice ? r.hargaBeli : 0,
      nilaiPersediaan: canSeePrice ? r.stok * r.hargaBeli : 0,
      status: r.status,
      hidePrices: !canSeePrice,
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
        jenis: mr.jenis || 'Keluar (Cutting)',
        isMasuk: false,
        satuan: info.satuan || mr.satuan || 'Kg',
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
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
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
    if (String(mr.barangId || '').startsWith('RDY-')) continue;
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
    hidePrices: !canSeePrice,
    kpi: {
      totalNilaiPersediaan: canSeePrice ? Math.round(totalNilai) : 0,
      totalSku: items.length,
      lowStockCount,
      kainNilai: canSeePrice ? Math.round(kainNilai) : 0,
      kainKg: Math.round(kainKg * 100) / 100,
      mutasiMasukCount,
      mutasiKeluarCount,
    },
    categoryBreakdown: Object.values(catMap)
      .map((c) => ({
        ...c,
        nilai: canSeePrice ? Math.round(c.nilai) : 0,
        pct: canSeePrice
          ? (totalNilai > 0 ? Math.round((c.nilai / totalNilai) * 1000) / 10 : 0)
          : (items.length > 0 ? Math.round((c.count / items.length) * 1000) / 10 : 0),
      }))
      .sort((a, b) => (canSeePrice ? b.nilai - a.nilai : b.count - a.count)),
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

function assertEditableInventoryMutasi(jenis?: string | null, refTransaksi?: string | null) {
  const j = String(jenis || '').toLowerCase();
  const r = String(refTransaksi || '').trim().toUpperCase();
  if (j.includes('terima po') || r.startsWith('PO-')) {
    throw new Error('Mutasi penerimaan PO tidak dapat diubah/dihapus dari riwayat ini. Gunakan menu Purchasing & PO.');
  }
}

export async function handleUpdateInventoryMutasi(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!canEditInventoryMutasiRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Kepala Produksi yang berhak mengedit riwayat mutasi stok.');
  }

  const mutasiId = String(payload?.mutasiId || '').trim();
  if (!mutasiId) throw new Error('ID mutasi wajib diisi.');

  const newJumlah = Math.round((parseFloat(payload?.jumlah) || 0) * 100) / 100;
  if (newJumlah <= 0) throw new Error('Jumlah mutasi harus lebih besar dari 0.');

  const newBarangId = String(payload?.barangId || '').trim();
  const rawTgl = String(payload?.tanggal || '').trim().slice(0, 10);
  const newRefTransaksi = String(payload?.refTransaksi || '-').trim() || '-';
  const newCatatan = String(payload?.catatan || '-').trim() || '-';

  const txResult = await prisma.$transaction(async (tx) => {
    const oldMut = await tx.inventoryMutasi.findUnique({ where: { id: mutasiId } });
    if (!oldMut) throw new Error('Data mutasi tidak ditemukan atau sudah dihapus.');
    assertEditableInventoryMutasi(oldMut.jenis, oldMut.refTransaksi);

    const oldIsMasuk = (oldMut.jenis || '').toLowerCase().includes('masuk');
    const oldQty = Number(oldMut.jumlah) || 0;
    const oldSignedDelta = oldIsMasuk ? oldQty : -oldQty;

    const targetBarangId = newBarangId || oldMut.barangId;
    const newIsMasuk = typeof payload?.isMasuk === 'boolean' ? payload.isMasuk : oldIsMasuk;
    const newSignedDelta = newIsMasuk ? newJumlah : -newJumlah;

    let nextJenis = oldMut.jenis || (newIsMasuk ? 'Masuk (Opname/Restock)' : 'Keluar (Cutting)');
    if (newIsMasuk !== oldIsMasuk) {
      nextJenis = newIsMasuk ? 'Masuk (Opname/Restock)' : 'Keluar (Pemakaian/Opname)';
    }

    const nextTanggal = /^\d{4}-\d{2}-\d{2}$/.test(rawTgl) ? rawTgl : oldMut.tanggal;
    let finalSatuan = oldMut.satuan;
    let oldItemLabel = oldMut.barangId;
    let newItemLabel = targetBarangId;

    if (targetBarangId === oldMut.barangId) {
      const item = await tx.inventoryItem.findUnique({ where: { id: targetBarangId } });
      if (!item) throw new Error('Barang tidak ditemukan di inventaris.');
      oldItemLabel = item.nama;
      newItemLabel = item.nama;
      finalSatuan = item.satuan;

      const netDelta = newSignedDelta - oldSignedDelta;
      const nextStok = Math.round((item.stok + netDelta) * 100) / 100;
      if (nextStok < 0) {
        throw new Error(`Stok fisik "${item.nama}" tidak mencukupi setelah perubahan (tersisa ${nextStok} ${item.satuan}).`);
      }
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: {
          stok: nextStok,
          nilaiPersediaan: nextStok * item.hargaBeli,
          ...(item.kategori === READY_JERSEY_CATEGORY
            ? { status: nextStok <= 0 ? 'Habis' : nextStok <= 3 ? 'Menipis' : 'Aman' }
            : {}),
        },
      });
    } else {
      const [oldItem, newItem] = await Promise.all([
        tx.inventoryItem.findUnique({ where: { id: oldMut.barangId } }),
        tx.inventoryItem.findUnique({ where: { id: targetBarangId } }),
      ]);
      if (!oldItem) throw new Error('Barang asal pada mutasi tidak ditemukan.');
      if (!newItem) throw new Error('Barang pengganti tidak ditemukan di inventaris.');

      oldItemLabel = oldItem.nama;
      newItemLabel = newItem.nama;
      finalSatuan = newItem.satuan;

      const revertedOldStok = Math.round((oldItem.stok - oldSignedDelta) * 100) / 100;
      if (revertedOldStok < 0) {
        throw new Error(`Tidak bisa memindahkan mutasi karena stok "${oldItem.nama}" akan menjadi minus (${revertedOldStok} ${oldItem.satuan}).`);
      }
      const nextNewStok = Math.round((newItem.stok + newSignedDelta) * 100) / 100;
      if (nextNewStok < 0) {
        throw new Error(`Stok fisik "${newItem.nama}" tidak mencukupi (tersisa ${nextNewStok} ${newItem.satuan}).`);
      }

      await tx.inventoryItem.update({
        where: { id: oldItem.id },
        data: {
          stok: revertedOldStok,
          nilaiPersediaan: revertedOldStok * oldItem.hargaBeli,
          ...(oldItem.kategori === READY_JERSEY_CATEGORY
            ? { status: revertedOldStok <= 0 ? 'Habis' : revertedOldStok <= 3 ? 'Menipis' : 'Aman' }
            : {}),
        },
      });
      await tx.inventoryItem.update({
        where: { id: newItem.id },
        data: {
          stok: nextNewStok,
          nilaiPersediaan: nextNewStok * newItem.hargaBeli,
          ...(newItem.kategori === READY_JERSEY_CATEGORY
            ? { status: nextNewStok <= 0 ? 'Habis' : nextNewStok <= 3 ? 'Menipis' : 'Aman' }
            : {}),
        },
      });
    }

    await tx.inventoryMutasi.update({
      where: { id: oldMut.id },
      data: {
        barangId: targetBarangId,
        tanggal: nextTanggal,
        jenis: nextJenis,
        jumlah: newJumlah,
        satuan: finalSatuan,
        refTransaksi: newRefTransaksi,
        catatan: newCatatan,
      },
    });

    return {
      mutasiId: oldMut.id,
      oldDesc: `${oldItemLabel} (${oldIsMasuk ? '+' : '-'}${oldQty} ${oldMut.satuan})`,
      newDesc: `${newItemLabel} (${newIsMasuk ? '+' : '-'}${newJumlah} ${finalSatuan})`,
    };
  });

  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(
      user.userId,
      user.username,
      'Edit Riwayat Mutasi Stok',
      'Inventory',
      txResult.mutasiId,
      txResult.oldDesc,
      txResult.newDesc,
      `Koreksi mutasi stok oleh ${user.namaLengkap}`,
    ),
  ]);
  return {
    success: true,
    message: `Riwayat mutasi berhasil diperbarui (${txResult.newDesc}) & stok otomatis disesuaikan!`,
  };
}

export async function handleDeleteInventoryMutasi(mutasiIdRaw: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!canEditInventoryMutasiRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Kepala Produksi yang berhak menghapus riwayat mutasi stok.');
  }
  const mutasiId = String(mutasiIdRaw || '').trim();
  if (!mutasiId) throw new Error('ID mutasi wajib diisi.');

  const txResult = await prisma.$transaction(async (tx) => {
    const mut = await tx.inventoryMutasi.findUnique({ where: { id: mutasiId } });
    if (!mut) throw new Error('Data mutasi tidak ditemukan atau sudah dihapus.');
    assertEditableInventoryMutasi(mut.jenis, mut.refTransaksi);

    const item = await tx.inventoryItem.findUnique({ where: { id: mut.barangId } });
    if (!item) throw new Error('Barang terkait mutasi tidak ditemukan di inventaris.');

    const isMasuk = (mut.jenis || '').toLowerCase().includes('masuk');
    const qty = Number(mut.jumlah) || 0;
    const signedDelta = isMasuk ? qty : -qty;
    const revertedStok = Math.round((item.stok - signedDelta) * 100) / 100;
    if (revertedStok < 0) {
      throw new Error(`Tidak dapat menghapus mutasi masuk karena stok "${item.nama}" sudah terpakai (sisa akan menjadi ${revertedStok} ${item.satuan}).`);
    }

    await tx.inventoryItem.update({
      where: { id: item.id },
      data: {
        stok: revertedStok,
        nilaiPersediaan: revertedStok * item.hargaBeli,
        ...(item.kategori === READY_JERSEY_CATEGORY
          ? { status: revertedStok <= 0 ? 'Habis' : revertedStok <= 3 ? 'Menipis' : 'Aman' }
          : {}),
      },
    });
    await tx.inventoryMutasi.delete({ where: { id: mut.id } });

    return {
      mutasiId: mut.id,
      desc: `${item.nama} (${isMasuk ? '+' : '-'}${qty} ${mut.satuan})`,
      prevStok: item.stok,
      revertedStok,
      satuan: item.satuan,
    };
  });

  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(
      user.userId,
      user.username,
      'Hapus Riwayat Mutasi Stok',
      'Inventory',
      txResult.mutasiId,
      txResult.desc,
      `Stok: ${txResult.prevStok} → ${txResult.revertedStok} ${txResult.satuan}`,
      `Mutasi dibatalkan & stok dikembalikan oleh ${user.namaLengkap}`,
    ),
  ]);
  return {
    success: true,
    message: `Mutasi ${txResult.desc} berhasil dihapus & stok otomatis dikembalikan (${txResult.prevStok} → ${txResult.revertedStok} ${txResult.satuan}).`,
  };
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
  const canSeePrice = isOwnerOrAdminRole(user.role);
  const stok = parseFloat(payload.stok) || 0;

  if (payload?.barangId) {
    const existing = await prisma.inventoryItem.findUnique({ where: { id: payload.barangId } });
    const harga = canSeePrice ? (parseFloat(payload.hargaBeli) || 0) : (existing?.hargaBeli ?? 0);
    const nilai = stok * harga;
    await prisma.inventoryItem.update({
      where: { id: payload.barangId },
      data: {
        kode: payload.kodeBarang || '-',
        nama: payload.namaBarang,
        kategori: payload.kategori || 'Kain',
        satuan: payload.satuan || 'Kg',
        stok,
        ...(canSeePrice ? { hargaBeli: harga } : {}),
        nilaiPersediaan: nilai,
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Barang Inventaris', 'Inventory', payload.barangId, '-', payload.namaBarang, `Stok: ${stok}`);
    return { success: true, message: `Data barang "${payload.namaBarang}" berhasil diperbarui!` };
  }

  const harga = canSeePrice ? (parseFloat(payload.hargaBeli) || 0) : 0;
  const nilai = stok * harga;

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
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
  const rows = await prisma.purchasingPO.findMany({ orderBy: { id: 'desc' } });
  return rows.map((r) => ({
    poId: r.id,
    nomorPO: r.noPo,
    tanggalPO: r.tanggal,
    supplierId: r.supplierId,
    totalNilai: canSeePrice ? r.totalNilai : 0,
    metodeBayar: canSeePrice ? (r.metodeBayar || '-') : '-',
    jatuhTempo: canSeePrice ? (r.jatuhTempo || '-') : '-',
    statusBayar: canSeePrice ? r.statusBayar : (r.totalNilai > 0 ? 'Harga Diinput Admin' : 'Menunggu Harga'),
    statusTerima: r.statusTerima,
    tanggalTerima: r.tglTerima || '-',
    penerima: r.penerima || '-',
    catatan: r.catatan || '-',
    hidePrices: !canSeePrice,
  }));
}

export async function handleSavePurchasingPO(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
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
      const hrg = canSeePrice ? (parseFloat(it.harga) || 0) : 0;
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

  const metodeBayar = canSeePrice ? (payload.metodeBayar || 'Transfer Lunas') : 'Menunggu Admin Finance';
  const statusBayar = canSeePrice
    ? (metodeBayar === 'Termin 30 Hari (Kertas/Tinta)' ? 'Belum Lunas' : (totalNilai > 0 ? 'Lunas' : 'Menunggu Harga'))
    : 'Menunggu Harga';

  await prisma.$transaction([
    prisma.purchasingPO.create({
      data: {
        id: poId,
        noPo: nomorPO,
        tanggal: payload.tanggalPO || todayStr,
        supplierId: payload.supplierNama || 'Supplier Umum',
        totalNilai,
        metodeBayar,
        jatuhTempo: canSeePrice ? (payload.jatuhTempo || '-') : '-',
        statusBayar,
        statusTerima: 'Belum Diterima',
        tglTerima: '-',
        penerima: '-',
        catatan: payload.catatan || '-',
      },
    }),
    ...(itemsToCreate.length > 0 ? [prisma.purchasingItem.createMany({ data: itemsToCreate })] : []),
  ]);

  const logDetail = canSeePrice ? `${nomorPO} (Rp ${totalNilai})` : `${nomorPO} (${itemsToCreate.length} item - fisik tanpa harga)`;
  await logGasActivity(user.userId, user.username, 'Buat PO Purchasing', 'Purchasing', poId, '-', logDetail, 'Pemesanan bahan ke supplier');
  return {
    success: true,
    message: canSeePrice
      ? `Purchase Order ${nomorPO} berhasil dibuat (Total: Rp ${totalNilai.toLocaleString('id-ID')})!`
      : `Purchase Order ${nomorPO} berhasil diajukan! Admin Finance akan melengkapi harga nota & pelunasan.`,
    nomorPO,
  };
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
      const stokBaru = Math.round((inv.stok + pi.jumlah) * 100) / 100;
      const nextHarga = pi.hargaSatuan > 0 ? pi.hargaSatuan : inv.hargaBeli;
      await prisma.$transaction([
        prisma.inventoryItem.update({
          where: { id: inv.id },
          data: { stok: stokBaru, hargaBeli: nextHarga, nilaiPersediaan: stokBaru * nextHarga },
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

  const txOps: any[] = [
    prisma.purchasingPO.update({ where: { id: poId }, data: { statusTerima: 'Lengkap', tglTerima: todayStr, penerima: user.namaLengkap } }),
  ];
  // Pilihan B: jika harga belum diinput Admin (totalNilai <= 0), jangan tulis Rp 0 ke Kas
  if (po.totalNilai > 0) {
    const existingBiaya = await prisma.financeBiaya.findFirst({ where: { refId: poId } });
    if (!existingBiaya) {
      txOps.push(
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
        })
      );
    }
  }
  await prisma.$transaction(txOps);

  await logGasActivity(user.userId, user.username, 'Terima PO Lengkap', 'Purchasing', poId, 'Belum Diterima', 'Lengkap', 'Stok inventaris bertambah');
  return {
    success: true,
    message: po.totalNilai > 0
      ? 'Penerimaan barang PO berhasil dikonfirmasi lengkap. Stok inventaris telah otomatis bertambah!'
      : 'Penerimaan fisik barang PO berhasil dikonfirmasi! Stok bertambah, menunggu Admin Finance melengkapi harga nota.',
  };
}

export async function handleUpdatePurchasingPO(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
  const canEditOps = canSeePrice || isKepalaProduksiRole(user.role);
  if (!canEditOps) throw new Error('Akses ditolak: Anda tidak berhak mengubah Purchase Order.');

  const po = await prisma.purchasingPO.findUnique({ where: { id: payload.poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.statusTerima === 'Lengkap' && !isOwnerRole(user.role)) throw new Error('PO yang sudah diterima lengkap hanya dapat diedit oleh Owner atau melalui menu Keuangan.');

  const updateData: any = {
    ...(payload.tanggalPO ? { tanggal: payload.tanggalPO } : {}),
    ...(payload.supplierNama ? { supplierId: payload.supplierNama } : {}),
    ...(payload.catatan !== undefined ? { catatan: payload.catatan || '-' } : {}),
  };
  if (canSeePrice) {
    if (payload.totalNilai !== undefined) updateData.totalNilai = parseFloat(payload.totalNilai) || 0;
    if (payload.metodeBayar) updateData.metodeBayar = payload.metodeBayar;
    if (payload.statusBayar) updateData.statusBayar = payload.statusBayar;
    if (payload.jatuhTempo !== undefined) updateData.jatuhTempo = payload.jatuhTempo || '-';
  }

  await prisma.purchasingPO.update({
    where: { id: po.id },
    data: updateData,
  });
  await logGasActivity(user.userId, user.username, 'Edit PO Purchasing', 'Purchasing', po.id, '-', canSeePrice ? JSON.stringify(updateData) : (payload.supplierNama || po.noPo), 'Perubahan data PO');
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
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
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
      itemId: pir.id,
      barangId: pir.barangId,
      kodeBarang: bInfo.kodeBarang || pir.barangId,
      namaBarang: bInfo.namaBarang || pir.barangId,
      jumlah: pir.jumlah,
      satuan: pir.satuan || bInfo.satuan || '',
      hargaSatuan: canSeePrice ? pir.hargaSatuan : 0,
      subtotal: canSeePrice ? pir.subtotal : 0,
    });
  }

  const poList: any[] = [];
  let totalBelanja = 0;
  let hutangNominal = 0;
  let hutangCount = 0;
  let menungguTerimaCount = 0;
  let menungguHargaCount = 0;
  const dailyMap: Record<string, number> = {};
  const supSpendMap: Record<string, { nama: string; totalNilai: number; count: number }> = {};

  for (const r of poRows) {
    const tglStr = (r.tanggal || '').slice(0, 10);
    if (minDateStr && tglStr && tglStr < minDateStr) continue;
    const supNama = supMap[r.supplierId] || r.supplierId || '-';
    if (r.totalNilai <= 0 || r.statusBayar === 'Menunggu Harga') menungguHargaCount++;
    totalBelanja += r.totalNilai;
    if (r.statusBayar !== 'Lunas') {
      hutangNominal += r.totalNilai;
      hutangCount++;
    }
    if (r.statusTerima !== 'Lengkap') menungguTerimaCount++;
    if (tglStr) dailyMap[tglStr] = Math.round((dailyMap[tglStr] || 0) + (canSeePrice ? r.totalNilai : 1));
    if (!supSpendMap[supNama]) supSpendMap[supNama] = { nama: supNama, totalNilai: 0, count: 0 };
    supSpendMap[supNama].totalNilai += canSeePrice ? r.totalNilai : 0;
    supSpendMap[supNama].count++;

    const displayStatusBayar = canSeePrice
      ? r.statusBayar
      : (r.totalNilai > 0 ? 'Harga Diinput Admin' : 'Menunggu Harga Admin');

    poList.push({
      poId: r.id,
      nomorPO: r.noPo,
      tanggalPO: tglStr || '-',
      supplierId: r.supplierId,
      supplierNama: supNama,
      totalNilai: canSeePrice ? Math.round(r.totalNilai) : 0,
      metodeBayar: canSeePrice ? (r.metodeBayar || '-') : '-',
      jatuhTempo: canSeePrice ? (r.jatuhTempo || '-') : '-',
      statusBayar: displayStatusBayar,
      statusTerima: r.statusTerima,
      tanggalTerima: (r.tglTerima || '').slice(0, 10),
      penerima: r.penerima || '-',
      catatan: r.catatan || '-',
      items: itemsByPo[r.id] || [],
      hasPrice: r.totalNilai > 0,
    });
  }

  const supplierBreakdown = Object.values(supSpendMap)
    .map((s) => ({
      nama: s.nama,
      totalNilai: canSeePrice ? Math.round(s.totalNilai) : 0,
      count: s.count,
      pct: canSeePrice
        ? (totalBelanja > 0 ? Math.round((s.totalNilai / totalBelanja) * 1000) / 10 : 0)
        : (poList.length > 0 ? Math.round((s.count / poList.length) * 1000) / 10 : 0),
    }))
    .sort((a, b) => (canSeePrice ? b.totalNilai - a.totalNilai : b.count - a.count));

  return {
    hidePrices: !canSeePrice,
    kpi: {
      totalBelanja: canSeePrice ? Math.round(totalBelanja) : 0,
      totalPO: poList.length,
      hutangNominal: canSeePrice ? Math.round(hutangNominal) : 0,
      hutangCount,
      menungguTerimaCount,
      menungguHargaCount,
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
    inventoryOptions: invRows.map((ir) => ({
      barangId: ir.id,
      kodeBarang: ir.kode,
      namaBarang: ir.nama,
      satuan: ir.satuan,
      stok: Math.round(ir.stok * 100) / 100,
    })),
  };
}

export async function handleSavePurchasingFinancePrice(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Admin Finance dan Owner yang berhak menginput harga & pelunasan PO Supplier.');
  }

  const poId = String(payload?.poId || '').trim();
  if (!poId) throw new Error('ID PO wajib diisi.');
  const po = await prisma.purchasingPO.findUnique({ where: { id: poId } });
  if (!po) throw new Error('PO tidak ditemukan.');

  const poItems = await prisma.purchasingItem.findMany({ where: { poId } });
  const itemPriceMap: Record<string, number> = {};
  if (Array.isArray(payload?.itemPrices)) {
    for (const ip of payload.itemPrices) {
      if (ip && ip.itemId) itemPriceMap[String(ip.itemId)] = Math.max(0, parseFloat(ip.hargaSatuan) || 0);
    }
  }

  let computedTotal = 0;
  const txOps: any[] = [];
  for (const pi of poItems) {
    const nextHarga = itemPriceMap[pi.id] !== undefined ? itemPriceMap[pi.id] : pi.hargaSatuan;
    const nextSub = Math.round(pi.jumlah * nextHarga);
    computedTotal += nextSub;
    if (itemPriceMap[pi.id] !== undefined) {
      txOps.push(
        prisma.purchasingItem.update({
          where: { id: pi.id },
          data: { hargaSatuan: nextHarga, subtotal: nextSub },
        })
      );
      if (po.statusTerima === 'Lengkap' && nextHarga > 0) {
        const inv = await prisma.inventoryItem.findUnique({ where: { id: pi.barangId } });
        if (inv) {
          txOps.push(
            prisma.inventoryItem.update({
              where: { id: inv.id },
              data: { hargaBeli: nextHarga, nilaiPersediaan: inv.stok * nextHarga },
            })
          );
        }
      }
    }
  }

  const overrideTotal = payload?.totalNilai !== undefined && payload?.totalNilai !== '' ? Math.round(parseFloat(payload.totalNilai) || 0) : null;
  const finalTotal = overrideTotal !== null && (poItems.length === 0 || Object.keys(itemPriceMap).length === 0)
    ? overrideTotal
    : (computedTotal > 0 ? Math.round(computedTotal) : Math.round(overrideTotal || po.totalNilai || 0));

  const nextMetode = String((payload?.metodeBayar ? payload.metodeBayar : po.metodeBayar) || 'Transfer Lunas');
  const nextStatusBayar = payload?.markLunas
    ? 'Lunas'
    : (payload?.statusBayar ? String(payload.statusBayar) : (po.statusBayar === 'Menunggu Harga' ? (nextMetode.includes('Termin') ? 'Belum Lunas' : 'Lunas') : po.statusBayar));
  const nextSupplier = payload?.supplierNama ? String(payload.supplierNama).trim() : po.supplierId;
  const nextJatuhTempo = payload?.jatuhTempo !== undefined ? String(payload.jatuhTempo || '-') : po.jatuhTempo;
  const nextCatatan = payload?.catatan !== undefined ? String(payload.catatan || '-') : po.catatan;

  txOps.push(
    prisma.purchasingPO.update({
      where: { id: poId },
      data: {
        supplierId: nextSupplier,
        totalNilai: finalTotal,
        metodeBayar: nextMetode,
        jatuhTempo: nextJatuhTempo,
        statusBayar: nextStatusBayar,
        catatan: nextCatatan,
      },
    })
  );

  // Catat / sinkronkan Pengeluaran Kas jika total > 0 dan (barang sudah diterima atau ditandai Lunas)
  if (finalTotal > 0 && (po.statusTerima === 'Lengkap' || nextStatusBayar === 'Lunas')) {
    const existingBiaya = await prisma.financeBiaya.findFirst({ where: { refId: poId } });
    if (existingBiaya) {
      txOps.push(
        prisma.financeBiaya.update({
          where: { id: existingBiaya.id },
          data: {
            nominal: finalTotal,
            keterangan: `Pembelian PO bahan dari ${nextSupplier}`,
          },
        })
      );
    } else {
      txOps.push(
        prisma.financeBiaya.create({
          data: {
            id: `BIAYA-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`,
            noTransaksi: po.noPo,
            tanggal: formatWibDateOnly(),
            jenisArus: 'Pengeluaran',
            kategori: 'Pembelian Bahan Baku & Consumable',
            nominal: finalTotal,
            refId: poId,
            keterangan: `Pembelian PO bahan dari ${nextSupplier}`,
            createdBy: user.namaLengkap,
          },
        })
      );
    }
  }

  await prisma.$transaction(txOps);
  await logGasActivity(user.userId, user.username, 'Input Harga & Pembayaran PO', 'Finance', poId, `Rp ${po.totalNilai}`, `Rp ${finalTotal} (${nextStatusBayar})`, `PO ${po.noPo}`);
  return {
    success: true,
    message: `Harga & status pembayaran PO ${po.noPo} berhasil disimpan (Rp ${finalTotal.toLocaleString('id-ID')} • ${nextStatusBayar})!`,
  };
}

export async function handleLunasiPO(poId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Admin Finance dan Owner yang berhak melunasi pembayaran PO Supplier.');
  }
  const po = await prisma.purchasingPO.findUnique({ where: { id: poId } });
  if (!po) throw new Error('PO tidak ditemukan.');
  if (po.totalNilai <= 0) {
    throw new Error(`PO ${po.noPo} belum memiliki harga nota. Silakan input harga terlebih dahulu.`);
  }
  if (po.statusBayar === 'Lunas') return { success: true, message: `PO ${po.noPo} sudah berstatus Lunas.` };

  const txOps: any[] = [
    prisma.purchasingPO.update({ where: { id: poId }, data: { statusBayar: 'Lunas' } }),
  ];
  const existingBiaya = await prisma.financeBiaya.findFirst({ where: { refId: poId } });
  if (!existingBiaya) {
    txOps.push(
      prisma.financeBiaya.create({
        data: {
          id: `BIAYA-${formatWibCompactDate()}-${Math.floor(Math.random() * 10000)}`,
          noTransaksi: po.noPo,
          tanggal: formatWibDateOnly(),
          jenisArus: 'Pengeluaran',
          kategori: 'Pembelian Bahan Baku & Consumable',
          nominal: po.totalNilai,
          refId: poId,
          keterangan: `Pelunasan PO bahan dari ${po.supplierId}`,
          createdBy: user.namaLengkap,
        },
      })
    );
  }
  await prisma.$transaction(txOps);
  await logGasActivity(user.userId, user.username, 'Pelunasan PO', 'Finance', poId, po.statusBayar, 'Lunas', `Pelunasan PO ${po.noPo} (Rp ${po.totalNilai})`);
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

export type MakloonKainUsageRecord = {
  orderId: string;
  nomorOrder: string;
  barangId: string;
  kodeBarang: string;
  namaBarang: string;
  satuan: string;
  jumlahKg: number;
  mutasiId: string;
  hargaBeliUnit?: number;
  modalTotal?: number;
  catatan: string;
  updatedAt: string;
  updatedBy: string;
};

export function sanitizeMakloonKainUsageForRole(
  rec: MakloonKainUsageRecord | null | undefined,
  includeBuyPrice: boolean
): MakloonKainUsageRecord | null {
  if (!rec) return null;
  if (includeBuyPrice) return { ...rec };
  return {
    orderId: rec.orderId,
    nomorOrder: rec.nomorOrder,
    barangId: rec.barangId,
    kodeBarang: rec.kodeBarang,
    namaBarang: rec.namaBarang,
    satuan: rec.satuan,
    jumlahKg: rec.jumlahKg,
    mutasiId: rec.mutasiId,
    catatan: rec.catatan,
    updatedAt: rec.updatedAt,
    updatedBy: rec.updatedBy,
  };
}

export async function getMakloonKainCatalog(includeBuyPrice = false) {
  const rows = await prisma.inventoryItem.findMany({
    where: { NOT: { status: 'Dihapus' } },
    orderBy: [{ nama: 'asc' }, { id: 'asc' }],
  });
  return rows
    .filter((r) => String(r.kategori || '').toLowerCase().trim() === 'kain')
    .map((r) => ({
      barangId: r.id,
      kodeBarang: r.kode,
      namaBarang: r.nama,
      satuan: r.satuan || 'Kg',
      stok: Math.round((Number(r.stok) || 0) * 100) / 100,
      ...(includeBuyPrice ? { hargaBeli: Math.round(Number(r.hargaBeli) || 0) } : {}),
    }));
}

export async function handleSaveMakloonKainUsage(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Admin dan Owner yang dapat menginput atau mengedit pemakaian kain Makloon.');
  }

  const orderLookup = String(payload?.orderId || payload?.nomorOrder || '').trim();
  if (!orderLookup) throw new Error('Order ID Makloon wajib diisi.');

  const newJumlahKg = Math.round((parseFloat(payload?.jumlahKg) || 0) * 100) / 100;
  if (newJumlahKg < 0) throw new Error('Jumlah kain terpakai tidak boleh negatif.');

  const reqBarangId = String(payload?.barangId || '').trim();
  if (newJumlahKg > 0 && !reqBarangId) {
    throw new Error('Pilih jenis kain dari stok gudang terlebih dahulu.');
  }

  const newCatatan = String(payload?.catatan || '').trim() || '-';
  const todayStr = formatWibDateOnly();
  const nowStr = formatWibDateTime();
  const compact = formatWibCompactDate();

  const txRes = await prisma.$transaction(async (tx) => {
    const ord = await tx.order.findFirst({
      where: {
        OR: [{ id: orderLookup }, { nomorOrder: orderLookup }],
        isDeleted: false,
      },
      select: { id: true, nomorOrder: true, tipeOrder: true, namaPelanggan: true, sumberPesanan: true },
    });
    if (!ord) throw new Error('Order Makloon tidak ditemukan.');
    if (String(ord.tipeOrder || '').toLowerCase() !== 'makloon') {
      throw new Error('Pemakaian kain Jobsheet khusus untuk Order Makloon.');
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'mkl_kain_' + ord.id}))`;

    const settingRow = await tx.appSetting.findUnique({ where: { key: 'WORKSHEET_MAKLOON_KAIN_JSON' } });
    let map: Record<string, MakloonKainUsageRecord> = {};
    if (settingRow?.value) {
      try {
        map = JSON.parse(settingRow.value);
      } catch {
        map = {};
      }
    }

    const prevRec = map[ord.id] || null;
    const oldMut = prevRec?.mutasiId
      ? await tx.inventoryMutasi.findUnique({ where: { id: prevRec.mutasiId } })
      : null;

    let savedRec: MakloonKainUsageRecord | null = null;
    let msg = '';
    let stokLog = '';

    if (newJumlahKg === 0) {
      if (oldMut) {
        const oldItem = await tx.inventoryItem.findUnique({ where: { id: oldMut.barangId } });
        if (oldItem) {
          const restored = Math.round((oldItem.stok + (Number(oldMut.jumlah) || 0)) * 100) / 100;
          await tx.inventoryItem.update({
            where: { id: oldItem.id },
            data: { stok: restored, nilaiPersediaan: restored * oldItem.hargaBeli },
          });
          stokLog = `Dikembalikan ${oldMut.jumlah} ${oldItem.satuan} ke "${oldItem.nama}"`;
        }
        await tx.inventoryMutasi.delete({ where: { id: oldMut.id } });
      }
      delete map[ord.id];
      msg = 'Pemakaian kain Makloon di-reset ke 0 Kg dan stok gudang dikembalikan.';
    } else {
      const targetItem = await tx.inventoryItem.findUnique({ where: { id: reqBarangId } });
      if (!targetItem) throw new Error('Item kain tidak ditemukan di gudang.');

      const noteLine = newCatatan !== '-' ? `Jobsheet ${ord.nomorOrder}: ${newCatatan}` : `Jobsheet Makloon ${ord.nomorOrder} (${ord.namaPelanggan})`;
      let finalMutId = '';
      let nextTargetStok = targetItem.stok;

      if (oldMut && oldMut.barangId === targetItem.id) {
        const oldQty = Number(oldMut.jumlah) || 0;
        const deltaKeluar = Math.round((newJumlahKg - oldQty) * 100) / 100;
        nextTargetStok = Math.round((targetItem.stok - deltaKeluar) * 100) / 100;
        if (nextTargetStok < 0) {
          throw new Error(`Stok "${targetItem.nama}" tidak mencukupi! Sisa saat ini ${targetItem.stok} ${targetItem.satuan}, kurang ${Math.abs(nextTargetStok)} ${targetItem.satuan}.`);
        }
        await tx.inventoryItem.update({
          where: { id: targetItem.id },
          data: { stok: nextTargetStok, nilaiPersediaan: nextTargetStok * targetItem.hargaBeli },
        });
        await tx.inventoryMutasi.update({
          where: { id: oldMut.id },
          data: {
            tanggal: todayStr,
            jumlah: newJumlahKg,
            satuan: targetItem.satuan,
            refTransaksi: ord.nomorOrder,
            operator: user.namaLengkap,
            catatan: noteLine,
          },
        });
        finalMutId = oldMut.id;
        stokLog = deltaKeluar === 0
          ? `${targetItem.nama}: tetap ${newJumlahKg} ${targetItem.satuan}`
          : `${targetItem.nama}: ${oldQty} → ${newJumlahKg} ${targetItem.satuan} (stok sisa ${nextTargetStok})`;
        msg = `Estimasi kain "${targetItem.nama}" diperbarui (${oldQty} → ${newJumlahKg} ${targetItem.satuan}). Stok sisa: ${nextTargetStok} ${targetItem.satuan}.`;
      } else {
        if (oldMut) {
          const oldItem = await tx.inventoryItem.findUnique({ where: { id: oldMut.barangId } });
          if (oldItem) {
            const restoredOld = Math.round((oldItem.stok + (Number(oldMut.jumlah) || 0)) * 100) / 100;
            await tx.inventoryItem.update({
              where: { id: oldItem.id },
              data: { stok: restoredOld, nilaiPersediaan: restoredOld * oldItem.hargaBeli },
            });
          }
        }

        nextTargetStok = Math.round((targetItem.stok - newJumlahKg) * 100) / 100;
        if (nextTargetStok < 0) {
          throw new Error(`Stok "${targetItem.nama}" tidak mencukupi! Sisa stok saat ini: ${targetItem.stok} ${targetItem.satuan}.`);
        }
        await tx.inventoryItem.update({
          where: { id: targetItem.id },
          data: { stok: nextTargetStok, nilaiPersediaan: nextTargetStok * targetItem.hargaBeli },
        });

        if (oldMut) {
          await tx.inventoryMutasi.update({
            where: { id: oldMut.id },
            data: {
              tanggal: todayStr,
              barangId: targetItem.id,
              jenis: 'Keluar (Makloon)',
              jumlah: newJumlahKg,
              satuan: targetItem.satuan,
              refTransaksi: ord.nomorOrder,
              operator: user.namaLengkap,
              catatan: noteLine,
            },
          });
          finalMutId = oldMut.id;
        } else {
          finalMutId = `MUT-${compact}-${Math.floor(Math.random() * 10000)}`;
          await tx.inventoryMutasi.create({
            data: {
              id: finalMutId,
              tanggal: todayStr,
              barangId: targetItem.id,
              jenis: 'Keluar (Makloon)',
              jumlah: newJumlahKg,
              satuan: targetItem.satuan,
              refTransaksi: ord.nomorOrder,
              operator: user.namaLengkap,
              catatan: noteLine,
            },
          });
        }
        stokLog = `${targetItem.nama}: ${newJumlahKg} ${targetItem.satuan} (sisa ${nextTargetStok})`;
        msg = `Pemakaian kain "${targetItem.nama}" ${newJumlahKg} ${targetItem.satuan} tercatat & stok gudang terpotong (sisa ${nextTargetStok} ${targetItem.satuan}).`;
      }

      const buyUnit = Math.round(Number(targetItem.hargaBeli) || 0);
      savedRec = {
        orderId: ord.id,
        nomorOrder: ord.nomorOrder,
        barangId: targetItem.id,
        kodeBarang: targetItem.kode,
        namaBarang: targetItem.nama,
        satuan: targetItem.satuan || 'Kg',
        jumlahKg: newJumlahKg,
        mutasiId: finalMutId,
        hargaBeliUnit: buyUnit,
        modalTotal: Math.round(newJumlahKg * buyUnit),
        catatan: newCatatan,
        updatedAt: nowStr,
        updatedBy: user.namaLengkap,
      };
      map[ord.id] = savedRec;

      if (ord.sumberPesanan !== 'Bahan Artees') {
        await tx.order.update({ where: { id: ord.id }, data: { sumberPesanan: 'Bahan Artees' } });
      }
    }

    const nextJson = JSON.stringify(map);
    await tx.appSetting.upsert({
      where: { key: 'WORKSHEET_MAKLOON_KAIN_JSON' },
      update: { value: nextJson },
      create: { key: 'WORKSHEET_MAKLOON_KAIN_JSON', value: nextJson },
    });

    return { ord, savedRec, msg, stokLog };
  });

  await Promise.all([
    bumpSyncDomains(['inventory', 'stage', 'order', 'finance', 'dashboard']),
    logGasActivity(
      user.userId,
      user.username,
      'Pemakaian Kain Makloon',
      'Produksi',
      txRes.ord.id,
      '-',
      `${newJumlahKg} Kg`,
      txRes.stokLog || txRes.msg
    ),
  ]);

  const safeUsage = sanitizeMakloonKainUsageForRole(txRes.savedRec, isOwnerRole(user.role));
  const publicUsage = sanitizeMakloonKainUsageForRole(txRes.savedRec, false);
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_MAKLOON_KAIN_PATCH',
    orderId: txRes.ord.id,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId: txRes.ord.id, makloonKain: publicUsage },
  });

  return {
    success: true,
    message: txRes.msg,
    usage: safeUsage,
    kainList: await getMakloonKainCatalog(isOwnerRole(user.role)),
  };
}

export const READY_JERSEY_CATEGORY = 'Jersey Ready';
export const READY_JERSEY_META_KEY = 'READY_JERSEY_META_JSON';
export const READY_ORDER_ITEMS_KEY = 'READY_ORDER_ITEMS_JSON';
export const READY_JERSEY_OWN_BRANDS = ['RISEON', 'ARTEES', 'ARTEES STUDIO'] as const;
export const READY_JERSEY_RESELLERS = ['RISEON', 'ARTEES', 'ARTEES STUDIO', 'ARC SPORT', 'PIKNOWPIS', 'LOERUNK'] as const;

export interface ReadyJerseyMeta {
  reseller?: string;
  namaModel: string;
  bahan: string;
  ukuran: string;
  warna: string;
  modelLengan: string;
  hargaJual: number;
  fotoDepan: string;
  fotoHash?: string;
  groupKey?: string;
  catatan: string;
}

/** Compute deterministic 16-char SHA-256 fingerprint from base64 image data. */
export function computeReadyFotoSha256(rawDataUrlOrB64?: string | null): string {
  const raw = String(rawDataUrlOrB64 || '').trim();
  if (!raw) return '';
  const b64Part = (raw.includes('base64,') ? raw.split('base64,')[1] : raw).replace(/\s+/g, '');
  if (!b64Part || b64Part.length < 32) return '';
  try {
    const buf = Buffer.from(b64Part, 'base64');
    if (!buf.length) return '';
    return createHash('sha256').update(buf).digest('hex').slice(0, 16);
  } catch {
    return '';
  }
}

/** Check whether a Ready Jersey brand belongs to Artees' own internal brands (not external reseller). */
export function isOwnReadyJerseyBrand(reseller?: string | null): boolean {
  const norm = String(reseller || '').trim().toUpperCase();
  return (READY_JERSEY_OWN_BRANDS as readonly string[]).includes(norm);
}

/** Resolve & normalize reseller/brand tag with auto-detection for legacy items. */
export function resolveReadyJerseyReseller(
  resellerRaw?: string | null,
  namaModel?: string | null,
  kodeBarang?: string | null,
  catatan?: string | null
): string {
  const explicit = String(resellerRaw || '').trim();
  const haystack = `${explicit} ${namaModel || ''} ${kodeBarang || ''} ${catatan || ''}`.toUpperCase();
  if (explicit) {
    if (haystack.includes('ARTEES STUDIO')) return 'ARTEES STUDIO';
    if (haystack.includes('ARC')) return 'ARC SPORT';
    if (haystack.includes('PIKNOW')) return 'PIKNOWPIS';
    if (haystack.includes('LOERUNK')) return 'LOERUNK';
    if (haystack.includes('RISEON')) return 'RISEON';
    if (haystack.includes('ARTEES')) return 'ARTEES';
    return explicit.toUpperCase();
  }
  if (haystack.includes('ARTEES STUDIO')) return 'ARTEES STUDIO';
  if (haystack.includes('ARC')) return 'ARC SPORT';
  if (haystack.includes('PIKNOW')) return 'PIKNOWPIS';
  if (haystack.includes('LOERUNK')) return 'LOERUNK';
  if (haystack.includes('RISEON')) return 'RISEON';
  return 'ARTEES';
}

export async function getReadyJerseyStockCatalog(canSeeModal: boolean) {
  const [rows, metaMap] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: { kategori: READY_JERSEY_CATEGORY, NOT: { status: 'Dihapus' } },
      orderBy: { id: 'desc' },
    }),
    getSettingJson<Record<string, ReadyJerseyMeta>>(READY_JERSEY_META_KEY, {}),
  ]);

  // Auto-backfill fotoHash once for existing items with photos so duplicate detection & grouping work accurately.
  const missingHashKeys = rows
    .filter((r) => {
      const m = metaMap[r.id];
      return Boolean(m?.fotoDepan) && !m?.fotoHash;
    })
    .map((r) => `RDY_IMG_${r.id}`);
  if (missingHashKeys.length > 0) {
    const imgRows = await prisma.appSetting.findMany({
      where: { key: { in: missingHashKeys } },
    });
    let changed = false;
    for (const ir of imgRows) {
      const itemId = ir.key.replace(/^RDY_IMG_/, '');
      let val = ir.value || '';
      try {
        if (val.startsWith('"')) val = JSON.parse(val);
      } catch {
        // keep raw value
      }
      const h = computeReadyFotoSha256(val);
      if (h && metaMap[itemId]) {
        metaMap[itemId].fotoHash = h;
        changed = true;
      }
    }
    if (changed) {
      await setSettingJson(READY_JERSEY_META_KEY, metaMap);
    }
  }

  return rows.map((r) => {
    const m: Partial<ReadyJerseyMeta> = metaMap[r.id] || {};
    const stokPcs = Math.max(0, Math.round(Number(r.stok) || 0));
    const hargaBeli = canSeeModal ? Math.round(Number(r.hargaBeli) || 0) : 0;
    const hargaJual = Math.round(Number(m.hargaJual) || 0);
    const stockStatus = stokPcs <= 0 ? 'Habis' : stokPcs <= 3 ? 'Menipis' : 'Aman';
    const namaModel = String(m.namaModel || r.nama || '-');
    const catatan = String(m.catatan || '');
    const reseller = resolveReadyJerseyReseller(m.reseller, namaModel, r.kode, catatan);
    const isOwnBrand = isOwnReadyJerseyBrand(reseller);
    return {
      barangId: r.id,
      kodeBarang: r.kode,
      reseller,
      isOwnBrand,
      namaModel,
      bahan: String(m.bahan || 'Milano'),
      ukuran: String(m.ukuran || 'L (Dewasa)'),
      warna: String(m.warna || 'Custom'),
      modelLengan: String(m.modelLengan || 'Pendek'),
      stokPcs,
      hargaBeli,
      hargaJual,
      nilaiModal: canSeeModal ? Math.round(stokPcs * hargaBeli) : 0,
      potensiOmzet: isOwnBrand ? Math.round(stokPcs * hargaJual) : 0,
      stockStatus,
      fotoDepan: String(m.fotoDepan || ''),
      fotoHash: String(m.fotoHash || ''),
      groupKey: String(m.groupKey || ''),
      catatan,
      hideModal: !canSeeModal,
      hidePrices: false,
    };
  });
}

export async function handleGetReadyJerseyStock(_param?: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeModal = isOwnerRole(user.role);
  const [items, mutRows] = await Promise.all([
    getReadyJerseyStockCatalog(canSeeModal),
    prisma.inventoryMutasi.findMany({
      where: { barangId: { startsWith: 'RDY-' } },
      orderBy: { id: 'desc' },
      take: 100,
    }),
  ]);

  const itemMap: Record<string, any> = {};
  const resellerMap: Record<string, { reseller: string; isOwnBrand: boolean; skuCount: number; totalPcs: number; habisCount: number; menipisCount: number; nilaiModal: number }> = {};
  for (const rName of READY_JERSEY_RESELLERS) {
    resellerMap[rName] = { reseller: rName, isOwnBrand: isOwnReadyJerseyBrand(rName), skuCount: 0, totalPcs: 0, habisCount: 0, menipisCount: 0, nilaiModal: 0 };
  }

  let totalPcsReady = 0;
  let ownPcsReady = 0;
  let resellerPcsReady = 0;
  let lowStockCount = 0;
  let habisCount = 0;
  let totalNilaiModal = 0;
  let totalPotensiOmzet = 0;

  for (const it of items) {
    itemMap[it.barangId] = it;
    totalPcsReady += it.stokPcs;
    if (it.isOwnBrand) {
      ownPcsReady += it.stokPcs;
      totalNilaiModal += it.nilaiModal;
      totalPotensiOmzet += it.potensiOmzet;
    } else {
      resellerPcsReady += it.stokPcs;
    }
    if (it.stokPcs <= 0) habisCount++;
    if (it.stokPcs <= 3) lowStockCount++;

    const rKey = it.reseller || 'ARTEES';
    if (!resellerMap[rKey]) {
      resellerMap[rKey] = { reseller: rKey, isOwnBrand: isOwnReadyJerseyBrand(rKey), skuCount: 0, totalPcs: 0, habisCount: 0, menipisCount: 0, nilaiModal: 0 };
    }
    resellerMap[rKey].skuCount++;
    resellerMap[rKey].totalPcs += it.stokPcs;
    if (it.stokPcs <= 0) resellerMap[rKey].habisCount++;
    else if (it.stokPcs <= 3) resellerMap[rKey].menipisCount++;
    resellerMap[rKey].nilaiModal += it.nilaiModal;
  }

  let totalTerjualPcs = 0;
  let ownTerjualPcs = 0;
  let resellerTerjualPcs = 0;
  const mutasiHistory = mutRows.map((mr) => {
    const info = itemMap[mr.barangId] || {};
    const jLow = String(mr.jenis || '').toLowerCase();
    const isMasuk = jLow.includes('masuk');
    const qtyNum = Math.round(Number(mr.jumlah) || 0);
    if (jLow.includes('order ready')) {
      totalTerjualPcs += qtyNum;
      if (info.isOwnBrand !== false) ownTerjualPcs += qtyNum;
      else resellerTerjualPcs += qtyNum;
    }
    return {
      mutasiId: mr.id,
      tanggal: String(mr.tanggal || '-').slice(0, 10),
      barangId: mr.barangId,
      kodeBarang: info.kodeBarang || mr.barangId,
      reseller: info.reseller || 'ARTEES',
      isOwnBrand: info.isOwnBrand !== false,
      namaModel: info.namaModel ? `${info.namaModel} (${info.ukuran})` : mr.barangId,
      jenis: mr.jenis,
      isMasuk,
      jumlah: qtyNum,
      satuan: mr.satuan || 'Pcs',
      refTransaksi: mr.refTransaksi || '-',
      operator: mr.operator || '-',
      catatan: mr.catatan || '-',
    };
  });

  const resellerBreakdown = Object.values(resellerMap).map((rb) => ({
    ...rb,
    nilaiModal: canSeeModal ? Math.round(rb.nilaiModal) : 0,
  }));

  return {
    hideModal: !canSeeModal,
    hidePrices: !canSeeModal,
    resellerBreakdown,
    kpi: {
      totalVarian: items.length,
      totalPcsReady,
      ownPcsReady,
      resellerPcsReady,
      lowStockCount,
      habisCount,
      totalNilaiModal: canSeeModal ? Math.round(totalNilaiModal) : 0,
      totalPotensiOmzet: Math.round(totalPotensiOmzet),
      totalTerjualPcs,
      ownTerjualPcs,
      resellerTerjualPcs,
    },
    items,
    mutasiHistory,
  };
}

export async function handleSaveReadyJerseyItem(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengelola Stok Jersey Ready.');
  }

  const namaModel = String(payload?.namaModel || '').trim();
  const ukuran = String(payload?.ukuran || 'L (Dewasa)').trim() || 'L (Dewasa)';
  const bahan = String(payload?.bahan || 'Milano').trim() || 'Milano';
  const warna = String(payload?.warna || 'Custom').trim() || 'Custom';
  const modelLengan = String(payload?.modelLengan || 'Pendek').trim() || 'Pendek';
  const isOwner = isOwnerRole(user.role);
  const hargaBeli = isOwner ? Math.max(0, Math.round(parseFloat(payload?.hargaBeli) || 0)) : 0;
  const hargaJual = Math.max(0, Math.round(parseFloat(payload?.hargaJual) || 0));
  const stokInput = Math.max(0, Math.round(parseFloat(payload?.stokPcs) || 0));
  const catatan = String(payload?.catatan || '').trim();
  if (!namaModel) throw new Error('Nama Model Jersey wajib diisi.');

  const compact = formatWibCompactDate();
  const nowStr = formatWibDateOnly();
  const editId = String(payload?.barangId || '').trim();
  const itemId = editId || `RDY-${compact}-${makeRand3()}`;
  const kode = String(payload?.kodeBarang || '').trim() || `RDY-${itemId.slice(-4)}`;
  const reseller = resolveReadyJerseyReseller(payload?.reseller, namaModel, kode, catatan);

  const metaMap = await getSettingJson<Record<string, ReadyJerseyMeta>>(READY_JERSEY_META_KEY, {});
  let fotoDepanUrl = String(metaMap[itemId]?.fotoDepan || '');
  let fotoHash = String(metaMap[itemId]?.fotoHash || '');
  let groupKey = String(payload?.groupKey || metaMap[itemId]?.groupKey || '').trim();

  const rawFotoInput = String(payload?.fotoDepanBase64 || '').trim();
  const rawFoto = rawFotoInput && !payload?.removeFoto
    ? validateAndNormalizeDataUri(rawFotoInput, 'RASTER_IMAGE_ONLY').dataUri
    : '';
  const copyFotoFromId = String(payload?.copyFotoFromBarangId || '').trim();
  if (payload?.removeFoto) {
    await prisma.appSetting.deleteMany({ where: { key: `RDY_IMG_${itemId}` } });
    fotoDepanUrl = '';
    fotoHash = '';
  } else if (rawFoto.startsWith('data:')) {
    await setSettingJson(`RDY_IMG_${itemId}`, rawFoto);
    fotoDepanUrl = `/api/media?type=readyJersey&id=${encodeURIComponent(itemId)}&v=${Date.now()}`;
    fotoHash = computeReadyFotoSha256(rawFoto);
  } else if (!editId && !fotoDepanUrl && copyFotoFromId) {
    const srcImg = await prisma.appSetting.findUnique({ where: { key: `RDY_IMG_${copyFotoFromId}` } });
    if (srcImg?.value) {
      await prisma.appSetting.upsert({
        where: { key: `RDY_IMG_${itemId}` },
        update: { value: srcImg.value },
        create: { key: `RDY_IMG_${itemId}`, value: srcImg.value },
      });
      fotoDepanUrl = `/api/media?type=readyJersey&id=${encodeURIComponent(itemId)}&v=${Date.now()}`;
      let rawSrc = srcImg.value;
      try {
        if (rawSrc.startsWith('"')) rawSrc = JSON.parse(rawSrc);
      } catch {
        // keep raw
      }
      fotoHash = computeReadyFotoSha256(rawSrc) || String(metaMap[copyFotoFromId]?.fotoHash || '');
    } else if (metaMap[copyFotoFromId]?.fotoDepan) {
      fotoDepanUrl = String(metaMap[copyFotoFromId].fotoDepan);
      fotoHash = String(metaMap[copyFotoFromId].fotoHash || '');
    }
    if (!groupKey && metaMap[copyFotoFromId]?.groupKey) {
      groupKey = String(metaMap[copyFotoFromId].groupKey);
    }
  }

  const existing = editId ? await prisma.inventoryItem.findUnique({ where: { id: editId } }) : null;
  const effectiveHargaBeli = isOwner
    ? hargaBeli
    : (existing ? Math.max(0, Math.round(Number(existing.hargaBeli) || 0)) : 0);
  const finalStok = existing ? Math.max(0, Math.round(Number(existing.stok) || 0)) : stokInput;
  const nextStatus = finalStok <= 0 ? 'Habis' : finalStok <= 3 ? 'Menipis' : 'Aman';
  const displayName = `${namaModel} (${ukuran})`;

  if (existing) {
    await prisma.inventoryItem.update({
      where: { id: existing.id },
      data: {
        kode,
        nama: displayName,
        kategori: READY_JERSEY_CATEGORY,
        satuan: 'Pcs',
        hargaBeli: effectiveHargaBeli,
        nilaiPersediaan: Math.round(finalStok * effectiveHargaBeli),
        status: nextStatus,
      },
    });
  } else {
    await prisma.inventoryItem.create({
      data: {
        id: itemId,
        kode,
        nama: displayName,
        kategori: READY_JERSEY_CATEGORY,
        satuan: 'Pcs',
        stok: finalStok,
        hargaBeli: effectiveHargaBeli,
        nilaiPersediaan: Math.round(finalStok * effectiveHargaBeli),
        status: nextStatus,
      },
    });
    if (finalStok > 0) {
      await prisma.inventoryMutasi.create({
        data: {
          tanggal: nowStr,
          barangId: itemId,
          jenis: 'Masuk (Stok Ready Baru)',
          jumlah: finalStok,
          satuan: 'Pcs',
          refTransaksi: kode,
          operator: user.namaLengkap,
          catatan: catatan || `Input stok awal ${reseller}`,
        },
      });
    }
  }

  metaMap[itemId] = {
    reseller,
    namaModel,
    bahan,
    ukuran,
    warna,
    modelLengan,
    hargaJual,
    fotoDepan: fotoDepanUrl,
    fotoHash,
    groupKey,
    catatan,
  };
  await setSettingJson(READY_JERSEY_META_KEY, metaMap);
  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(
      user.userId,
      user.username,
      existing ? 'Edit Stok Jersey Ready' : 'Tambah Stok Jersey Ready',
      'Inventory',
      itemId,
      existing ? existing.nama : '-',
      `[${reseller}] ${displayName} (${finalStok} Pcs)`,
      isOwner ? `HPP Rp ${effectiveHargaBeli} • Jual Rp ${hargaJual}` : `Jual Rp ${hargaJual}`
    ),
  ]);

  return {
    success: true,
    message: existing
      ? `Data Jersey Ready "${displayName}" (${reseller}) berhasil diperbarui!`
      : `Jersey Ready "${displayName}" (${reseller} • ${finalStok} Pcs) ditambahkan ke gudang!`,
    barangId: itemId,
  };
}

/** Batch multi-size creation for Ready Jersey Stock (1 photo/model -> N size SKUs). */
export async function handleSaveReadyJerseyBatch(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat menambah Stok Jersey Ready.');
  }

  const namaModel = String(payload?.namaModel || '').trim();
  const kodePrefix = String(payload?.kodePrefix || '').trim().toUpperCase();
  const bahan = String(payload?.bahan || 'Milano').trim() || 'Milano';
  const warna = String(payload?.warna || 'Custom').trim() || 'Custom';
  const modelLengan = String(payload?.modelLengan || 'Pendek').trim() || 'Pendek';
  const isOwner = isOwnerRole(user.role);
  const hargaBeli = isOwner ? Math.max(0, Math.round(parseFloat(payload?.hargaBeli) || 0)) : 0;
  const hargaJual = Math.max(0, Math.round(parseFloat(payload?.hargaJual) || 0));
  const catatan = String(payload?.catatan || '').trim();
  const reseller = resolveReadyJerseyReseller(payload?.reseller, namaModel, kodePrefix, catatan);
  if (!namaModel) throw new Error('Nama Model Jersey wajib diisi.');

  const rawVariants = Array.isArray(payload?.variants) ? payload.variants : [];
  const cleanVariants = rawVariants
    .map((v: any) => ({
      ukuran: String(v?.ukuran || '').trim(),
      stokPcs: Math.max(0, Math.round(parseFloat(v?.stokPcs) || 0)),
      kodeBarang: String(v?.kodeBarang || '').trim().toUpperCase(),
    }))
    .filter((v: { ukuran: string }) => v.ukuran.length > 0);

  if (cleanVariants.length === 0) {
    throw new Error('Pilih minimal 1 ukuran jersey untuk dibuat.');
  }

  const rawFotoInput = String(payload?.fotoDepanBase64 || '').trim();
  const rawFoto = rawFotoInput ? validateAndNormalizeDataUri(rawFotoInput, 'RASTER_IMAGE_ONLY').dataUri : '';
  const compact = formatWibCompactDate();
  const nowStr = formatWibDateOnly();
  const metaMap = await getSettingJson<Record<string, ReadyJerseyMeta>>(READY_JERSEY_META_KEY, {});
  const mediaVersion = Date.now();
  const batchTag = makeRand3();
  const fotoHash = computeReadyFotoSha256(rawFoto);
  const batchGroupKey = String(payload?.mergeGroupKey || '').trim() || `GRP-${compact}-${batchTag}`;
  const createdItems: Array<{ barangId: string; kode: string; ukuran: string; stokPcs: number }> = [];

  for (let idx = 0; idx < cleanVariants.length; idx++) {
    const v = cleanVariants[idx];
    const itemId = `RDY-${compact}-${batchTag}${idx}`;
    const ukUp = v.ukuran.toUpperCase();
    const sizeSlugRaw = ukUp.includes('ANAK')
      ? (ukUp.startsWith('ANAK')
          ? `ANAK${(ukUp.match(/\d+/) || [''])[0]}`
          : `${ukUp.split(' ')[0].replace(/[^A-Z0-9]/g, '')}ANAK`)
      : ukUp.split(' ')[0].replace(/[^A-Z0-9]/g, '');
    const sizeSlug = sizeSlugRaw.slice(0, 8) || `V${idx + 1}`;
    const autoKode = kodePrefix ? `${kodePrefix}-${sizeSlug}` : `RDY-${batchTag}-${sizeSlug}`;
    const kode = v.kodeBarang || autoKode;
    let fotoDepanUrl = '';
    if (rawFoto.startsWith('data:')) {
      await setSettingJson(`RDY_IMG_${itemId}`, rawFoto);
      fotoDepanUrl = `/api/media?type=readyJersey&id=${encodeURIComponent(itemId)}&v=${mediaVersion}`;
    }
    createdItems.push({ barangId: itemId, kode, ukuran: v.ukuran, stokPcs: v.stokPcs });
    metaMap[itemId] = {
      reseller,
      namaModel,
      bahan,
      ukuran: v.ukuran,
      warna,
      modelLengan,
      hargaJual,
      fotoDepan: fotoDepanUrl,
      fotoHash,
      groupKey: batchGroupKey,
      catatan,
    };
  }

  await prisma.$transaction(async (tx) => {
    for (const c of createdItems) {
      const nextStatus = c.stokPcs <= 0 ? 'Habis' : c.stokPcs <= 3 ? 'Menipis' : 'Aman';
      const displayName = `${namaModel} (${c.ukuran})`;
      await tx.inventoryItem.create({
        data: {
          id: c.barangId,
          kode: c.kode,
          nama: displayName,
          kategori: READY_JERSEY_CATEGORY,
          satuan: 'Pcs',
          stok: c.stokPcs,
          hargaBeli,
          nilaiPersediaan: Math.round(c.stokPcs * hargaBeli),
          status: nextStatus,
        },
      });
      if (c.stokPcs > 0) {
        await tx.inventoryMutasi.create({
          data: {
            tanggal: nowStr,
            barangId: c.barangId,
            jenis: 'Masuk (Stok Ready Baru)',
            jumlah: c.stokPcs,
            satuan: 'Pcs',
            refTransaksi: c.kode,
            operator: user.namaLengkap,
            catatan: catatan || `Input massal ${reseller} (${c.ukuran})`,
          },
        });
      }
    }
  });

  await setSettingJson(READY_JERSEY_META_KEY, metaMap);
  const totalPcs = createdItems.reduce((acc, x) => acc + x.stokPcs, 0);
  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(
      user.userId,
      user.username,
      'Tambah Stok Jersey Massal',
      'Inventory',
      createdItems[0]?.barangId || compact,
      '-',
      `[${reseller}] ${namaModel} • ${createdItems.length} size (${totalPcs} Pcs)`,
      createdItems.map((c) => `${c.ukuran}:${c.stokPcs}`).join(', ')
    ),
  ]);

  return {
    success: true,
    createdCount: createdItems.length,
    totalPcs,
    groupKey: batchGroupKey,
    fotoHash,
    message: `Berhasil membuat ${createdItems.length} ukuran "${namaModel}" (${reseller}) — total ${totalPcs} Pcs!`,
  };
}

/**
 * Analyze uploaded jersey product photo:
 * 1) Compute SHA-256 fingerprint to detect matching existing Ready Stock articles (zero false merges on similar names).
 * 2) Use Gemini Vision (when configured) to suggest Reseller brand, Model, Motif Code, Sleeve, and Color.
 */
export async function handleAnalyzeReadyJerseyPhoto(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat memindai foto Stok Jersey Ready.');
  }

  const rawData = String(payload?.base64Data || '').trim();
  if (!rawData) throw new Error('Data gambar wajib dikirim.');

  const validated = validateAndNormalizeDataUri(rawData, 'RASTER_IMAGE_ONLY', {
    mimeHint: payload?.mimeType || 'image/jpeg',
  });
  const mimeType = validated.mime;
  const pureBase64 = validated.dataUri.split(',')[1] || '';

  const canSeeModal = isOwnerRole(user.role);
  const fotoHash = computeReadyFotoSha256(pureBase64);
  const catalog = await getReadyJerseyStockCatalog(canSeeModal);
  const matches = fotoHash ? catalog.filter((it) => it.fotoHash && it.fotoHash === fotoHash) : [];

  // Only return duplicateArticle with safe fields (no hargaBeli if non-Owner)
  let duplicateArticle: any = null;
  if (matches.length > 0) {
    const lead = matches[0];
    duplicateArticle = {
      barangId: lead.barangId,
      groupKey: lead.groupKey || '',
      reseller: lead.reseller,
      namaModel: lead.namaModel,
      kodeBarang: lead.kodeBarang,
      bahan: lead.bahan,
      modelLengan: lead.modelLengan,
      warna: lead.warna,
      hargaBeli: lead.hargaBeli,
      hargaJual: lead.hargaJual,
      catatan: lead.catatan,
      fotoDepan: lead.fotoDepan,
      totalPcs: matches.reduce((acc, x) => acc + (Number(x.stokPcs) || 0), 0),
      sizes: matches.map((m) => ({
        barangId: m.barangId,
        ukuran: m.ukuran,
        stokPcs: m.stokPcs,
        kodeBarang: m.kodeBarang,
      })),
    };
  }

  // Collect known models from catalog & master pricelist so AI aligns cleanly with existing store naming.
  const pricelistModels = await prisma.pricelistRule.findMany({
    select: { namaModel: true },
    distinct: ['namaModel'],
    take: 40,
  });
  const knownModels = Array.from(
    new Set([
      ...pricelistModels.map((p) => String(p.namaModel || '').trim()).filter(Boolean),
      ...catalog.map((c) => String(c.namaModel || '').trim()).filter(Boolean),
    ])
  ).slice(0, 40);

  const systemPrompt = [
    'Anda asisten katalog produk jersey konveksi ARTEES.',
    'Analisis foto jersey dan keluarkan HANYA JSON valid tanpa markdown/teks lain.',
    `Brand Reseller resmi yang tersedia: ${READY_JERSEY_RESELLERS.join(', ')}.`,
    `Referensi Nama Model yang ada di toko: ${knownModels.join(' | ')}.`,
    'Format JSON wajib:',
    '{"reseller":"","namaModel":"","kodeMotif":"","modelLengan":"Pendek|Panjang","warna":"","confidenceNote":""}',
    'Aturan:',
    '- reseller: baca logo/tulisan pada dada/leher baju jika terlihat (RISEON, ARC SPORT, PIKNOWPIS, LOERUNK, ARTEES). Jika tidak terbaca pasti, isi "".',
    '- namaModel: pilih yang paling cocok dari daftar Nama Model toko jika sesuai (cek kerah TurtleNeck/Oneck, fullprint, cewe/cowo), atau buat nama model deskriptif singkat.',
    '- kodeMotif: buat kode motif singkat huruf kapital 2-3 kata berdasarkan motif/corak atau teks di gambar (contoh: RED RIPPLE, DAISY BLACK, PSG BLUE, EAGLE GOLD).',
    '- modelLengan: "Panjang" atau "Pendek".',
    '- warna: warna dominan singkat dalam Bahasa Indonesia.',
    '- confidenceNote: penjelasan 1 kalimat singkat hal apa yang terbaca dari foto.',
  ].join('\n');

  const aiRes = await callAiProvider({
    userId: user.userId,
    userRole: user.role,
    mode: 'jstock_vision',
    systemPrompt,
    userMessage: 'Identifikasi brand reseller, model jersey, kode motif, panjang lengan, dan warna dominan dari foto jersey ini dalam JSON.',
    imageBase64: pureBase64,
    imageMime: mimeType,
  });

  let aiSuggestion: {
    reseller: string;
    namaModel: string;
    kodeMotif: string;
    modelLengan: string;
    warna: string;
    confidenceNote: string;
  } | null = null;

  if (aiRes.ok && aiRes.reply) {
    const cleaned = aiRes.reply
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        const rawReseller = String(parsed.reseller || '').trim();
        aiSuggestion = {
          reseller: rawReseller ? resolveReadyJerseyReseller(rawReseller, parsed.namaModel, parsed.kodeMotif) : '',
          namaModel: String(parsed.namaModel || '').trim(),
          kodeMotif: String(parsed.kodeMotif || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9\s-]/g, '')
            .slice(0, 28),
          modelLengan: String(parsed.modelLengan || '').toLowerCase().includes('panjang') ? 'Panjang' : 'Pendek',
          warna: String(parsed.warna || '').trim(),
          confidenceNote: String(parsed.confidenceNote || '').trim(),
        };
      } catch {
        // ignore unparseable AI JSON cleanly
      }
    }
  }

  return {
    fotoHash,
    duplicateArticle,
    aiAvailable: Boolean(aiSuggestion),
    aiError: aiRes.ok ? '' : aiRes.reply,
    aiSuggestion,
  };
}

export async function handleAdjustReadyJerseyStock(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah Stok Jersey Ready.');
  }
  const barangId = String(payload?.barangId || '').trim();
  const mode = String(payload?.jenis || 'Masuk').trim();
  const qty = Math.max(0, Math.round(parseFloat(payload?.jumlah) || 0));
  const catatan = String(payload?.catatan || '').trim() || 'Penyesuaian stok jersey ready';
  if (!barangId) throw new Error('ID Jersey Ready tidak valid.');
  if (mode !== 'Set' && qty <= 0) throw new Error('Jumlah penyesuaian harus > 0 Pcs.');

  const item = await prisma.inventoryItem.findUnique({ where: { id: barangId } });
  if (!item || item.kategori !== READY_JERSEY_CATEGORY || item.status === 'Dihapus') {
    throw new Error('Stok Jersey Ready tidak ditemukan.');
  }

  const oldStok = Math.max(0, Math.round(Number(item.stok) || 0));
  let newStok = oldStok;
  let mutJenis = 'Masuk (Tambah Stok Ready)';
  let mutQty = qty;

  if (mode === 'Keluar') {
    if (qty > oldStok) throw new Error(`Stok "${item.nama}" hanya ${oldStok} Pcs, tidak cukup dikurangi ${qty} Pcs.`);
    newStok = oldStok - qty;
    mutJenis = 'Keluar (Koreksi Manual)';
  } else if (mode === 'Set') {
    newStok = qty;
    const diff = newStok - oldStok;
    mutJenis = diff >= 0 ? 'Masuk (Opname Fisik)' : 'Keluar (Opname Fisik)';
    mutQty = Math.abs(diff);
  } else {
    newStok = oldStok + qty;
  }

  const nextStatus = newStok <= 0 ? 'Habis' : newStok <= 3 ? 'Menipis' : 'Aman';
  const nowStr = formatWibDateOnly();

  await prisma.$transaction([
    prisma.inventoryItem.update({
      where: { id: barangId },
      data: {
        stok: newStok,
        nilaiPersediaan: Math.round(newStok * (Number(item.hargaBeli) || 0)),
        status: nextStatus,
      },
    }),
    ...(mutQty > 0
      ? [
        prisma.inventoryMutasi.create({
          data: {
            tanggal: nowStr,
            barangId,
            jenis: mutJenis,
            jumlah: mutQty,
            satuan: 'Pcs',
            refTransaksi: item.kode,
            operator: user.namaLengkap,
            catatan,
          },
        }),
      ]
      : []),
  ]);

  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(
      user.userId,
      user.username,
      'Penyesuaian Stok Jersey Ready',
      'Inventory',
      barangId,
      `${oldStok} Pcs`,
      `${newStok} Pcs`,
      catatan
    ),
  ]);

  return {
    success: true,
    message: `Stok "${item.nama}" diperbarui: ${oldStok} → ${newStok} Pcs.`,
    newStok,
  };
}

export async function handleDeleteReadyJerseyItem(barangId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const item = await prisma.inventoryItem.findUnique({ where: { id: barangId } });
  if (!item || item.kategori !== READY_JERSEY_CATEGORY) throw new Error('Stok Jersey Ready tidak ditemukan.');

  await prisma.inventoryItem.update({
    where: { id: barangId },
    data: { status: 'Dihapus' },
  });
  await prisma.appSetting.deleteMany({ where: { key: `RDY_IMG_${barangId}` } });
  const metaMap = await getSettingJson<Record<string, ReadyJerseyMeta>>(READY_JERSEY_META_KEY, {});
  if (metaMap[barangId]) {
    delete metaMap[barangId];
    await setSettingJson(READY_JERSEY_META_KEY, metaMap);
  }
  await Promise.all([
    bumpSyncDomains(['inventory', 'order']),
    logGasActivity(user.userId, user.username, 'Hapus Stok Jersey Ready', 'Inventory', barangId, item.nama, 'Dihapus', 'Hapus varian ready stock'),
  ]);
  return { success: true, message: `Stok Jersey Ready "${item.nama}" berhasil dihapus.` };
}
