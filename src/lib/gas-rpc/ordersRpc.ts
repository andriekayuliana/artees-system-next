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
} from './context';
import {
  buildItemUnitStates,
  buildSafeWorksheetOrderSnapshot,
  DesainFlagMeta,
  resolveReadyStockIdForWorksheetItem,
} from './productionRpc';
import {
  getMakloonKainCatalog,
  sanitizeMakloonKainUsageForRole,
  MakloonKainUsageRecord,
  READY_JERSEY_CATEGORY,
  READY_JERSEY_META_KEY,
  READY_ORDER_ITEMS_KEY,
  ReadyJerseyMeta,
} from './inventoryRpc';
import { bumpSyncDomains } from './context';
import { publishRealtimeEvent } from '@/lib/realtime/ablyServer';
import {
  getOrderItemPhotoMetaMap,
  getOrderPaymentBuktiMetaMap,
  getReturPhotoMetaMap,
  parseMediaRefFromUrl,
  dehydrateRawPhotoValue,
  withServerMicroCache,
} from './mediaCache';
import { sanitizeAndValidateMediaInput, validateAndNormalizeDataUri } from '@/lib/mediaSecurity';

function extractSuratJalanColors(text: string): string {
  const s = String(text || '').toLowerCase();
  const colors = ['hitam', 'putih', 'merah', 'biru', 'navy', 'kuning', 'hijau', 'abu', 'orange', 'ungu', 'pink', 'maroon', 'coklat', 'cream', 'tosca'];
  const found = colors.filter((c) => s.includes(c));
  return found.length > 0 ? found.map((c) => c.charAt(0).toUpperCase() + c.slice(1)).join(', ') : '';
}

function extractItemSizeStr(rawSize: string | null | undefined): string {
  if (!rawSize) return '-';
  const s = String(rawSize).trim();
  if (!s) return '-';
  if (s.startsWith('{') || s.startsWith('[')) {
    try {
      const obj = JSON.parse(s);
      if (Array.isArray(obj)) {
        return obj.map((x: any) => (x.ukuran || x.size || '') + (x.qty ? ':' + x.qty : '')).filter(Boolean).join(', ') || '-';
      }
      const keys = Object.keys(obj);
      if (keys.length > 0) {
        return keys.filter((k) => Number(obj[k]) > 0).map((k) => `${k} (${obj[k]})`).join(', ') || s;
      }
    } catch {
      return s;
    }
  }
  return s;
}

export async function handleGetOrders(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);

  const search = filters?.search ? String(filters.search).toLowerCase().trim() : '';
  const tipeFilter = filters?.tipe ? String(filters.tipe).toLowerCase().trim() : '';
  const statusFilter = filters?.status ? String(filters.status).toLowerCase().trim() : '';
  const statusBayarFilter = canSeeFinance && filters?.statusBayar ? String(filters.statusBayar).toLowerCase().trim() : '';
  const pelangganFilter = filters?.pelanggan ? String(filters.pelanggan).toLowerCase().trim() : '';
  const platformFilter = filters?.platform ? String(filters.platform).toLowerCase().trim() : '';
  const dateFrom = filters?.dateFrom ? String(filters.dateFrom).trim().slice(0, 10) : '';
  const dateTo = filters?.dateTo ? String(filters.dateTo).trim().slice(0, 10) : '';
  const groupByDate = !!filters?.groupByDate;
  const includeOpening = !!filters?.includeOpeningReceivables;

  const cacheKey = `orders:${canSeeFinance ? 'fin' : 'nofin'}:${groupByDate ? 'grp' : 'flat'}:${includeOpening ? 'opn' : 'reg'}:${tipeFilter}:${statusFilter}:${statusBayarFilter}:${pelangganFilter}:${platformFilter}:${dateFrom}:${dateTo}:${search}:${filters?.page || 1}:${filters?.pageSize || 25}`;
  return withServerMicroCache(cacheKey, ['order', 'finance'], 45000, async () => {
    const [allOrders, makloonKainMap] = await Promise.all([
      prisma.order.findMany({
        where: { isDeleted: false },
        select: {
          id: true,
          nomorOrder: true,
          tipeOrder: true,
          tanggalOrder: true,
          namaPelanggan: true,
          nomorWa: true,
          platform: true,
          akunToko: true,
          nomorMarketplace: true,
          sumberPesanan: true,
          jenisPesanan: true,
          totalPcs: true,
          totalTagihan: true,
          totalBayar: true,
          sisaTagihan: true,
          biayaAdminMarketplace: true,
          statusBayar: true,
          statusOrder: true,
          deadline: true,
          catatan: true,
          createdAt: true,
          createdBy: true,
        },
        orderBy: [{ tanggalOrder: 'desc' }, { createdAt: 'desc' }, { nomorOrder: 'desc' }],
      }),
      tipeFilter === 'makloon'
        ? getSettingJson<Record<string, MakloonKainUsageRecord>>('WORKSHEET_MAKLOON_KAIN_JSON', {})
        : Promise.resolve({} as Record<string, MakloonKainUsageRecord>),
    ]);

    const customerSet = new Set<string>();
    const platformSet = new Set<string>();
    const statusSet = new Set<string>();
    const filtered: any[] = [];
    let sumOrders = 0;
    let sumPcs = 0;
    let sumTagihan = 0;
    let sumSisa = 0;

    for (const r of allOrders) {
      if (!includeOpening && isOpeningReceivableOrder(r)) continue;
      const tipeOrder = (r.tipeOrder || '').toLowerCase();
      if (tipeFilter && tipeOrder !== tipeFilter) continue;

      const rawPelanggan = (r.namaPelanggan || '').trim();
      const rawPlatform = (r.platform || '').trim();
      const rawStatus = (r.statusOrder || '').trim();
      if (rawPelanggan) customerSet.add(rawPelanggan);
      if (rawPlatform) platformSet.add(rawPlatform);
      if (rawStatus) statusSet.add(rawStatus);

      const statusOrder = rawStatus.toLowerCase();
      const statusBayarLow = (r.statusBayar || '').trim().toLowerCase();
      const noOrder = (r.nomorOrder || '').toLowerCase();
      const pelanggan = rawPelanggan.toLowerCase();
      const platformLow = rawPlatform.toLowerCase();
      const akun = (r.akunToko || '').toLowerCase();
      const noMp = (r.nomorMarketplace || '').toLowerCase();
      const tglOrd = (r.tanggalOrder || '').trim().slice(0, 10);

      if (statusFilter && statusOrder !== statusFilter) continue;
      if (statusBayarFilter && statusBayarLow !== statusBayarFilter) continue;
      if (pelangganFilter && pelanggan !== pelangganFilter) continue;
      if (platformFilter && platformLow !== platformFilter) continue;
      if (dateFrom && (!tglOrd || tglOrd < dateFrom)) continue;
      if (dateTo && (!tglOrd || tglOrd > dateTo)) continue;

      if (search) {
        const match =
          noOrder.includes(search) ||
          pelanggan.includes(search) ||
          akun.includes(search) ||
          noMp.includes(search);
        if (!match) continue;
      }

      const rowPcs = r.totalPcs || 0;
      const rowTag = canSeeFinance ? (r.totalTagihan || 0) : 0;
      const rowSisa = canSeeFinance ? (r.sisaTagihan || 0) : 0;
      sumOrders++;
      sumPcs += rowPcs;
      sumTagihan += rowTag;
      sumSisa += rowSisa;

      const mpShop = resolvePrivateMarketplaceShop(r);
      const mklKain = tipeFilter === 'makloon' ? sanitizeMakloonKainUsageForRole(makloonKainMap[r.id], false) : null;
      filtered.push({
        orderId: r.id,
        nomorOrder: r.nomorOrder,
        tipeOrder: r.tipeOrder,
        tanggalOrder: r.tanggalOrder,
        namaPelanggan: r.namaPelanggan,
        nomorWa: r.nomorWa || '-',
        platform: r.platform || 'Direct',
        akunToko: r.akunToko || '-',
        nomorMarketplace: r.nomorMarketplace || '-',
        sumberPesanan: r.sumberPesanan || '-',
        jenisPesanan: r.jenisPesanan || 'Full Order',
        isPrivateMarketplace: !!mpShop,
        shopLabel: mpShop ? mpShop.shortLabel : '',
        makloonKain: mklKain,
        biayaAdminMarketplace: canSeeFinance ? (r.biayaAdminMarketplace || 0) : 0,
        totalPcs: rowPcs,
        totalTagihan: rowTag,
        totalBayar: canSeeFinance ? (r.totalBayar || 0) : 0,
        sisaTagihan: rowSisa,
        statusBayar: canSeeFinance ? r.statusBayar : '-',
        statusOrder: r.statusOrder,
        deadline: r.deadline || '-',
        catatan: r.catatan || '-',
        createdAt: r.createdAt || '-',
        createdBy: r.createdBy || '-',
      });
    }

    let page = Math.max(1, filters?.page ? parseInt(filters.page, 10) : 1);
    const pageSize = Math.min(200, Math.max(5, filters?.pageSize ? parseInt(filters.pageSize, 10) : 25));

    if (groupByDate) {
      const groupMap: Record<string, any> = {};
      for (const ord of filtered) {
        const ymd = String(ord.tanggalOrder || '-').trim().slice(0, 10) || '-';
        if (!groupMap[ymd]) {
          groupMap[ymd] = {
            dateYmd: ymd,
            totalOrders: 0,
            totalPcs: 0,
            totalTagihan: 0,
            totalSisa: 0,
            activeCount: 0,
            doneCount: 0,
            unpaidCount: 0,
            platformCounts: {} as Record<string, number>,
            orders: [] as any[],
          };
        }
        const g = groupMap[ymd];
        g.totalOrders++;
        g.totalPcs += ord.totalPcs || 0;
        g.totalTagihan += ord.totalTagihan || 0;
        g.totalSisa += ord.sisaTagihan || 0;
        const stOrd = String(ord.statusOrder || '').toLowerCase();
        if (stOrd === 'selesai' || stOrd === 'terkirim' || stOrd === 'dibatalkan' || stOrd === 'retur') {
          g.doneCount++;
        } else {
          g.activeCount++;
        }
        if (canSeeFinance && String(ord.statusBayar || '').toLowerCase() !== 'lunas' && (ord.sisaTagihan || 0) > 0) {
          g.unpaidCount++;
        }
        const platName = String(ord.platform || 'Direct').trim() || 'Direct';
        g.platformCounts[platName] = (g.platformCounts[platName] || 0) + 1;
        g.orders.push(ord);
      }

      const allGroups = Object.values(groupMap)
        .sort((a: any, b: any) => String(b.dateYmd).localeCompare(String(a.dateYmd)))
        .map((g: any) => ({
          dateYmd: g.dateYmd,
          totalOrders: g.totalOrders,
          totalPcs: g.totalPcs,
          totalTagihan: canSeeFinance ? Math.round(g.totalTagihan) : 0,
          totalSisa: canSeeFinance ? Math.round(g.totalSisa) : 0,
          activeCount: g.activeCount,
          doneCount: g.doneCount,
          unpaidCount: canSeeFinance ? g.unpaidCount : 0,
          platformSummary: Object.keys(g.platformCounts)
            .sort((a, b) => g.platformCounts[b] - g.platformCounts[a])
            .map((p) => ({ platform: p, count: g.platformCounts[p] })),
          orders: g.orders,
        }));

      const totalItems = allGroups.length;
      const totalPages = Math.ceil(totalItems / pageSize) || 1;
      if (page > totalPages) page = totalPages;
      const startIndex = (page - 1) * pageSize;
      const pagedGroups = allGroups.slice(startIndex, startIndex + pageSize);
      const pagedItems = pagedGroups.flatMap((g) => g.orders);

      return {
        groupByDate: true,
        dateGroups: pagedGroups,
        items: pagedItems,
        pagination: { page, pageSize, totalItems, totalPages },
        summary: { totalOrders: sumOrders, totalPcs: sumPcs, totalTagihan: sumTagihan, totalSisa: sumSisa },
        customers: Array.from(customerSet).sort(),
        platforms: Array.from(platformSet).sort(),
        statuses: Array.from(statusSet).sort(),
      };
    }

    const totalItems = filtered.length;
    const totalPages = Math.ceil(totalItems / pageSize) || 1;
    if (page > totalPages) page = totalPages;
    const startIndex = (page - 1) * pageSize;

    return {
      items: filtered.slice(startIndex, startIndex + pageSize),
      pagination: { page, pageSize, totalItems, totalPages },
      summary: { totalOrders: sumOrders, totalPcs: sumPcs, totalTagihan: sumTagihan, totalSisa: sumSisa },
      customers: Array.from(customerSet).sort(),
      platforms: Array.from(platformSet).sort(),
      statuses: Array.from(statusSet).sort(),
    };
  });
}

export async function handleGetOrderDetails(orderId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);

  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: orderId }, { nomorOrder: orderId }] },
    include: {
      items: {
        select: {
          id: true,
          orderId: true,
          namaModel: true,
          jenisProduk: true,
          bawahanType: true,
          materialKain: true,
          modelLengan: true,
          modelKerah: true,
          modelBawah: true,
          warna: true,
          ukuran: true,
          totalPcs: true,
          hargaSatuan: true,
          subtotal: true,
          stageProgress: true,
          catatanItem: true,
        },
        orderBy: { id: 'asc' },
      },
      namesets: true,
      sublim: true,
      qc: true,
      payments: {
        select: {
          id: true,
          noPayment: true,
          tanggal: true,
          tahap: true,
          metode: true,
          nominal: true,
          catatan: true,
          createdBy: true,
        },
      },
    },
  });
  if (!ord) throw new Error('Order tidak ditemukan: ' + orderId);

  const canSeeFinance = isOwnerOrAdminRole(user.role);
  const isOwnerUser = isOwnerRole(user.role);
  const isMakloonOrd = String(ord.tipeOrder || '').toLowerCase() === 'makloon';
  const isReadyStockOrd = String(ord.jenisPesanan || '').toLowerCase() === 'ready stock';
  const [desainMap, desainMetaMap, photoMetaMap, buktiMetaMap, makloonPartsMap, makloonKainMap, makloonExtraPhotosMap, makloonKainOptions, readyOrderMap] = await Promise.all([
    getSettingJson<Record<string, boolean>>('WORKSHEET_DESAIN_FLAGS_JSON', {}),
    getSettingJson<Record<string, DesainFlagMeta>>('WORKSHEET_DESAIN_META_JSON', {}),
    getOrderItemPhotoMetaMap([ord.id]),
    canSeeFinance ? getOrderPaymentBuktiMetaMap(ord.id) : Promise.resolve({} as Record<string, string>),
    isMakloonOrd ? getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_PARTS_JSON', {}) : Promise.resolve({} as Record<string, any>),
    isMakloonOrd ? getSettingJson<Record<string, MakloonKainUsageRecord>>('WORKSHEET_MAKLOON_KAIN_JSON', {}) : Promise.resolve({} as Record<string, MakloonKainUsageRecord>),
    isMakloonOrd ? getSettingJson<Record<string, Array<{ id: string; label: string; url: string }>>>('MAKLOON_EXTRA_PHOTOS_JSON', {}) : Promise.resolve({} as Record<string, Array<{ id: string; label: string; url: string }>>),
    isMakloonOrd && canSeeFinance ? getMakloonKainCatalog(isOwnerUser) : Promise.resolve([]),
    getSettingJson<Record<string, any[]>>(READY_ORDER_ITEMS_KEY, {}),
  ]);
  const savedReadyLines = Array.isArray(readyOrderMap[ord.id]) ? readyOrderMap[ord.id] : [];

  const items = ord.items.map((it, idx) => {
    let sizeBreakdown: any = {};
    try {
      const raw = it.ukuran || '';
      if (raw.startsWith('{')) sizeBreakdown = JSON.parse(raw);
      else if (raw) sizeBreakdown = { ukuran: raw };
    } catch {
      sizeBreakdown = { ukuran: it.ukuran || 'L' };
    }
    const parsedUnits = buildItemUnitStates(ord.id, !!ord.desainSent, it, desainMap, desainMetaMap);
    const pMeta = photoMetaMap[it.id];
    const itemMeta = desainMetaMap?.[`${ord.id}__${it.id}`] || desainMetaMap?.[ord.id];
    const readyStockId = resolveReadyStockIdForWorksheetItem(savedReadyLines, it.id, idx);
    return {
      itemId: it.id,
      desainSent: parsedUnits.unitStates[0]?.desainSent ?? !!(ord.desainSent || desainMap[ord.id + '__' + it.id] || desainMap[ord.id]),
      desainByRole: parsedUnits.unitStates[0]?.desainByRole || itemMeta?.roleKey || '',
      desainByName: parsedUnits.unitStates[0]?.desainByName || itemMeta?.actorName || '',
      namaModel: it.namaModel,
      jenisProduk: it.jenisProduk || 'Setelan',
      bawahanType: it.bawahanType || 'Celana Pendek',
      materialKain: it.materialKain || '-',
      modelLengan: it.modelLengan || 'Pendek',
      modelKerah: it.modelKerah || 'V-Neck Kerah Belah',
      modelBawah: it.modelBawah || 'Standar',
      warna: it.warna || 'Custom',
      sizeBreakdown,
      totalPcs: it.totalPcs || 0,
      hargaSatuan: canSeeFinance ? it.hargaSatuan || 0 : 0,
      subtotal: canSeeFinance ? it.subtotal || 0 : 0,
      fotoDepan: pMeta?.fotoDepan || '',
      fotoBelakang: pMeta?.fotoBelakang || '',
      fotoKerah: pMeta?.fotoKerah || '',
      fotoBawah: pMeta?.fotoBawah || '',
      stageProgress: parsedUnits.base,
      unitStates: parsedUnits.unitStates,
      catatanItem: it.catatanItem || '',
      readyStockId,
      isReadyStock: isReadyStockOrd || !!readyStockId,
    };
  });

  const ordTotalPcs = ord.totalPcs || 1;
  const seenNs = new Set<string>();
  const namesets: any[] = [];
  for (const ns of ord.namesets) {
    if (ordTotalPcs === 1) {
      const k = `${(ns.namaPemain || '').trim()}|${(ns.nomorPunggung || '').trim()}|${(ns.ukuran || '').trim()}`.toLowerCase();
      if (seenNs.has(k)) continue;
      seenNs.add(k);
    }
    namesets.push({
      namesetId: ns.id,
      itemId: ns.itemId || '-',
      namaPemain: ns.namaPemain || '-',
      nomorPunggung: ns.nomorPunggung || '-',
      ukuran: ns.ukuran || 'L (Dewasa)',
      keterangan: ns.keterangan || '-',
    });
  }

  const payments = canSeeFinance
    ? ord.payments.map((p) => ({
      paymentId: p.id,
      nomorPayment: p.noPayment,
      tanggal: p.tanggal,
      tahap: p.tahap,
      metode: p.metode,
      nominal: p.nominal,
      buktiUrl: buktiMetaMap[p.id] || '-',
      catatan: p.catatan || '-',
      createdBy: p.createdBy || '-',
    }))
    : [];

  let parsedMklParts = isMakloonOrd ? makloonPartsMap[ord.id] : undefined;
  if (isMakloonOrd && !parsedMklParts && ord.makloonPartsJson) {
    try {
      parsedMklParts = JSON.parse(ord.makloonPartsJson);
    } catch { }
  }
  const safeMklKainUsage = isMakloonOrd ? sanitizeMakloonKainUsageForRole(makloonKainMap[ord.id], isOwnerUser) : null;

  const resData: any = {
    orderId: ord.id,
    nomorOrder: ord.nomorOrder,
    tipeOrder: ord.tipeOrder,
    tanggalOrder: ord.tanggalOrder,
    namaPelanggan: ord.namaPelanggan,
    nomorWa: ord.nomorWa || '-',
    platform: ord.platform || 'Direct',
    akunToko: ord.akunToko || '-',
    nomorMarketplace: ord.nomorMarketplace || '-',
    sumberPesanan: ord.sumberPesanan || '-',
    jenisPesanan: ord.jenisPesanan || 'Full Order',
    totalPcs: ord.totalPcs || 0,
    hargaKotor: canSeeFinance ? ord.hargaKotor : null,
    diskon: canSeeFinance ? ord.diskon : null,
    biayaTambahan: canSeeFinance ? ord.biayaTambahan : null,
    biayaAdminMarketplace: canSeeFinance ? ord.biayaAdminMarketplace : null,
    totalTagihan: canSeeFinance ? ord.totalTagihan : null,
    totalBayar: canSeeFinance ? ord.totalBayar : null,
    sisaTagihan: canSeeFinance ? ord.sisaTagihan : null,
    statusBayar: canSeeFinance ? ord.statusBayar : '-',
    statusOrder: ord.statusOrder,
    deadline: ord.deadline || '-',
    catatan: ord.catatan || '-',
    sublim: { status: ord.sublim?.status || 'Belum Mulai', operator: ord.sublim?.operator || '-' },
    qc: { siapJahit: ord.qc?.jmlSiapJahit || 0, petugas: ord.qc?.petugas || '-' },
    makloonParts: parsedMklParts || { print: {}, qc: {} },
    makloonKainUsage: safeMklKainUsage,
    makloonExtraPhotos: isMakloonOrd ? (makloonExtraPhotosMap[ord.id] || []) : [],
    makloonKainOptions,
    items,
    namesets,
    payments,
  };
  resData.order = {
    orderId: ord.id,
    nomorOrder: ord.nomorOrder,
    tipeOrder: ord.tipeOrder,
    tanggalOrder: ord.tanggalOrder,
    namaPelanggan: ord.namaPelanggan,
    nomorWa: ord.nomorWa || '-',
    platform: ord.platform || 'Direct',
    akunToko: ord.akunToko || '-',
    nomorMarketplace: ord.nomorMarketplace || '-',
    sumberPesanan: ord.sumberPesanan || '-',
    jenisPesanan: ord.jenisPesanan || 'Full Order',
    totalPcs: ord.totalPcs || 0,
    totalTagihan: canSeeFinance ? ord.totalTagihan : null,
    totalBayar: canSeeFinance ? ord.totalBayar : null,
    sisaTagihan: canSeeFinance ? ord.sisaTagihan : null,
    statusBayar: canSeeFinance ? ord.statusBayar : '-',
    statusOrder: ord.statusOrder,
    deadline: ord.deadline || '-',
    catatan: ord.catatan || '-',
  };
  return resData;
}

export async function handleSaveOrder(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang berhak membuat atau mengubah pesanan.');
  }

  const now = formatWibDateTime();
  const todayDateOnly = formatWibDateOnly();
  const compactDate = formatWibCompactDate();
  const isEdit = !!payload.orderId;

  let existingOrder: any = null;
  if (isEdit) {
    existingOrder = await prisma.order.findFirst({
      where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.orderId }] },
    });
    if (!existingOrder) throw new Error('Order tidak ditemukan untuk diedit.');
  }

  const orderId = existingOrder ? existingOrder.id : 'ORD-ID-' + compactDate + '-' + Date.now().toString().slice(-6) + '-' + makeRand3();
  const normalizedMpNo = normalizeMarketplaceOrderNo(payload.nomorMarketplace);
  if (normalizedMpNo) {
    const dupMp = await prisma.order.findFirst({
      where: {
        isDeleted: false,
        id: { not: orderId },
        NOT: { statusOrder: 'Dibatalkan' },
        nomorMarketplace: { equals: normalizedMpNo, mode: 'insensitive' },
      },
      select: { id: true, nomorOrder: true, namaPelanggan: true },
    });
    if (dupMp) {
      throw new Error(`No. Pesanan Marketplace "${normalizedMpNo}" sudah terdaftar pada order ${dupMp.nomorOrder} (${dupMp.namaPelanggan}).`);
    }
  }

  let totalPcs = 0;
  let hargaKotor = 0;
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    for (const itm of payload.items) {
      const itmPcs = parseInt(itm.totalPcs, 10) || 0;
      const itmHarga = parseFloat(itm.hargaSatuan) || 0;
      totalPcs += itmPcs;
      hargaKotor += itmPcs * itmHarga;
    }
  } else {
    totalPcs = parseInt(payload.totalPcs, 10) || 0;
    hargaKotor = parseFloat(payload.hargaKotor) || 0;
  }

  const diskon = parseFloat(payload.diskon) || 0;
  const biayaTambahan = parseFloat(payload.biayaTambahan) || 0;
  const biayaAdminMp = parseFloat(payload.biayaAdminMarketplace) || 0;
  const totalTagihan = Math.max(0, hargaKotor - diskon + biayaTambahan - biayaAdminMp);
  let totalBayar = payload.totalBayar !== undefined ? parseFloat(payload.totalBayar) || 0 : existingOrder ? existingOrder.totalBayar : 0;
  const sisaTagihan = totalTagihan - totalBayar;
  let statusBayar = 'Belum Bayar';
  const hasReadyPick = Array.isArray(payload.items) && payload.items.some((it: any) => Boolean(it && String(it.readyStockId || '').trim()));
  const legacyReadyCheck = String(payload.jenisPesanan || '').toLowerCase() === 'ready stock';
  if (totalTagihan <= 0 && (hasReadyPick || legacyReadyCheck)) statusBayar = 'Lunas';
  else if (totalBayar >= totalTagihan && totalTagihan > 0) statusBayar = 'Lunas';
  else if (totalBayar > 0) statusBayar = 'DP / Sebagian';

  const defaultJenisProdukForOrder = (() => {
    const jpRaw = String(payload.jenisPesanan || '').trim();
    const jpLow = jpRaw.toLowerCase();
    if (jpLow === 'jersey atasan saja') return 'Jersey Atasan Saja';
    if (jpLow === 'maklun print press') return 'Maklun Print Press';
    if (jpLow === 'ready stock') return 'Ready Stock';
    return payload.tipeOrder === 'Online' ? 'Satuan' : 'Setelan';
  })();

  const itemsToSave: any[] = isEdit && payload.preserveItems ? [] : Array.isArray(payload.items) ? [...payload.items] : [];
  if (itemsToSave.length === 0 && !(isEdit && payload.preserveItems)) {
    itemsToSave.push({
      namaModel: payload.namaModel || (payload.tipeOrder === 'Online' ? 'Jersey Custom Online' : 'Jersey Custom'),
      jenisProduk: payload.jenisProduk || (payload.tipeOrder === 'Online' ? 'Satuan' : defaultJenisProdukForOrder === 'Setelan' ? 'Setelan Jersey + Celana' : defaultJenisProdukForOrder),
      bawahanType: payload.bawahanType || 'Celana Pendek',
      materialKain: payload.materialKain || 'Milano',
      modelLengan: payload.modelLengan || 'Pendek',
      modelKerah: payload.modelKerah || 'V-Neck Kerah Belah',
      modelBawah: payload.modelBawah || 'Standar',
      warna: payload.warna || 'Custom',
      totalPcs,
      hargaSatuan: totalPcs > 0 ? hargaKotor / totalPcs : 0,
      fotoDepan: payload.fotoDepanUrl || '',
      fotoBelakang: payload.fotoBelakangUrl || '',
      fotoKerah: payload.fotoKerahUrl || '',
      fotoBawah: payload.fotoBawahUrl || '',
      fotoDepanBase64: payload.fotoDepanBase64 || '',
      fotoBelakangBase64: payload.fotoBelakangBase64 || '',
      fotoKerahBase64: payload.fotoKerahBase64 || '',
      fotoBawahBase64: payload.fotoBawahBase64 || '',
    });
  }

  const existingItemPhotoLookup: Record<string, string> = {};
  if (isEdit && existingOrder && !payload.preserveItems) {
    const oldItems = await prisma.orderItem.findMany({
      where: { orderId },
      select: { id: true, fotoDepan: true, fotoBelakang: true, fotoKerah: true, fotoBawah: true },
    });
    for (const oi of oldItems) {
      if (oi.fotoDepan) existingItemPhotoLookup[`${oi.id}:fotoDepan`] = oi.fotoDepan;
      if (oi.fotoBelakang) existingItemPhotoLookup[`${oi.id}:fotoBelakang`] = oi.fotoBelakang;
      if (oi.fotoKerah) existingItemPhotoLookup[`${oi.id}:fotoKerah`] = oi.fotoKerah;
      if (oi.fotoBawah) existingItemPhotoLookup[`${oi.id}:fotoBawah`] = oi.fotoBawah;
    }
  }

  const uploadedByRef: Record<string, string> = {};
  const unwrapExistingMediaUrl = (val: string): string => {
    const ref = parseMediaRefFromUrl(val);
    if (ref && ref.type === 'item' && ref.slot) {
      return existingItemPhotoLookup[`${ref.id}:${ref.slot}`] || '';
    }
    return val;
  };
  const resolvePhoto = (existingUrl: string, b64OrRef: string | undefined): string => {
    const restoredExisting = unwrapExistingMediaUrl(existingUrl);
    if (!b64OrRef) return sanitizeAndValidateMediaInput(restoredExisting, 'RASTER_IMAGE_ONLY');
    const s = String(b64OrRef);
    if (s.startsWith('@REF:')) {
      const refVal = uploadedByRef[s.substring(5)] || restoredExisting;
      return sanitizeAndValidateMediaInput(refVal, 'RASTER_IMAGE_ONLY');
    }
    const restoredRef = unwrapExistingMediaUrl(s);
    if (restoredRef !== s) return sanitizeAndValidateMediaInput(restoredRef, 'RASTER_IMAGE_ONLY');
    return sanitizeAndValidateMediaInput(s, 'RASTER_IMAGE_ONLY');
  };

  let nomorOrder = payload.nomorOrder || existingOrder?.nomorOrder;
  if (!nomorOrder) {
    const cnt = await prisma.order.count();
    nomorOrder = 'ORD-' + compactDate + '-' + String(cnt + 1).padStart(4, '0');
  }

  const itemHasReady = (it: any) => Boolean(it && String(it.readyStockId || '').trim());
  const readyItemsCount = itemsToSave.filter(itemHasReady).length;
  const legacyFullReady =
    String(payload.jenisPesanan || '').toLowerCase() === 'ready stock' && readyItemsCount === 0;
  const isAllReadyStock =
    (itemsToSave.length > 0 && readyItemsCount === itemsToSave.length) || legacyFullReady;
  const resolvedJenisPesanan = isAllReadyStock
    ? 'Ready Stock'
    : readyItemsCount > 0
      ? 'Campuran (Ready + Produksi)'
      : payload.jenisPesanan || 'Full Order';

  const preparedItems: any[] = [];
  const preparedNamesets: any[] = [];
  let itemNamesetsWritten = 0;

  itemsToSave.forEach((it, m) => {
    const itmPcs = parseInt(it.totalPcs, 10) || 1;
    const isItemReady = legacyFullReady || itemHasReady(it);
    const itmHrg = it.hargaSatuan !== undefined && it.hargaSatuan !== null
      ? (parseFloat(it.hargaSatuan) || 0)
      : (isItemReady ? 0 : (totalPcs > 0 ? hargaKotor / totalPcs : 0));
    const pDepan = resolvePhoto(it.fotoDepan || '', it.fotoDepanBase64);
    if (it.fotoDepanRef && pDepan) uploadedByRef[it.fotoDepanRef] = pDepan;
    const pBelakang = resolvePhoto(it.fotoBelakang || '', it.fotoBelakangBase64);
    if (it.fotoBelakangRef && pBelakang) uploadedByRef[it.fotoBelakangRef] = pBelakang;
    const pKerah = resolvePhoto(it.fotoKerah || '', it.fotoKerahBase64);
    if (it.fotoKerahRef && pKerah) uploadedByRef[it.fotoKerahRef] = pKerah;
    const pBawah = resolvePhoto(it.fotoBawah || '', it.fotoBawahBase64);
    if (it.fotoBawahRef && pBawah) uploadedByRef[it.fotoBawahRef] = pBawah;

    const wRaw = it.warna && it.warna !== 'Custom' && it.warna !== '-' ? String(it.warna).trim() : '';
    const resolvedWarna = wRaw || extractSuratJalanColors((it.catatanItem || '') + ' ' + (payload.catatan || '')) || 'Custom';
    const resolvedUkuran = it.ukuran || (it.sizeBreakdown ? JSON.stringify(it.sizeBreakdown) : 'Standar');
    const unitItemId = it.itemId || `ITM-${compactDate}-${Math.floor(1000 + Math.random() * 9000)}-${m + 1}`;
    const readyStageJson = isItemReady ? JSON.stringify({ sublim: true, qc: true, packing: false }) : '';

    preparedItems.push({
      id: unitItemId,
      orderId,
      namaModel: it.namaModel || 'Jersey Custom',
      jenisProduk:
        it.jenisProduk ||
        (resolvedJenisPesanan && resolvedJenisPesanan.toLowerCase() !== 'full order'
          ? resolvedJenisPesanan
          : defaultJenisProdukForOrder),
      bawahanType: it.bawahanType || 'Celana Pendek',
      materialKain: it.materialKain || 'Milano',
      modelLengan: it.modelLengan || 'Pendek',
      modelKerah: it.modelKerah || 'V-Neck Kerah Belah',
      modelBawah: it.modelBawah || 'Standar',
      warna: resolvedWarna,
      ukuran: resolvedUkuran,
      totalPcs: itmPcs,
      hargaSatuan: itmHrg,
      subtotal: Math.round(itmPcs * itmHrg),
      fotoDepan: pDepan,
      fotoBelakang: pBelakang,
      fotoKerah: pKerah,
      fotoBawah: pBawah,
      stageProgress: readyStageJson,
      catatanItem: it.catatanItem || '',
    });

    if (it.namaPemain || it.noPunggung) {
      for (let un = 0; un < itmPcs; un++) {
        itemNamesetsWritten++;
        preparedNamesets.push({
          id: `NS-${compactDate}-${Math.floor(Math.random() * 100000)}-${m + 1}x${un + 1}-${Math.floor(Math.random() * 99)}`,
          orderId,
          itemId: unitItemId,
          namaPemain: it.namaPemain || '',
          nomorPunggung: it.noPunggung || '',
          ukuran: it.ukuran || 'L (Dewasa)',
          keterangan: (isItemReady ? '[S:OK] [Q:OK] ' : '') + (it.keterangan || it.namaModel || '-'),
        });
      }
    } else if ((payload.tipeOrder || 'Online') !== 'Online') {
      for (let u = 0; u < itmPcs; u++) {
        itemNamesetsWritten++;
        preparedNamesets.push({
          id: `NS-${compactDate}-${Math.floor(Math.random() * 100000)}-${m + 1}x${u + 1}-${Math.floor(Math.random() * 99)}`,
          orderId,
          itemId: unitItemId,
          namaPemain: (it.namaModel || 'Jersey Custom') + (itmPcs > 1 ? ` #${u + 1}` : ''),
          nomorPunggung: '-',
          ukuran: resolvedUkuran,
          keterangan: (isItemReady ? '[S:OK] [Q:OK] ' : '') + (it.catatanItem || it.namaModel || '-'),
        });
      }
    }
  });

  if (itemNamesetsWritten === 0 && Array.isArray(payload.namesets) && payload.namesets.length > 0) {
    payload.namesets.forEach((ns: any, nIdx: number) => {
      preparedNamesets.push({
        id: `NS-${compactDate}-${Math.floor(Math.random() * 100000)}-${nIdx}`,
        orderId,
        itemId: ns.itemId || '-',
        namaPemain: ns.namaPemain || '',
        nomorPunggung: ns.nomorPunggung || '',
        ukuran: ns.ukuran || 'L',
        keterangan: (isAllReadyStock ? '[S:OK] [Q:OK] ' : '') + (ns.keterangan || '-'),
      });
    });
  }

  let readyStockMutated = false;
  await prisma.$transaction(async (tx) => {
    const [readyOrderSetting, readyMetaSetting] = await Promise.all([
      tx.appSetting.findUnique({ where: { key: READY_ORDER_ITEMS_KEY } }),
      tx.appSetting.findUnique({ where: { key: READY_JERSEY_META_KEY } }),
    ]);
    let readyOrderMap: Record<string, Array<{ barangId: string; namaModel: string; ukuran: string; qty: number; hargaModal: number }>> = {};
    let readyMetaMap: Record<string, ReadyJerseyMeta> = {};
    try { if (readyOrderSetting?.value) readyOrderMap = JSON.parse(readyOrderSetting.value); } catch { }
    try { if (readyMetaSetting?.value) readyMetaMap = JSON.parse(readyMetaSetting.value); } catch { }

    if (isEdit && existingOrder && !payload.preserveItems && Array.isArray(readyOrderMap[orderId]) && readyOrderMap[orderId].length > 0) {
      for (const prevLine of readyOrderMap[orderId]) {
        const inv = await tx.inventoryItem.findUnique({ where: { id: prevLine.barangId } });
        if (inv && inv.kategori === READY_JERSEY_CATEGORY && inv.status !== 'Dihapus') {
          const restored = Math.max(0, Math.round(Number(inv.stok) || 0) + (Number(prevLine.qty) || 0));
          await tx.inventoryItem.update({
            where: { id: inv.id },
            data: {
              stok: restored,
              nilaiPersediaan: Math.round(restored * (Number(inv.hargaBeli) || 0)),
              status: restored <= 0 ? 'Habis' : restored <= 3 ? 'Menipis' : 'Aman',
            },
          });
          await tx.inventoryMutasi.create({
            data: {
              tanggal: todayDateOnly,
              barangId: inv.id,
              jenis: 'Masuk (Revisi Order Ready)',
              jumlah: prevLine.qty,
              satuan: 'Pcs',
              refTransaksi: nomorOrder,
              operator: user.namaLengkap,
              catatan: `Kembalikan stok sebelum edit ${nomorOrder}`,
            },
          });
          readyStockMutated = true;
        }
      }
      delete readyOrderMap[orderId];
    }

    if (!payload.preserveItems) {
      const nextReadyLines: Array<{ itemId?: string; itemIndex?: number; barangId: string; namaModel: string; ukuran: string; qty: number; hargaModal: number }> = [];
      for (let m = 0; m < itemsToSave.length; m++) {
        const rawIt = itemsToSave[m];
        const readyId = String(rawIt?.readyStockId || '').trim();
        if (!readyId) continue;
        const prepIt = preparedItems[m];
        const qtyTake = prepIt ? prepIt.totalPcs : Math.max(1, parseInt(rawIt.totalPcs, 10) || 1);
        const inv = await tx.inventoryItem.findUnique({ where: { id: readyId } });
        if (!inv || inv.kategori !== READY_JERSEY_CATEGORY || inv.status === 'Dihapus') {
          throw new Error(`Stok Jersey Ready (${readyId}) tidak ditemukan.`);
        }
        const curStok = Math.max(0, Math.round(Number(inv.stok) || 0));
        if (curStok < qtyTake) {
          throw new Error(`Stok Ready "${inv.nama}" hanya tersisa ${curStok} Pcs (order butuh ${qtyTake} Pcs). Tambah stok dulu di menu Stok Jersey Ready.`);
        }
        const sisaStok = curStok - qtyTake;
        const meta = readyMetaMap[inv.id];
        if (prepIt && !prepIt.fotoDepan && meta?.fotoDepan) {
          prepIt.fotoDepan = meta.fotoDepan;
        }
        await tx.inventoryItem.update({
          where: { id: inv.id },
          data: {
            stok: sisaStok,
            nilaiPersediaan: Math.round(sisaStok * (Number(inv.hargaBeli) || 0)),
            status: sisaStok <= 0 ? 'Habis' : sisaStok <= 3 ? 'Menipis' : 'Aman',
          },
        });
        await tx.inventoryMutasi.create({
          data: {
            tanggal: todayDateOnly,
            barangId: inv.id,
            jenis: 'Keluar (Order Ready Stock)',
            jumlah: qtyTake,
            satuan: 'Pcs',
            refTransaksi: nomorOrder,
            operator: user.namaLengkap,
            catatan: `Terjual ke ${payload.namaPelanggan || '-'} (${payload.tipeOrder || 'Online'})`,
          },
        });
        nextReadyLines.push({
          itemId: prepIt?.id,
          itemIndex: m,
          barangId: inv.id,
          namaModel: meta?.namaModel || inv.nama,
          ukuran: meta?.ukuran || prepIt?.ukuran || 'L (Dewasa)',
          qty: qtyTake,
          hargaModal: Math.round(Number(inv.hargaBeli) || 0),
        });
        readyStockMutated = true;
      }
      if (nextReadyLines.length > 0) {
        readyOrderMap[orderId] = nextReadyLines;
      }
    }

    if (readyStockMutated) {
      const nextReadyJson = JSON.stringify(readyOrderMap);
      await tx.appSetting.upsert({
        where: { key: READY_ORDER_ITEMS_KEY },
        update: { value: nextReadyJson },
        create: { key: READY_ORDER_ITEMS_KEY, value: nextReadyJson },
      });
    }

    if (isEdit && existingOrder) {
      await tx.order.update({
        where: { id: orderId },
        data: {
          tanggalOrder: payload.tanggalOrder || existingOrder.tanggalOrder,
          namaPelanggan: payload.namaPelanggan,
          nomorWa: payload.nomorWa || '-',
          platform: payload.platform || 'Direct',
          akunToko: payload.akunToko || '-',
          nomorMarketplace: normalizedMpNo || '-',
          sumberPesanan: payload.sumberPesanan || '-',
          jenisPesanan: resolvedJenisPesanan,
          ...(isAllReadyStock && existingOrder.statusOrder === 'Siap Produksi' ? { statusOrder: 'Siap Kirim', desainSent: true } : {}),
          totalPcs,
          hargaKotor,
          diskon,
          biayaTambahan,
          biayaAdminMarketplace: biayaAdminMp,
          totalTagihan,
          totalBayar,
          sisaTagihan,
          statusBayar,
          deadline: payload.deadline || '-',
          catatan: payload.catatan || '-',
        },
      });
      if (!payload.preserveItems) {
        await tx.orderItem.deleteMany({ where: { orderId } });
        await tx.orderNameset.deleteMany({ where: { orderId } });
      }
    } else {
      await tx.order.create({
        data: {
          id: orderId,
          nomorOrder,
          tipeOrder: payload.tipeOrder || 'Online',
          tanggalOrder: payload.tanggalOrder || todayDateOnly,
          namaPelanggan: payload.namaPelanggan,
          nomorWa: payload.nomorWa || '-',
          platform: payload.platform || 'Direct',
          akunToko: payload.akunToko || '-',
          nomorMarketplace: normalizedMpNo || '-',
          sumberPesanan: payload.sumberPesanan || '-',
          jenisPesanan: resolvedJenisPesanan,
          totalPcs,
          hargaKotor,
          diskon,
          biayaTambahan,
          biayaAdminMarketplace: biayaAdminMp,
          totalTagihan,
          totalBayar,
          sisaTagihan,
          statusBayar,
          statusOrder: isAllReadyStock ? 'Siap Kirim' : 'Siap Produksi',
          desainSent: isAllReadyStock,
          deadline: payload.deadline || '-',
          catatan: payload.catatan || '-',
          createdAt: now,
          createdBy: user.namaLengkap,
          isDeleted: false,
        },
      });
    }

    if (preparedItems.length > 0) {
      await tx.orderItem.createMany({ data: preparedItems });
    }
    if (preparedNamesets.length > 0) {
      await tx.orderNameset.createMany({ data: preparedNamesets });
    }
  });
  if (readyStockMutated) {
    await bumpSyncDomains(['inventory', 'order', 'stage']);
  }

  // Simpan gambar panel/aplikasi manual khusus Order Makloon Sublim
  if (String(payload.tipeOrder || '').toLowerCase() === 'makloon' && Array.isArray(payload.makloonExtraPhotos)) {
    const extraMetaMap = await getSettingJson<Record<string, Array<{ id: string; label: string; url: string }>>>('MAKLOON_EXTRA_PHOTOS_JSON', {});
    const prevList = Array.isArray(extraMetaMap[orderId]) ? extraMetaMap[orderId] : [];
    const nextList: Array<{ id: string; label: string; url: string }> = [];
    const keptIds = new Set<string>();

    for (let pi = 0; pi < payload.makloonExtraPhotos.length; pi++) {
      const ep = payload.makloonExtraPhotos[pi];
      if (!ep) continue;
      const rawUrl = String(ep.url || ep.dataUrl || '').trim();
      if (!rawUrl) continue;
      const safeMediaVal = sanitizeAndValidateMediaInput(rawUrl, 'RASTER_IMAGE_ONLY');
      if (!safeMediaVal) continue;
      const label = String(ep.label || '').trim() || `Panel Aplikasi #${pi + 1}`;
      if (safeMediaVal.startsWith('data:')) {
        const imgId = `MP-${compactDate}-${Math.floor(10000 + Math.random() * 90000)}-${pi + 1}`;
        await setSettingJson(`MKL_IMG_${imgId}`, safeMediaVal);
        keptIds.add(imgId);
        nextList.push({
          id: imgId,
          label,
          url: `/api/media?type=makloonPanel&id=${encodeURIComponent(imgId)}&v=${safeMediaVal.length}`,
        });
      } else {
        const parsedRef = parseMediaRefFromUrl(safeMediaVal);
        const existingId = (parsedRef && parsedRef.type === 'makloonPanel' ? parsedRef.id : '') || String(ep.id || '').trim();
        if (existingId) keptIds.add(existingId);
        nextList.push({
          id: existingId || `MP-EXT-${pi + 1}`,
          label,
          url: safeMediaVal,
        });
      }
    }

    const removedImgKeys = prevList
      .map((x) => x.id)
      .filter((oldId) => oldId && !keptIds.has(oldId))
      .map((oldId) => `MKL_IMG_${oldId}`);
    if (removedImgKeys.length > 0) {
      await prisma.appSetting.deleteMany({ where: { key: { in: removedImgKeys } } });
    }

    if (nextList.length > 0) extraMetaMap[orderId] = nextList;
    else delete extraMetaMap[orderId];
    await setSettingJson('MAKLOON_EXTRA_PHOTOS_JSON', extraMetaMap);
  }

  // Auto-upsert CRM
  try {
    const cName = String(payload.namaPelanggan || '').trim();
    if (cName && cName !== '-') {
      const existingCust = await prisma.customer.findFirst({
        where: { namaPelanggan: { equals: cName, mode: 'insensitive' } },
      });
      if (existingCust) {
        const isPrivShop = !!resolvePrivateMarketplaceShop({ namaPelanggan: cName, platform: payload.platform, tipeOrder: payload.tipeOrder });
        await prisma.customer.update({
          where: { id: existingCust.id },
          data: {
            totalOrder: (existingCust.totalOrder || 0) + (isEdit ? 0 : 1),
            ...(payload.nomorWa && payload.nomorWa !== '-' ? { nomorWa: payload.nomorWa } : {}),
            ...(payload.platform ? { platformUtama: payload.platform } : {}),
            ...(!isPrivShop && payload.akunToko ? { akunToko: payload.akunToko } : {}),
          },
        });
      } else {
        await prisma.customer.create({
          data: {
            id: `CUST-${compactDate}-${Math.floor(Math.random() * 10000)}`,
            namaPelanggan: cName,
            nomorWa: payload.nomorWa || '-',
            platformUtama: payload.platform || 'Shopee',
            akunToko: payload.akunToko || '-',
            alamat: '-',
            catatan: 'Auto dari Order ' + nomorOrder,
            totalOrder: 1,
            createdAt: now,
            createdBy: user.namaLengkap,
          },
        });
      }
    }
  } catch { }

  await setSettingJson('WS_REV_ORDER', String(Date.now()));
  try {
    const snapshot = await buildSafeWorksheetOrderSnapshot(orderId);
    if (snapshot) {
      await publishRealtimeEvent({
        channel: 'artees:ws:online',
        type: 'ORDER_UPSERT',
        orderId,
        actorUserId: user.userId,
        actorName: user.namaLengkap,
        payload: { orderId, isEdit, orderSnapshot: snapshot },
      });
      if (String(snapshot.tipeOrder || '').toLowerCase() === 'offline') {
        await publishRealtimeEvent({
          channel: 'artees:ws:offline',
          type: 'OFFLINE_ORDER_UPSERT',
          orderId,
          actorUserId: user.userId,
          actorName: user.namaLengkap,
          payload: { orderId, isEdit, nomorOrder },
        });
      }
    }
  } catch (rtErr) {
    console.error('[RealtimeOrderSaveError]', rtErr);
  }
  await logGasActivity(
    user.userId,
    user.username,
    isEdit ? 'Edit Order' : 'Tambah Order',
    'Order',
    orderId,
    '-',
    nomorOrder,
    isEdit ? 'Perbaikan data pesanan' : 'Input pesanan baru'
  );

  return {
    success: true,
    message: `Pesanan ${nomorOrder} berhasil disimpan!`,
    orderId,
    nomorOrder,
    uploadWarnings: [],
  };
}

export async function handleSavePayment(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.orderId }] },
  });
  if (!ord) throw new Error('Order tidak ditemukan.');

  const compactDate = formatWibCompactDate();
  const todayDate = formatWibDateOnly();
  const nominal = parseFloat(payload.nominal) || 0;
  const payCount = await prisma.orderPayment.count();
  const noPayment = 'PAY-' + compactDate + '-' + String(payCount + 1).padStart(4, '0');
  const paymentId = 'PAY-ID-' + compactDate + '-' + Math.floor(Math.random() * 10000);

  const safeBuktiUrl = payload?.buktiUrl
    ? sanitizeAndValidateMediaInput(payload.buktiUrl, 'PAYMENT_PROOF', { mimeHint: payload?.buktiMimeType })
    : '';
  const newPaid = (ord.totalBayar || 0) + nominal;
  const newSisa = (ord.totalTagihan || 0) - newPaid;
  let newStatus = 'Belum Bayar';
  if (newPaid >= (ord.totalTagihan || 0) && (ord.totalTagihan || 0) > 0) newStatus = 'Lunas';
  else if (newPaid > 0) newStatus = 'DP / Sebagian';

  await prisma.$transaction([
    prisma.orderPayment.create({
      data: {
        id: paymentId,
        noPayment,
        orderId: ord.id,
        tanggal: payload.tanggalBayar || todayDate,
        tahap: payload.tahapBayar || 'DP',
        metode: payload.metodeBayar || 'Transfer',
        nominal,
        buktiUrl: safeBuktiUrl,
        catatan: payload.catatan || '-',
        createdBy: user.namaLengkap,
      },
    }),
    prisma.order.update({
      where: { id: ord.id },
      data: { totalBayar: newPaid, sisaTagihan: newSisa, statusBayar: newStatus },
    }),
    prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: noPayment,
        tanggal: payload.tanggalBayar || todayDate,
        jenisArus: 'Pemasukan',
        kategori: 'Pemasukan Order Pelanggan',
        nominal,
        refId: ord.id,
        keterangan: `Pembayaran ${payload.tahapBayar || 'Order'} dari ${ord.namaPelanggan}`,
        createdBy: user.namaLengkap,
      },
    }),
  ]);

  await logGasActivity(user.userId, user.username, 'Catat Pembayaran', 'Finance', ord.id, String(ord.totalBayar), String(newPaid), 'Penerimaan uang order ' + noPayment);
  return {
    success: true,
    message: `Pembayaran ${noPayment} sebesar Rp ${nominal.toLocaleString('id-ID')} berhasil dicatat!`,
    newPaid,
    newSisa,
    statusBayar: newStatus,
  };
}

export async function handleSaveCustomerBulkPayment(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mencatat pembayaran global pelanggan.');
  }

  const pelanggan = String(payload?.pelanggan || '').trim();
  if (!pelanggan) throw new Error('Nama pelanggan wajib dipilih.');

  const nominal = Math.round(parseFloat(payload?.nominal) || 0);
  if (nominal <= 0) throw new Error('Nominal pembayaran harus lebih besar dari Rp 0.');

  const safeBulkBuktiUrl = payload?.buktiUrl
    ? sanitizeAndValidateMediaInput(payload.buktiUrl, 'PAYMENT_PROOF', { mimeHint: payload?.buktiMimeType })
    : '';

  const strategyRaw = String(payload?.strategy || 'orders_first_fifo').trim();
  const strategy =
    strategyRaw === 'fifo_oldest' || strategyRaw === 'manual'
      ? strategyRaw
      : 'orders_first_fifo';
  const manualIds: string[] = Array.isArray(payload?.manualOrderIds)
    ? payload.manualOrderIds.map((x: any) => String(x || '').trim()).filter(Boolean)
    : [];

  const compactDate = formatWibCompactDate();
  const todayDate = formatWibDateOnly();
  const tglBayar = String(payload?.tanggalBayar || todayDate).trim() || todayDate;
  const metodeBayar = String(payload?.metodeBayar || 'Transfer Bank').trim() || 'Transfer Bank';
  const rawCatatan = String(payload?.catatan || '').trim();
  const groupRef = `GBY-${compactDate}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const result = await prisma.$transaction(async (tx) => {
    const [rawOrderCandidates, rawMakloonCandidates] = await Promise.all([
      tx.order.findMany({
        where: {
          isDeleted: false,
          statusOrder: { notIn: ['Dibatalkan', 'Retur'] },
          sisaTagihan: { gt: 0 },
          namaPelanggan: { contains: pelanggan, mode: 'insensitive' },
        },
        orderBy: [{ tanggalOrder: 'asc' }, { nomorOrder: 'asc' }],
      }),
      tx.makloonInvoice.findMany({
        where: {
          isDeleted: false,
          sisaTagihan: { gt: 0 },
          klien: { contains: pelanggan, mode: 'insensitive' },
        },
        orderBy: [{ tanggal: 'asc' }, { noInvoice: 'asc' }],
      }),
    ]);

    const pKey = pelanggan.toLowerCase();
    const orderBills = rawOrderCandidates
      .filter(
        (o) =>
          String(o.namaPelanggan || '').trim().toLowerCase() === pKey &&
          (Number(o.sisaTagihan) || 0) > 0 &&
          !resolvePrivateMarketplaceShop(o)
      )
      .map((o) => ({
        kind: 'order' as const,
        id: o.id,
        nomorOrder: o.nomorOrder,
        namaPelanggan: o.namaPelanggan,
        tanggalOrder: String(o.tanggalOrder || '').slice(0, 10),
        totalTagihan: Number(o.totalTagihan) || 0,
        totalBayar: Number(o.totalBayar) || 0,
        sisaTagihan: Math.round(Math.max(0, Number(o.sisaTagihan) || 0)),
        isOpening: isOpeningReceivableOrder(o),
      }));

    const makloonBills = rawMakloonCandidates
      .filter(
        (m) =>
          String(m.klien || '').trim().toLowerCase() === pKey &&
          (Number(m.sisaTagihan) || 0) > 0
      )
      .map((m) => ({
        kind: 'makloon' as const,
        id: m.id,
        nomorOrder: m.noInvoice,
        namaPelanggan: m.klien,
        tanggalOrder: String(m.tanggal || '').slice(0, 10),
        totalTagihan: Number(m.totalTagihan) || 0,
        totalBayar: Number(m.totalBayar) || 0,
        sisaTagihan: Math.round(Math.max(0, Number(m.sisaTagihan) || 0)),
        isOpening: false,
      }));

    const allUnpaidBills = [...orderBills, ...makloonBills];
    let candidates = allUnpaidBills.slice();

    if (strategy === 'manual') {
      if (manualIds.length === 0) {
        throw new Error('Pilih minimal 1 nota/order yang akan dibayar.');
      }
      const idSet = new Set(manualIds);
      candidates = candidates.filter((c) => idSet.has(c.id) || idSet.has(c.nomorOrder));
    }

    if (candidates.length === 0) {
      throw new Error(`Tidak ditemukan tagihan belum lunas untuk pelanggan "${pelanggan}".`);
    }

    if (strategy === 'orders_first_fifo') {
      candidates.sort((a, b) => {
        const aOp = a.isOpening ? 1 : 0;
        const bOp = b.isOpening ? 1 : 0;
        if (aOp !== bOp) return aOp - bOp; // Order / Invoice Makloon dulu, Piutang Awal belakangan
        const dCmp = String(a.tanggalOrder || '').localeCompare(String(b.tanggalOrder || ''));
        if (dCmp !== 0) return dCmp;
        return String(a.nomorOrder || '').localeCompare(String(b.nomorOrder || ''));
      });
    } else {
      candidates.sort((a, b) => {
        const dCmp = String(a.tanggalOrder || '').localeCompare(String(b.tanggalOrder || ''));
        if (dCmp !== 0) return dCmp;
        return String(a.nomorOrder || '').localeCompare(String(b.nomorOrder || ''));
      });
    }

    const totalCandidateSisa = Math.round(
      candidates.reduce((sum, c) => sum + c.sisaTagihan, 0)
    );
    if (nominal > totalCandidateSisa) {
      throw new Error(
        `Nominal Rp ${nominal.toLocaleString('id-ID')} melebihi total sisa tagihan terpilih (Rp ${totalCandidateSisa.toLocaleString('id-ID')}).`
      );
    }

    let remaining = nominal;
    const allocations: Array<{
      orderId: string;
      nomorOrder: string;
      isOpening: boolean;
      isMakloonInvoice?: boolean;
      tanggalOrder: string;
      sisaSebelum: number;
      dialokasikan: number;
      sisaSesudah: number;
      statusBayar: string;
      noPayment: string;
    }> = [];

    const basePayCount = await tx.orderPayment.count();
    let ordPayIdx = 0;

    for (let i = 0; i < candidates.length; i++) {
      const bill = candidates[i];
      if (remaining <= 0) break;
      const curSisa = bill.sisaTagihan;
      if (curSisa <= 0) continue;

      const alloc = Math.min(remaining, curSisa);
      remaining -= alloc;

      if (bill.kind === 'makloon') {
        const newPaid = Math.min(bill.totalTagihan, bill.totalBayar + alloc);
        const newSisa = Math.max(0, Math.round(bill.totalTagihan - newPaid));
        const newStatus = newSisa <= 0 ? 'Lunas' : 'DP';
        const noteSuffix = rawCatatan && rawCatatan !== '-' ? ` • ${rawCatatan}` : '';

        await tx.makloonInvoice.update({
          where: { id: bill.id },
          data: {
            totalBayar: Math.round(newPaid),
            sisaTagihan: newSisa,
            statusBayar: newStatus,
            metodeBayar,
          },
        });

        await tx.financeBiaya.create({
          data: {
            id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}-${i}`,
            noTransaksi: bill.nomorOrder,
            tanggal: tglBayar,
            jenisArus: 'Pemasukan',
            kategori: 'Omzet Makloon Print & Press',
            nominal: alloc,
            refId: bill.id,
            keterangan: `[BAYAR-GLOBAL:${groupRef}] Pembayaran Makloon ${bill.nomorOrder} (${bill.namaPelanggan})${noteSuffix}`,
            createdBy: user.namaLengkap,
          },
        });

        allocations.push({
          orderId: bill.id,
          nomorOrder: bill.nomorOrder,
          isOpening: false,
          isMakloonInvoice: true,
          tanggalOrder: bill.tanggalOrder || '-',
          sisaSebelum: curSisa,
          dialokasikan: alloc,
          sisaSesudah: newSisa,
          statusBayar: newStatus,
          noPayment: bill.nomorOrder,
        });
        continue;
      }

      const newPaid = bill.totalBayar + alloc;
      const newSisa = Math.max(0, Math.round(bill.totalTagihan - newPaid));
      const newStatus =
        newPaid >= bill.totalTagihan && bill.totalTagihan > 0
          ? 'Lunas'
          : 'DP / Sebagian';
      const tahap = newSisa <= 0 ? 'Pelunasan' : 'Pembayaran Bertahap';
      const noPayment = `PAY-${compactDate}-${String(basePayCount + ordPayIdx + 1).padStart(4, '0')}`;
      const paymentId = `PAY-ID-${compactDate}-${Math.floor(Math.random() * 10000)}-${ordPayIdx}`;
      const noteText = `[BAYAR-GLOBAL:${groupRef}]${rawCatatan && rawCatatan !== '-' ? ' ' + rawCatatan : ''}`;

      await tx.orderPayment.create({
        data: {
          id: paymentId,
          noPayment,
          orderId: bill.id,
          tanggal: tglBayar,
          tahap,
          metode: metodeBayar,
          nominal: alloc,
          buktiUrl: safeBulkBuktiUrl,
          catatan: noteText,
          createdBy: user.namaLengkap,
        },
      });

      await tx.order.update({
        where: { id: bill.id },
        data: {
          totalBayar: newPaid,
          sisaTagihan: newSisa,
          statusBayar: newStatus,
        },
      });

      await tx.financeBiaya.create({
        data: {
          id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}-${i}`,
          noTransaksi: noPayment,
          tanggal: tglBayar,
          jenisArus: 'Pemasukan',
          kategori: 'Pemasukan Order Pelanggan',
          nominal: alloc,
          refId: bill.id,
          keterangan: `[BAYAR-GLOBAL:${groupRef}] ${tahap} (${bill.nomorOrder}) dari ${bill.namaPelanggan}`,
          createdBy: user.namaLengkap,
        },
      });

      allocations.push({
        orderId: bill.id,
        nomorOrder: bill.nomorOrder,
        isOpening: bill.isOpening,
        tanggalOrder: bill.tanggalOrder || '-',
        sisaSebelum: curSisa,
        dialokasikan: alloc,
        sisaSesudah: newSisa,
        statusBayar: newStatus,
        noPayment,
      });
      ordPayIdx++;
    }

    const totalAllSebelum = Math.round(
      allUnpaidBills.reduce((s, b) => s + b.sisaTagihan, 0)
    );
    const totalAllocated = allocations.reduce((s, a) => s + a.dialokasikan, 0);
    const totalAllSesudah = Math.max(0, totalAllSebelum - totalAllocated);

    return {
      groupRef,
      pelanggan,
      tanggalBayar: tglBayar,
      metodeBayar,
      totalAllocated,
      totalSisaSebelum: totalAllSebelum,
      totalSisaSesudah: totalAllSesudah,
      allocations,
    };
  });

  await bumpSyncDomains(['finance', 'order']);
  await logGasActivity(
    user.userId,
    user.username,
    'Bayar Global Pelanggan',
    'Finance',
    result.groupRef,
    `Saldo Rp ${result.totalSisaSebelum}`,
    `Bayar Rp ${result.totalAllocated} -> Sisa Rp ${result.totalSisaSesudah}`,
    `Alokasi otomatis ke ${result.allocations.length} nota untuk ${pelanggan}`
  );

  return {
    success: true,
    ...result,
    message: `Pembayaran global ${result.groupRef} sebesar Rp ${result.totalAllocated.toLocaleString('id-ID')} berhasil dialokasikan ke ${result.allocations.length} nota (${pelanggan})!`,
  };
}

async function recalculateOrderPaymentTotals(tx: any, orderId: string, totalTagihan: number) {
  const allPayments = await tx.orderPayment.findMany({ where: { orderId } });
  const totalBayar = allPayments.reduce((sum: number, p: any) => sum + (Number(p.nominal) || 0), 0);
  const sisaTagihan = (totalTagihan || 0) - totalBayar;
  let statusBayar = 'Belum Bayar';
  if (totalBayar >= (totalTagihan || 0) && (totalTagihan || 0) > 0) statusBayar = 'Lunas';
  else if (totalBayar > 0) statusBayar = 'DP / Sebagian';

  await tx.order.update({
    where: { id: orderId },
    data: { totalBayar, sisaTagihan, statusBayar },
  });
  return { totalBayar, sisaTagihan, statusBayar };
}

export async function handleUpdateOrderPayment(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat merevisi pembayaran.');
  }
  const paymentId = String(payload?.paymentId || '').trim();
  if (!paymentId) throw new Error('ID pembayaran tidak valid.');

  const existing = await prisma.orderPayment.findUnique({ where: { id: paymentId } });
  if (!existing) throw new Error('Riwayat pembayaran tidak ditemukan.');

  const ord = await prisma.order.findUnique({ where: { id: existing.orderId } });
  if (!ord) throw new Error('Order terkait tidak ditemukan.');

  const nominal = parseFloat(payload?.nominal);
  if (!Number.isFinite(nominal) || nominal <= 0) {
    throw new Error('Nominal pembayaran harus lebih dari 0.');
  }
  const tahap = String(payload?.tahap || existing.tahap || 'DP').trim();
  const metode = String(payload?.metode || existing.metode || 'Transfer Bank').trim();
  const tanggal = String(payload?.tanggal || existing.tanggal || formatWibDateOnly()).trim().slice(0, 10);
  const catatan = String(payload?.catatan ?? existing.catatan ?? '-').trim() || '-';

  const totals = await prisma.$transaction(async (tx) => {
    await tx.orderPayment.update({
      where: { id: existing.id },
      data: { nominal, tahap, metode, tanggal, catatan },
    });
    await tx.financeBiaya.updateMany({
      where: { noTransaksi: existing.noPayment, refId: existing.orderId },
      data: {
        nominal,
        tanggal,
        keterangan: `Pembayaran ${tahap} dari ${ord.namaPelanggan}`,
      },
    });
    return recalculateOrderPaymentTotals(tx, existing.orderId, ord.totalTagihan || 0);
  });

  await logGasActivity(
    user.userId,
    user.username,
    'Revisi Pembayaran',
    'Finance',
    ord.id,
    `${existing.noPayment}: Rp ${existing.nominal}`,
    `${existing.noPayment}: Rp ${nominal}`,
    `Revisi pembayaran order ${ord.nomorOrder}`
  );

  return {
    success: true,
    message: `Pembayaran ${existing.noPayment} berhasil direvisi menjadi Rp ${nominal.toLocaleString('id-ID')}!`,
    newPaid: totals.totalBayar,
    newSisa: totals.sisaTagihan,
    statusBayar: totals.statusBayar,
  };
}

export async function handleDeleteOrderPayment(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat menghapus pembayaran.');
  }
  const paymentId = typeof payload === 'string' ? payload.trim() : String(payload?.paymentId || '').trim();
  if (!paymentId) throw new Error('ID pembayaran tidak valid.');

  const existing = await prisma.orderPayment.findUnique({ where: { id: paymentId } });
  if (!existing) throw new Error('Riwayat pembayaran tidak ditemukan.');

  const ord = await prisma.order.findUnique({ where: { id: existing.orderId } });
  if (!ord) throw new Error('Order terkait tidak ditemukan.');

  const totals = await prisma.$transaction(async (tx) => {
    await tx.orderPayment.delete({ where: { id: existing.id } });
    await tx.financeBiaya.deleteMany({
      where: { noTransaksi: existing.noPayment, refId: existing.orderId },
    });
    return recalculateOrderPaymentTotals(tx, existing.orderId, ord.totalTagihan || 0);
  });

  await logGasActivity(
    user.userId,
    user.username,
    'Hapus Pembayaran',
    'Finance',
    ord.id,
    `${existing.noPayment}: Rp ${existing.nominal}`,
    'DIHAPUS',
    `Hapus riwayat pembayaran order ${ord.nomorOrder}`
  );

  return {
    success: true,
    message: `Pembayaran ${existing.noPayment} (Rp ${existing.nominal.toLocaleString('id-ID')}) berhasil dihapus!`,
    newPaid: totals.totalBayar,
    newSisa: totals.sisaTagihan,
    statusBayar: totals.statusBayar,
  };
}

export async function handleSoftDeleteOrder(orderId: string, alasan: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat membatalkan pesanan.');
  }
  const ord = await prisma.order.findFirst({ where: { OR: [{ id: orderId }, { nomorOrder: orderId }] } });
  if (!ord) throw new Error('Order tidak ditemukan.');

  await prisma.order.update({
    where: { id: ord.id },
    data: { isDeleted: true, statusOrder: 'Dibatalkan' },
  });
  if (!ord.isDeleted) {
    const readyOrderMap = await getSettingJson<Record<string, Array<{ barangId: string; qty: number }>>>(READY_ORDER_ITEMS_KEY, {});
    const prevLines = readyOrderMap[ord.id];
    if (Array.isArray(prevLines) && prevLines.length > 0) {
      const todayDateOnly = formatWibDateOnly();
      for (const prevLine of prevLines) {
        const inv = await prisma.inventoryItem.findUnique({ where: { id: prevLine.barangId } });
        if (inv && inv.kategori === READY_JERSEY_CATEGORY && inv.status !== 'Dihapus') {
          const restored = Math.max(0, Math.round(Number(inv.stok) || 0) + (Number(prevLine.qty) || 0));
          await prisma.inventoryItem.update({
            where: { id: inv.id },
            data: {
              stok: restored,
              nilaiPersediaan: Math.round(restored * (Number(inv.hargaBeli) || 0)),
              status: restored <= 0 ? 'Habis' : restored <= 3 ? 'Menipis' : 'Aman',
            },
          });
          await prisma.inventoryMutasi.create({
            data: {
              tanggal: todayDateOnly,
              barangId: inv.id,
              jenis: 'Masuk (Batal Order Ready)',
              jumlah: prevLine.qty,
              satuan: 'Pcs',
              refTransaksi: ord.nomorOrder,
              operator: user.namaLengkap,
              catatan: `Kembalikan stok karena order ${ord.nomorOrder} dibatalkan`,
            },
          });
        }
      }
      delete readyOrderMap[ord.id];
      await setSettingJson(READY_ORDER_ITEMS_KEY, readyOrderMap);
      await bumpSyncDomains(['inventory', 'order', 'stage']);
    }
  }
  await setSettingJson('WS_REV_ORDER', String(Date.now()));
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ORDER_DELETE',
    orderId: ord.id,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId: ord.id },
  });
  if (String(ord.tipeOrder || '').toLowerCase() === 'offline') {
    await publishRealtimeEvent({
      channel: 'artees:ws:offline',
      type: 'OFFLINE_ORDER_DELETE',
      orderId: ord.id,
      actorUserId: user.userId,
      actorName: user.namaLengkap,
      payload: { orderId: ord.id },
    });
  }
  await logGasActivity(user.userId, user.username, 'Batalkan Order', 'Order', ord.id, 'Aktif', 'Dibatalkan', alasan || 'Pembatalan pesanan');
  return { success: true, message: 'Pesanan berhasil dibatalkan (Soft Delete).' };
}

export async function handleUploadOrderPhoto(args: unknown[], cookieUser?: GasUser | null) {
  const [orderId, slotKey, base64Data, mimeType, , token] = args as [string, string, string, string?, string?, string?];
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengunggah atau mengganti foto pesanan.');
  }
  if (!orderId || !slotKey || !base64Data) throw new Error('Parameter upload tidak lengkap.');

  const slotMap: Record<string, string> = {
    fotoDepan: 'fotoDepan',
    fotoBelakang: 'fotoBelakang',
    fotoKerah: 'fotoKerah',
    fotoBawah: 'fotoBawah',
  };
  const col = slotMap[slotKey];
  if (!col) throw new Error('Slot foto tidak valid.');

  const safeDataUri = sanitizeAndValidateMediaInput(base64Data, 'RASTER_IMAGE_ONLY', {
    mimeHint: mimeType || 'image/jpeg',
    allowEmpty: false,
  });
  const firstItem = await prisma.orderItem.findFirst({ where: { orderId }, select: { id: true } });
  if (firstItem) {
    await prisma.orderItem.update({ where: { id: firstItem.id }, data: { [col]: safeDataUri } });
  }
  await logGasActivity(user.userId, user.username, 'Upload Foto ' + slotKey, 'Order', orderId, '-', 'Saved', 'Upload referensi foto');
  try {
    const snapshot = await buildSafeWorksheetOrderSnapshot(orderId);
    if (snapshot) {
      await publishRealtimeEvent({
        channel: 'artees:ws:online',
        type: 'ORDER_UPSERT',
        orderId,
        actorUserId: user.userId,
        actorName: user.namaLengkap,
        payload: { orderId, isEdit: true, orderSnapshot: snapshot },
      });
    }
  } catch (rtErr) {
    console.error('[RealtimeOrderPhotoError]', rtErr);
  }
  return { success: true, message: 'Foto referensi berhasil diunggah!', fileId: 'NEON-IMG', url: safeDataUri, slotKey, orderId };
}

export async function handleReturOrder(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat memproses retur order.');

  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.orderId }] },
    include: { items: true },
  });
  if (!ord) throw new Error('Order tidak ditemukan.');
  if (ord.statusOrder === 'Retur') throw new Error(`Order ${ord.nomorOrder} sudah berstatus Retur.`);

  const todayStr = formatWibDateOnly();
  const compactDate = formatWibCompactDate();
  const alasan = String(payload.alasan || 'Retur Marketplace / Paket Kembali').trim();

  await prisma.order.update({
    where: { id: ord.id },
    data: { sisaTagihan: 0, statusBayar: 'Retur', statusOrder: 'Retur' },
  });

  let insertedCount = 0;
  if (ord.items.length > 0) {
    for (const it of ord.items) {
      const qty = it.totalPcs || 1;
      const hargaSat = it.hargaSatuan || Math.round((ord.totalTagihan || 0) / Math.max(1, ord.totalPcs || 1));
      await prisma.returStock.create({
        data: {
          id: `RET-${compactDate}-${makeRand3()}-${Math.floor(Math.random() * 99)}`,
          tanggalRetur: todayStr,
          orderId: ord.id,
          noOrder: ord.nomorOrder,
          pelanggan: ord.namaPelanggan || '-',
          namaModel: it.namaModel || 'Jersey Custom',
          bahan: it.materialKain || '-',
          ukuran: extractItemSizeStr(it.ukuran),
          qtyAwal: qty,
          qtySisa: qty,
          hargaEst: Math.round(hargaSat),
          alasanRetur: alasan,
          status: 'Siap Jual',
          hargaJualUlang: 0,
          tglTerjual: '-',
          catatan: payload.catatan || '-',
          isDeleted: false,
          fotoDepan: it.fotoDepan || '',
        },
      });
      insertedCount += qty;
    }
  } else {
    const qty = ord.totalPcs || 1;
    await prisma.returStock.create({
      data: {
        id: `RET-${compactDate}-${makeRand3()}`,
        tanggalRetur: todayStr,
        orderId: ord.id,
        noOrder: ord.nomorOrder,
        pelanggan: ord.namaPelanggan || '-',
        namaModel: 'Jersey Custom',
        bahan: '-',
        ukuran: '-',
        qtyAwal: qty,
        qtySisa: qty,
        hargaEst: Math.round((ord.totalTagihan || 0) / Math.max(1, qty)),
        alasanRetur: alasan,
        status: 'Siap Jual',
        hargaJualUlang: 0,
        tglTerjual: '-',
        catatan: payload.catatan || '-',
        isDeleted: false,
        fotoDepan: '',
      },
    });
    insertedCount = qty;
  }

  await logGasActivity(user.userId, user.username, 'Retur Order Marketplace', 'Order', ord.id, 'Aktif', `Retur (${insertedCount} Pcs)`, alasan);
  return { success: true, message: `Order ${ord.nomorOrder} ditandai Retur! ${insertedCount} Pcs otomatis masuk ke Stok Barang Jadi (Ex-Retur).` };
}

export async function handleGetReturStock(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);
  return withServerMicroCache(`returStock:${canSeeFinance ? 'fin' : 'nofin'}`, ['inventory', 'order'], 60000, async () => {
    const [rows, returPhotoMap] = await Promise.all([
      prisma.returStock.findMany({
        where: { isDeleted: false },
        select: {
          id: true,
          tanggalRetur: true,
          orderId: true,
          noOrder: true,
          pelanggan: true,
          namaModel: true,
          bahan: true,
          ukuran: true,
          qtyAwal: true,
          qtySisa: true,
          hargaEst: true,
          alasanRetur: true,
          status: true,
          hargaJualUlang: true,
          tglTerjual: true,
          catatan: true,
        },
        orderBy: { id: 'desc' },
      }),
      getReturPhotoMetaMap(),
    ]);
    let siapJualPcs = 0;
    let terjualUlangPcs = 0;
    let terjualUlangOmzet = 0;
    let rusakPcs = 0;

    const items = rows.map((r) => {
      if (r.status === 'Rusak') {
        rusakPcs += r.qtyAwal;
      } else {
        siapJualPcs += r.qtySisa;
        terjualUlangPcs += Math.max(0, r.qtyAwal - r.qtySisa);
        terjualUlangOmzet += Math.round(r.hargaJualUlang || 0);
      }
      return {
        returId: r.id,
        tanggalRetur: r.tanggalRetur,
        orderId: r.orderId,
        noOrder: r.noOrder,
        pelanggan: r.pelanggan,
        namaModel: r.namaModel,
        bahan: r.bahan || '-',
        ukuran: r.ukuran || '-',
        qtyAwal: r.qtyAwal,
        qtySisa: r.qtySisa,
        hargaEst: canSeeFinance ? Math.round(r.hargaEst || 0) : 0,
        alasanRetur: r.alasanRetur || '-',
        status: r.status,
        hargaJualUlang: canSeeFinance ? Math.round(r.hargaJualUlang || 0) : 0,
        tglTerjual: r.tglTerjual || '-',
        catatan: r.catatan || '-',
        fotoDepan: returPhotoMap[r.id] || '',
      };
    });

    return {
      hidePrices: !canSeeFinance,
      kpi: {
        siapJualPcs,
        terjualUlangPcs,
        terjualUlangOmzet: canSeeFinance ? terjualUlangOmzet : 0,
        rusakPcs,
      },
      items,
    };
  });
}

export async function handleJualUlangRetur(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const item = await prisma.returStock.findUnique({ where: { id: payload.returId } });
  if (!item) throw new Error('Stok barang retur tidak ditemukan.');

  const qtyJual = parseInt(payload.qtyJual, 10) || 0;
  const nominalTotal = Math.round(parseFloat(payload.nominalTotal) || 0);
  if (qtyJual <= 0 || qtyJual > item.qtySisa) {
    throw new Error(`Jumlah terjual tidak valid (sisa stok ready: ${item.qtySisa} Pcs).`);
  }
  if (nominalTotal <= 0) throw new Error('Nominal penjualan ulang wajib > 0.');

  const newSisa = item.qtySisa - qtyJual;
  const newStatus = newSisa <= 0 ? 'Terjual Habis' : 'Terjual Sebagian';
  const todayStr = formatWibDateOnly();
  const compactDate = formatWibCompactDate();

  await prisma.$transaction([
    prisma.returStock.update({
      where: { id: item.id },
      data: { qtySisa: newSisa, status: newStatus, hargaJualUlang: (item.hargaJualUlang || 0) + nominalTotal, tglTerjual: todayStr },
    }),
    prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: item.noOrder,
        tanggal: todayStr,
        jenisArus: 'Pemasukan',
        kategori: 'Penjualan Stok Retur',
        nominal: nominalTotal,
        refId: item.id,
        keterangan: `Jual ulang stok retur ${item.namaModel} (${qtyJual} Pcs) • ${payload.pembeli || 'Umum'}`,
        createdBy: user.namaLengkap,
      },
    }),
  ]);

  await logGasActivity(user.userId, user.username, 'Jual Ulang Stok Retur', 'Inventory', item.id, `${item.qtySisa} Pcs`, `${newSisa} Pcs`, `Terjual ${qtyJual} Pcs (Rp ${nominalTotal})`);
  return { success: true, message: `Penjualan ulang ${qtyJual} Pcs (Rp ${nominalTotal.toLocaleString('id-ID')}) berhasil dicatat ke Kas!` };
}

export async function handleMarkReturRusak(returId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const item = await prisma.returStock.findUnique({ where: { id: returId } });
  if (!item) throw new Error('Data retur tidak ditemukan.');
  await prisma.returStock.update({ where: { id: returId }, data: { qtySisa: 0, status: 'Rusak' } });
  await logGasActivity(user.userId, user.username, 'Tandai Retur Rusak', 'Inventory', returId, 'Siap Jual', 'Rusak', 'Barang retur tidak layak jual');
  return { success: true, message: 'Barang retur ditandai sebagai Rusak / Reject.' };
}

export async function handleUploadReturPhoto(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  const item = await prisma.returStock.findUnique({ where: { id: payload.returId } });
  if (!item) throw new Error('Data retur tidak ditemukan.');
  const dataUri = validateAndNormalizeDataUri(payload?.base64Data, 'RASTER_IMAGE_ONLY', {
    mimeHint: payload?.mimeType || 'image/jpeg',
  }).dataUri;
  await prisma.returStock.update({ where: { id: item.id }, data: { fotoDepan: dataUri } });
  await logGasActivity(user.userId, user.username, 'Upload Foto Retur', 'Inventory', item.id, '-', 'Saved', 'Upload foto depan barang retur');
  return { success: true, message: 'Foto produk retur berhasil diunggah!', url: dehydrateRawPhotoValue(dataUri, { type: 'retur', id: item.id }) };
}

export async function handleGetCustomers(query: string | undefined, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const [rows, orders, makloonInvoices] = await Promise.all([
    prisma.customer.findMany({ orderBy: { totalOrder: 'desc' } }),
    prisma.order.findMany({
      where: { isDeleted: false, NOT: { statusOrder: 'Dibatalkan' } },
      select: {
        id: true,
        nomorOrder: true,
        tanggalOrder: true,
        tipeOrder: true,
        jenisPesanan: true,
        totalPcs: true,
        totalTagihan: true,
        sisaTagihan: true,
        statusOrder: true,
        namaPelanggan: true,
        nomorWa: true,
      },
    }),
    prisma.makloonInvoice.findMany({
      where: { isDeleted: false },
      select: {
        id: true,
        noInvoice: true,
        tanggal: true,
        klien: true,
        noWa: true,
        totalTagihan: true,
        sisaTagihan: true,
        statusBayar: true,
        namaPo: true,
      },
    }),
  ]);

  const statsByName: Record<string, any> = {};
  const statsByWa: Record<string, any> = {};
  const todayMs = new Date().setHours(0, 0, 0, 0);

  for (const ord of orders) {
    const oNama = (ord.namaPelanggan || '').trim();
    if (!oNama || oNama === '-') continue;
    const oWa = (ord.nomorWa || '').replace(/\D/g, '');
    const oTglYmd = (ord.tanggalOrder || '').trim().slice(0, 10);
    const oRec = {
      orderId: ord.id,
      nomorOrder: ord.nomorOrder,
      tanggal: oTglYmd || '-',
      tipeOrder: ord.tipeOrder || 'Online',
      totalPcs: ord.totalPcs || 0,
      totalTagihan: ord.totalTagihan || 0,
      sisaTagihan: Math.max(0, ord.sisaTagihan || 0),
      statusOrder: ord.statusOrder || '-',
    };
    const key = oNama.toLowerCase();
    if (!statsByName[key]) {
      statsByName[key] = { orderCount: 0, totalPcs: 0, totalOmzet: 0, totalPiutang: 0, lastDate: '', orders: [] };
    }
    const stN = statsByName[key];
    const isOpeningRec = isOpeningReceivableOrder(ord);
    if (!isOpeningRec) {
      stN.orderCount++;
      stN.totalPcs += oRec.totalPcs;
      stN.totalOmzet += oRec.totalTagihan;
      if (oTglYmd && oTglYmd > stN.lastDate) stN.lastDate = oTglYmd;
    }
    stN.totalPiutang += oRec.sisaTagihan;
    stN.orders.push(oRec);
    if (oWa.length >= 8) {
      const waKey = oWa.replace(/^62|^0/, '');
      if (!statsByWa[waKey]) statsByWa[waKey] = stN;
    }
  }

  for (const mkl of makloonInvoices) {
    const mNama = (mkl.klien || '').trim();
    if (!mNama || mNama === '-') continue;
    const mWa = (mkl.noWa || '').replace(/\D/g, '');
    const mTglYmd = (mkl.tanggal || '').trim().slice(0, 10);
    const mRec = {
      orderId: mkl.id,
      nomorOrder: mkl.noInvoice,
      tanggal: mTglYmd || '-',
      tipeOrder: 'Invoice Makloon',
      totalPcs: 0,
      totalTagihan: mkl.totalTagihan || 0,
      sisaTagihan: Math.max(0, mkl.sisaTagihan || 0),
      statusOrder: mkl.statusBayar || 'Belum Lunas',
    };
    const key = mNama.toLowerCase();
    if (!statsByName[key]) {
      statsByName[key] = { orderCount: 0, totalPcs: 0, totalOmzet: 0, totalPiutang: 0, lastDate: '', orders: [] };
    }
    const stN = statsByName[key];
    stN.orderCount++;
    stN.totalOmzet += mRec.totalTagihan;
    stN.totalPiutang += mRec.sisaTagihan;
    if (mTglYmd && mTglYmd > stN.lastDate) stN.lastDate = mTglYmd;
    stN.orders.push(mRec);
    if (mWa.length >= 8) {
      const waKey = mWa.replace(/^62|^0/, '');
      if (!statsByWa[waKey]) statsByWa[waKey] = stN;
    }
  }

  const q = String(query || '').toLowerCase().trim();
  const customers = [];
  for (const r of rows) {
    if (q) {
      const hit =
        r.namaPelanggan.toLowerCase().includes(q) ||
        (r.nomorWa || '').toLowerCase().includes(q) ||
        (r.platformUtama || '').toLowerCase().includes(q) ||
        (r.akunToko || '').toLowerCase().includes(q);
      if (!hit) continue;
    }
    const waClean = (r.nomorWa || '').replace(/\D/g, '').replace(/^62|^0/, '');
    const stat =
      statsByName[r.namaPelanggan.trim().toLowerCase()] ||
      (waClean ? statsByWa[waClean] : null) ||
      { orderCount: 0, totalPcs: 0, totalOmzet: 0, totalPiutang: 0, lastDate: '', orders: [] };
    const finalTotalOrder = Math.max(r.totalOrder || 0, stat.orderCount);
    let daysSince: number | null = null;
    if (stat.lastDate && /^\d{4}-\d{2}-\d{2}$/.test(stat.lastDate)) {
      const [y, m, d] = stat.lastDate.split('-').map(Number);
      daysSince = Math.max(0, Math.floor((todayMs - new Date(y, m - 1, d).getTime()) / 86400000));
    }
    const tier = finalTotalOrder >= 5 || stat.totalOmzet >= 5000000 ? 'VIP' : finalTotalOrder >= 2 ? 'REPEAT' : 'BARU';
    const mpShop = resolvePrivateMarketplaceShop(r);
    customers.push({
      customerId: r.id,
      namaPelanggan: r.namaPelanggan,
      nomorWa: r.nomorWa || '-',
      platformUtama: r.platformUtama || 'Shopee',
      akunToko: r.akunToko || '-',
      isPrivateMarketplace: !!mpShop,
      shopLabel: mpShop ? mpShop.shortLabel : '',
      alamat: r.alamat || '-',
      catatan: r.catatan || '-',
      totalOrder: finalTotalOrder,
      totalPcs: stat.totalPcs,
      totalOmzet: stat.totalOmzet,
      totalPiutang: stat.totalPiutang,
      lastOrderDate: stat.lastDate || '-',
      daysSinceLastOrder: daysSince,
      tier,
      recentOrders: stat.orders.slice(-8).reverse(),
    });
  }

  return { customers };
}

export async function handleSaveCustomer(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const now = formatWibDateTime();
  const compactDate = formatWibCompactDate();

  if (payload?.customerId) {
    await prisma.customer.update({
      where: { id: payload.customerId },
      data: {
        namaPelanggan: payload.namaPelanggan,
        nomorWa: payload.nomorWa || '-',
        platformUtama: payload.platformUtama || 'Shopee',
        akunToko: payload.akunToko || '-',
        alamat: payload.alamat || '-',
        catatan: payload.catatan || '-',
      },
    });
    return { success: true, message: 'Data pelanggan berhasil diperbarui!', customerId: payload.customerId };
  }
  const custId = `CUST-${compactDate}-${Math.floor(Math.random() * 10000)}`;
  await prisma.customer.create({
    data: {
      id: custId,
      namaPelanggan: payload.namaPelanggan,
      nomorWa: payload.nomorWa || '-',
      platformUtama: payload.platformUtama || 'Shopee',
      akunToko: payload.akunToko || '-',
      alamat: payload.alamat || '-',
      catatan: payload.catatan || '-',
      totalOrder: 1,
      createdAt: now,
      createdBy: user.namaLengkap,
    },
  });
  return { success: true, message: 'Pelanggan baru berhasil ditambahkan!', customerId: custId };
}

export async function handleDeleteCustomer(customerId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const cust = await prisma.customer.findUnique({ where: { id: customerId } });
  if (!cust) throw new Error('Pelanggan tidak ditemukan.');
  await prisma.customer.delete({ where: { id: customerId } });
  await logGasActivity(user.userId, user.username, 'Hapus Pelanggan CRM', 'CRM', customerId, cust.namaPelanggan, '-', 'Menghapus data pelanggan tetap');
  return { success: true, message: `Pelanggan "${cust.namaPelanggan}" berhasil dihapus dari database CRM!` };
}
