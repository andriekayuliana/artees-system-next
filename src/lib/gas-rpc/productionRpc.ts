import crypto from 'crypto';
import type { jsPDF as JsPDFDoc } from 'jspdf';
import { prisma } from '@/lib/prisma';
import {
  GasUser,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  isKepalaProduksiRole,
  isProductionSupervisorOrAdminRole,
  isOpeningReceivableOrder,
  formatWibDateTime,
  formatWibDateOnly,
  formatWibCompactDate,
  formatWibTimeOnly,
  makeRand3,
  logGasActivity,
  getSettingJson,
  setSettingJson,
  getSyncDomains,
  bumpSyncDomains,
} from './context';
import { publishRealtimeEvent, nextRealtimeSeq } from '@/lib/realtime/ablyServer';
import {
  getOrderItemPhotoMetaMap,
  dehydrateRawPhotoValue,
  parseMediaRefFromUrl,
  withServerMicroCache,
  OrderItemPhotoUrls,
} from './mediaCache';
import { READY_ORDER_ITEMS_KEY } from './inventoryRpc';

const ORDER_ITEM_LIGHT_SELECT = {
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
} as const;

function isWorksheetProductionSupervisor(role?: string): boolean {
  return isOwnerRole(role) || isKepalaProduksiRole(role);
}

function assertStageRolePermission(user: GasUser, allowedRole: string, stageLabel: string) {
  const r = (user.role || '').toUpperCase();
  // Admin can operate PACKING (KIRIM) on Worksheet, while DESAIN/SUBLIM/QC/CUTTING are restricted to Owner, Kepala Produksi, and stage specialists
  if (allowedRole === 'PACKING') {
    if (isProductionSupervisorOrAdminRole(r)) return;
  } else if (isWorksheetProductionSupervisor(r)) {
    return;
  }
  if (r !== allowedRole) {
    throw new Error(`Akses ditolak: Anda tidak berwenang mengubah status bagian ${stageLabel}.`);
  }
}

function extractSuratJalanColors(text: string): string {
  if (!text) return '';
  const matches = String(text).toUpperCase().match(/\b(PUTIH|HITAM|MERAH|NAVY|KUNING)\b/g);
  if (!matches || matches.length === 0) return '';
  return Array.from(new Set(matches)).join(' / ');
}

function extractSuratJalanUrgent(text: string): string {
  return /\bURGENT\b/i.test(String(text || '')) ? 'URGENT' : '';
}

function formatSuratJalanSize(rawSize?: string | null): string {
  if (!rawSize) return '-';
  const s = String(rawSize).trim();
  if (s.startsWith('{')) {
    try {
      const obj = JSON.parse(s);
      if (obj.ukuran) return String(obj.ukuran).trim().replace(/\s*\(Dewasa\)/gi, '').trim() || '-';
      const parts = Object.keys(obj)
        .filter((k) => Number(obj[k]) > 0)
        .map((k) => `${k}(${obj[k]})`);
      return parts.length ? parts.join(', ') : '-';
    } catch { }
  }
  return s.replace(/\s*\(Dewasa\)/gi, '').trim() || '-';
}

export async function handleGetWorksheetSyncStatus(token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const [stageRevLegacy, orderRevLegacy, domains] = await Promise.all([
    getSettingJson<string>('WS_REV_STAGE', '0'),
    getSettingJson<string>('WS_REV_ORDER', '0'),
    getSyncDomains(),
  ]);
  const stageRev = Number(domains.stage) >= Number(stageRevLegacy) ? domains.stage : stageRevLegacy;
  const orderRev = Number(domains.order) >= Number(orderRevLegacy) ? domains.order : orderRevLegacy;
  domains.stage = stageRev;
  domains.order = orderRev;
  return { stageRev, orderRev, globalRev: domains.global, domains };
}

async function bumpStageRev() {
  await Promise.all([
    setSettingJson('WS_REV_STAGE', String(Date.now())),
    bumpSyncDomains(['stage', 'dashboard']),
  ]);
}

export type ItemStagePartsFlags = {
  sublim?: Record<string, boolean>;
  qc?: Record<string, boolean>;
};

export type ItemStageFlags = {
  sublim: boolean;
  qc: boolean;
  packing: boolean;
  parts?: ItemStagePartsFlags;
};

function sanitizeStageParts(rawParts: any): ItemStagePartsFlags | undefined {
  if (!rawParts || typeof rawParts !== 'object') return undefined;
  const out: ItemStagePartsFlags = {};
  for (const sk of ['sublim', 'qc'] as const) {
    if (rawParts[sk] && typeof rawParts[sk] === 'object') {
      const m: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(rawParts[sk])) {
        if (v) m[String(k)] = true;
      }
      if (Object.keys(m).length > 0) out[sk] = m;
    }
  }
  return out.sublim || out.qc ? out : undefined;
}

function parseMakloonItemKomponenList(catatanItem?: string | null): string[] {
  const defaults = ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
  const m = String(catatanItem || '').match(/\[Komponen:\s*([^\]]+)\]/i);
  if (!m) return defaults;
  const list = m[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : defaults;
}

export function parseItemStageUnits(rawStageProgress?: string | null, qtyRaw?: number | null) {
  const qty = Math.max(1, Number(qtyRaw) || 1);
  let base: ItemStageFlags = { sublim: false, qc: false, packing: false };
  let rawUnits: any[] | null = null;
  let hasProgressData = false;
  try {
    if (rawStageProgress && rawStageProgress.startsWith('{')) {
      hasProgressData = true;
      const parsed = JSON.parse(rawStageProgress);
      const baseParts = sanitizeStageParts(parsed.parts);
      base = {
        sublim: !!parsed.sublim,
        qc: !!parsed.qc,
        packing: !!parsed.packing,
        ...(baseParts ? { parts: baseParts } : {}),
      };
      if (Array.isArray(parsed.units)) rawUnits = parsed.units;
    }
  } catch { }

  const units: ItemStageFlags[] = [];
  let sublimCount = 0;
  let qcCount = 0;
  let packingCount = 0;

  for (let u = 0; u < qty; u++) {
    const src = rawUnits && rawUnits[u] ? rawUnits[u] : base;
    const uParts = sanitizeStageParts(src.parts);
    const flags: ItemStageFlags = {
      sublim: !!src.sublim,
      qc: !!src.qc,
      packing: !!src.packing,
      ...(uParts ? { parts: uParts } : {}),
    };
    if (flags.sublim) sublimCount++;
    if (flags.qc) qcCount++;
    if (flags.packing) packingCount++;
    units.push(flags);
  }

  return {
    qty,
    base,
    units,
    counts: {
      sublim: sublimCount,
      qc: qcCount,
      packing: packingCount,
      any: hasProgressData || sublimCount > 0 || qcCount > 0 || packingCount > 0,
    },
  };
}

export interface DesainFlagMeta {
  roleKey: 'OWNER' | 'KEPALA_PRODUKSI' | 'SUBLIM' | 'ADMIN';
  actorName: string;
  updatedAt?: string;
}

export function resolveDesainRoleKey(role?: string): DesainFlagMeta['roleKey'] {
  const r = String(role || '').toUpperCase();
  if (isOwnerRole(r)) return 'OWNER';
  if (isKepalaProduksiRole(r)) return 'KEPALA_PRODUKSI';
  if (r === 'SUBLIM' || r === 'OPERATOR_SUBLIM') return 'SUBLIM';
  return 'ADMIN';
}

export function buildItemUnitStates(
  ordId: string,
  ordDesainSent: boolean,
  item: { id: string; totalPcs?: number | null; stageProgress?: string | null },
  desainMap: Record<string, boolean>,
  desainMetaMap?: Record<string, DesainFlagMeta>,
) {
  const parsed = parseItemStageUnits(item.stageProgress, item.totalPcs);
  const itemLevelFlag = desainMap[`${ordId}__${item.id}`];
  const orderLevelFlag = ordDesainSent || desainMap[ordId];
  const itemLevelMeta = desainMetaMap?.[`${ordId}__${item.id}`];
  const orderLevelMeta = desainMetaMap?.[ordId];

  const unitStates = parsed.units.map((flags, u) => {
    const unitId = `${item.id}__u${u}`;
    const unitFlag = desainMap[`${ordId}__${unitId}`];
    const unitMeta = desainMetaMap?.[`${ordId}__${unitId}`];
    const desainSent =
      unitFlag !== undefined
        ? !!unitFlag
        : itemLevelFlag !== undefined
          ? !!itemLevelFlag
          : !!orderLevelFlag;
    const resolvedMeta = desainSent ? (unitMeta || itemLevelMeta || orderLevelMeta || null) : null;
    return {
      unitIndex: u,
      unitId,
      desainSent,
      desainByRole: resolvedMeta?.roleKey || '',
      desainByName: resolvedMeta?.actorName || '',
      stageProgress: flags,
    };
  });

  return {
    ...parsed,
    unitStates,
  };
}

export async function handleToggleDesainSent(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const r = (user.role || '').toUpperCase();
  if (!isWorksheetProductionSupervisor(r) && r !== 'SUBLIM') {
    throw new Error('Akses ditolak: Hanya Owner, Kepala Produksi, atau Operator Printing/Sublim yang dapat mengubah status desain.');
  }
  const orderId = String(payload?.orderId || '').trim();
  if (!orderId) throw new Error('Order ID tidak valid.');
  const itemId = String(payload?.itemId || '').trim();
  const flagKey = itemId ? `${orderId}__${itemId}` : orderId;

  const [map, metaMap] = await Promise.all([
    getSettingJson<Record<string, boolean>>('WORKSHEET_DESAIN_FLAGS_JSON', {}),
    getSettingJson<Record<string, DesainFlagMeta>>('WORKSHEET_DESAIN_META_JSON', {}),
  ]);
  const nextVal = payload?.desainSent !== undefined ? !!payload.desainSent : !map[flagKey];
  const roleKey = resolveDesainRoleKey(user.role);
  const actorName = user.namaLengkap || user.username || '-';

  if (itemId) {
    map[flagKey] = nextVal;
  } else {
    if (nextVal) map[flagKey] = true;
    else delete map[flagKey];
  }
  if (nextVal) {
    metaMap[flagKey] = { roleKey, actorName, updatedAt: formatWibDateTime() };
  } else {
    delete metaMap[flagKey];
  }

  let nextOrderDesainSent: boolean | null = itemId ? null : nextVal;
  if (itemId) {
    const ord = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        desainSent: true,
        items: { select: { id: true, totalPcs: true, stageProgress: true } },
      },
    });
    if (ord && ord.items.length > 0) {
      if (!nextVal && (ord.desainSent || map[orderId])) {
        // Materialize sibling units that previously inherited order-level desainSent before clearing order-level flag
        const inheritedMeta = metaMap[orderId];
        for (const it of ord.items) {
          const parsedBefore = buildItemUnitStates(ord.id, !!ord.desainSent, it, { ...map, [flagKey]: true });
          for (const us of parsedBefore.unitStates) {
            if (us.unitId !== itemId && it.id !== itemId && us.desainSent && map[`${ord.id}__${us.unitId}`] === undefined) {
              map[`${ord.id}__${us.unitId}`] = true;
              if (inheritedMeta && !metaMap[`${ord.id}__${us.unitId}`]) {
                metaMap[`${ord.id}__${us.unitId}`] = inheritedMeta;
              }
            }
          }
        }
        delete map[orderId];
        delete metaMap[orderId];
        nextOrderDesainSent = false;
      } else if (nextVal) {
        const allUnitsDesainOk = ord.items.every((it) =>
          buildItemUnitStates(ord.id, false, it, map).unitStates.every((us) => us.desainSent),
        );
        if (allUnitsDesainOk) {
          nextOrderDesainSent = true;
          metaMap[orderId] = { roleKey, actorName, updatedAt: formatWibDateTime() };
        }
      }
    }
  } else if (nextVal && !itemId) {
    metaMap[orderId] = { roleKey, actorName, updatedAt: formatWibDateTime() };
  }

  await Promise.all([
    setSettingJson('WORKSHEET_DESAIN_FLAGS_JSON', map),
    setSettingJson('WORKSHEET_DESAIN_META_JSON', metaMap),
  ]);
  if (nextOrderDesainSent !== null) {
    await prisma.order.updateMany({ where: { id: orderId }, data: { desainSent: nextOrderDesainSent } });
  }
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_DESAIN_PATCH',
    orderId,
    actorUserId: user.userId,
    actorName,
    payload: {
      orderId,
      itemId,
      desainSent: nextVal,
      desainByRole: nextVal ? roleKey : '',
      desainByName: nextVal ? actorName : '',
    },
  });
  return {
    status: 'success',
    orderId,
    itemId,
    desainSent: nextVal,
    desainByRole: nextVal ? roleKey : '',
    desainByName: nextVal ? actorName : '',
    message: nextVal ? `Desain ditandai OK oleh ${actorName}.` : 'Tanda kirim desain dibatalkan.',
  };
}

export async function handleToggleCuttingFlag(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const r = (user.role || '').toUpperCase();
  if (!isWorksheetProductionSupervisor(r) && !['CUTTING', 'SUBLIM', 'QC'].includes(r)) {
    throw new Error('Akses ditolak: Anda tidak berwenang mengubah status Cutting.');
  }
  const orderId = String(payload?.orderId || '').trim();
  if (!orderId) throw new Error('Order ID tidak valid.');

  const map = await getSettingJson<Record<string, boolean>>('WORKSHEET_CUTTING_FLAGS_JSON', {});
  const nextVal = payload?.cuttingDone !== undefined ? !!payload.cuttingDone : !map[orderId];
  if (nextVal) map[orderId] = true;
  else delete map[orderId];
  await setSettingJson('WORKSHEET_CUTTING_FLAGS_JSON', map);
  await prisma.order.updateMany({ where: { id: orderId }, data: { cuttingDone: nextVal } });
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_CUTTING_PATCH',
    orderId,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId, cuttingDone: nextVal },
  });
  return {
    status: 'success',
    orderId,
    cuttingDone: nextVal,
    message: nextVal ? 'Cutting ditandai selesai (CUTTING OK).' : 'Tanda Cutting dibatalkan.',
  };
}

export async function handleToggleMakloonPartFlag(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const r = (user.role || '').toUpperCase();
  if (!isWorksheetProductionSupervisor(r) && !['SUBLIM', 'QC', 'CUTTING'].includes(r)) {
    throw new Error('Akses ditolak: Anda tidak berwenang mengubah penanda komponen Makloon.');
  }
  const orderId = String(payload?.orderId || '').trim();
  const stage = String(payload?.stage || '').trim().toLowerCase();
  const part = String(payload?.part || '').trim();
  if (!orderId || (stage !== 'print' && stage !== 'qc') || !part) {
    throw new Error('Parameter komponen Makloon tidak lengkap.');
  }

  const map = await getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_PARTS_JSON', {});
  if (!map[orderId] || typeof map[orderId] !== 'object') map[orderId] = { print: {}, qc: {} };
  if (!map[orderId][stage] || typeof map[orderId][stage] !== 'object') map[orderId][stage] = {};
  const nextVal = payload?.done !== undefined ? !!payload.done : !map[orderId][stage][part];
  if (nextVal) map[orderId][stage][part] = true;
  else delete map[orderId][stage][part];
  await setSettingJson('WORKSHEET_MAKLOON_PARTS_JSON', map);
  await prisma.order.updateMany({ where: { id: orderId }, data: { makloonPartsJson: JSON.stringify(map[orderId]) } });
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_MAKLOON_PART_PATCH',
    orderId,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId, stage, part, done: nextVal },
  });
  return {
    status: 'success',
    orderId,
    stage,
    part,
    done: nextVal,
    message: (stage === 'print' ? 'PRINT ' : 'QC ') + part + (nextVal ? ' ditandai selesai.' : ' dibatalkan.'),
  };
}

/**
 * Summarizes stage completion tags ([S:OK], [Q:OK], [P:OK]) stored on Offline
 * OrderNameset rows, deduplicating identical rows on 1-pcs orders just like
 * the Offline worksheet does.
 */
function summarizeOfflineNamesetProgress(
  namesets: Array<{ namaPemain?: string | null; nomorPunggung?: string | null; ukuran?: string | null; keterangan?: string | null }> | undefined | null,
  ordPcs: number
) {
  const rows = Array.isArray(namesets) ? namesets : [];
  if (rows.length === 0) {
    return { hasNamesetProgress: false, sublimCount: 0, qcCount: 0, packingCount: 0 };
  }
  let sublimCount = 0;
  let qcCount = 0;
  let packingCount = 0;
  const seen = new Set<string>();
  let uniqueRows = 0;
  for (const ns of rows) {
    if (ordPcs === 1) {
      const k = `${String(ns.namaPemain || '-').trim()}|${String(ns.nomorPunggung || '-').trim()}|${String(ns.ukuran || '-').trim()}`.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
    }
    uniqueRows++;
    const ket = String(ns.keterangan || '');
    if (ket.includes('[S:OK]')) sublimCount++;
    if (ket.includes('[Q:OK]')) qcCount++;
    if (ket.includes('[P:OK]')) packingCount++;
  }
  const cap = ordPcs > 0 ? ordPcs : uniqueRows;
  sublimCount = Math.min(cap, sublimCount);
  qcCount = Math.min(cap, qcCount);
  packingCount = Math.min(cap, packingCount);
  return {
    hasNamesetProgress: sublimCount > 0 || qcCount > 0 || packingCount > 0,
    sublimCount,
    qcCount,
    packingCount,
  };
}

export function resolveReadyStockIdForWorksheetItem(
  savedReadyLines: any[],
  itemId: string,
  idx: number
): string {
  if (!Array.isArray(savedReadyLines) || savedReadyLines.length === 0) return '';
  const hasExplicitKeys = savedReadyLines.some(
    (rl: any) => rl?.itemId || typeof rl?.itemIndex === 'number'
  );
  const matched =
    savedReadyLines.find((rl: any) => {
      if (rl?.itemId) return rl.itemId === itemId;
      return typeof rl?.itemIndex === 'number' && rl.itemIndex === idx;
    }) || (!hasExplicitKeys ? savedReadyLines[idx] : undefined);
  return String(matched?.barangId || '').trim();
}

function formatWorksheetOrderRecord(
  ord: any,
  opts: {
    canSeeFinance: boolean;
    desainMap: Record<string, boolean>;
    desainMetaMap?: Record<string, DesainFlagMeta>;
    cuttingMap: Record<string, boolean>;
    makloonPartsMap: Record<string, any>;
    makloonKainMap?: Record<string, any>;
    photoMetaMap?: Record<string, OrderItemPhotoUrls>;
    readyOrderMap?: Record<string, any[]>;
  }
) {
  const {
    canSeeFinance,
    desainMap,
    desainMetaMap,
    cuttingMap,
    makloonPartsMap,
    makloonKainMap,
    photoMetaMap,
    readyOrderMap,
  } = opts;
  const ordPcs = ord.totalPcs || 0;
  const ordId = ord.id;
  const subInfo = ord.sublim
    ? {
      status: ord.sublim.status,
      operator: ord.sublim.operator || '-',
      mulai: ord.sublim.mulai || '-',
      selesai: ord.sublim.selesai || '-',
      kendala: ord.sublim.kendala || '-',
    }
    : { status: 'Belum Mulai', operator: '-', kendala: '-' };
  const qcInfo = ord.qc
    ? {
      periksa: ord.qc.jmlPeriksa || 0,
      reject: ord.qc.jmlReject || 0,
      alasan: ord.qc.alasanReject || '-',
      siapJahit: ord.qc.jmlSiapJahit || 0,
      petugas: ord.qc.petugas || '-',
    }
    : { periksa: 0, reject: 0, alasan: '-', siapJahit: 0, petugas: '-' };

  const konvKirimArr = Array.isArray(ord.konveksiKirim) ? ord.konveksiKirim : [];
  const konvKembaliArr = Array.isArray(ord.konveksiKembali) ? ord.konveksiKembali : [];
  const totalKirim = konvKirimArr.reduce((s: number, k: any) => s + (k.jmlKirim || 0), 0);
  const totalKembali = konvKembaliArr.reduce((s: number, k: any) => s + (k.jmlKembali || 0), 0);
  const konveksiNama = konvKirimArr[0]?.namaKonveksi || '-';
  const batches = konvKirimArr.map((k: any) => ({
    noKirim: k.noSuratJalan,
    tanggal: k.tanggal,
    jumlah: k.jmlKirim,
    tarif: canSeeFinance ? k.tarifPcs : 0,
  }));

  const isReadyStockOrd = String(ord.jenisPesanan || '').toLowerCase() === 'ready stock';
  const savedReadyLines = Array.isArray(readyOrderMap?.[ordId]) ? readyOrderMap[ordId] : [];
  const rawItems = Array.isArray(ord.items) ? ord.items : [];
  const allItems = rawItems.length
    ? rawItems.map((it: any, idx: number) => {
      const parsedUnits = buildItemUnitStates(ord.id, !!ord.desainSent, it, desainMap, desainMetaMap);
      const readyStockId = resolveReadyStockIdForWorksheetItem(savedReadyLines, it.id, idx);
      let ukuranStr = 'Standar';
      if (it.ukuran) {
        try {
          const p = it.ukuran.startsWith('{') ? JSON.parse(it.ukuran) : null;
          ukuranStr = p?.ukuran || it.ukuran;
        } catch {
          ukuranStr = it.ukuran;
        }
      }
      return {
        itemId: it.id,
        namaModel: it.namaModel || '',
        ukuran: ukuranStr,
        material: it.materialKain || '',
        materialKain: it.materialKain || '',
        modelLengan: it.modelLengan || 'Pendek',
        fotoDepan: (photoMetaMap && photoMetaMap[it.id]?.fotoDepan) ?? dehydrateRawPhotoValue(it.fotoDepan, { type: 'item', id: it.id, slot: 'fotoDepan' }),
        fotoBelakang: (photoMetaMap && photoMetaMap[it.id]?.fotoBelakang) ?? dehydrateRawPhotoValue(it.fotoBelakang, { type: 'item', id: it.id, slot: 'fotoBelakang' }),
        fotoKerah: (photoMetaMap && photoMetaMap[it.id]?.fotoKerah) ?? dehydrateRawPhotoValue(it.fotoKerah, { type: 'item', id: it.id, slot: 'fotoKerah' }),
        fotoBawah: (photoMetaMap && photoMetaMap[it.id]?.fotoBawah) ?? dehydrateRawPhotoValue(it.fotoBawah, { type: 'item', id: it.id, slot: 'fotoBawah' }),
        totalPcs: it.totalPcs || 1,
        hargaSatuan: canSeeFinance ? it.hargaSatuan || 0 : 0,
        stageProgress: parsedUnits.base,
        unitStates: parsedUnits.unitStates,
        unitCounts: parsedUnits.counts,
        catatanItem: it.catatanItem || '',
        readyStockId,
        isReadyStock: isReadyStockOrd || !!readyStockId,
      };
    })
    : [
      {
        itemId: '-',
        namaModel: 'Jersey Custom Sublim',
        ukuran: 'Standar',
        material: 'Dryfit Milano 160gsm',
        materialKain: 'Dryfit Milano 160gsm',
        modelLengan: 'Pendek',
        fotoDepan: '',
        fotoBelakang: '',
        fotoKerah: '',
        fotoBawah: '',
        totalPcs: 1,
        hargaSatuan: 0,
        stageProgress: { sublim: false, qc: false, packing: false },
        unitStates: [],
        unitCounts: { sublim: 0, qc: 0, packing: 0, any: false },
        catatanItem: '',
        readyStockId: '',
        isReadyStock: isReadyStockOrd,
      },
    ];

  const itemDet = allItems[0];
  let itemSublimCount = 0;
  let itemQcCount = 0;
  let itemPackingCount = 0;
  let hasItemProgress = false;
  for (const a of allItems) {
    itemSublimCount += a.unitCounts ? a.unitCounts.sublim : (a.stageProgress?.sublim ? 1 : 0);
    itemQcCount += a.unitCounts ? a.unitCounts.qc : (a.stageProgress?.qc ? 1 : 0);
    itemPackingCount += a.unitCounts ? a.unitCounts.packing : (a.stageProgress?.packing ? 1 : 0);
    if (a.unitCounts ? a.unitCounts.any : (a.stageProgress?.sublim || a.stageProgress?.qc || a.stageProgress?.packing)) {
      hasItemProgress = true;
    }
  }

  const namesetRows = Array.isArray(ord.namesets) ? ord.namesets : [];
  const isOfflineOrder = String(ord.tipeOrder || '').toLowerCase() === 'offline';
  if (isOfflineOrder && namesetRows.length > 0) {
    const offProg = summarizeOfflineNamesetProgress(namesetRows, ordPcs);
    itemSublimCount = Math.max(itemSublimCount, offProg.sublimCount);
    itemQcCount = Math.max(itemQcCount, offProg.qcCount);
    itemPackingCount = Math.max(itemPackingCount, offProg.packingCount);
    if (offProg.hasNamesetProgress) hasItemProgress = true;
    if (ordPcs > 0 && offProg.sublimCount >= ordPcs && subInfo.status !== 'Selesai') {
      subInfo.status = 'Selesai';
    } else if (offProg.sublimCount > 0 && subInfo.status === 'Belum Mulai') {
      subInfo.status = 'Proses';
    }
    if (offProg.qcCount > (Number(qcInfo.siapJahit) || 0)) {
      qcInfo.siapJahit = offProg.qcCount;
    }
  }

  const statusOrd = ord.statusOrder;
  const isMakloonOrd = String(ord.tipeOrder || '').toLowerCase() === 'makloon';
  const hasReadyStockItems =
    isReadyStockOrd ||
    allItems.some((a: any) => !!(a.isReadyStock || a.readyStockId)) ||
    String(ord.jenisPesanan || '').toLowerCase().includes('campuran (ready');
  const isMixedReadyOrd =
    !isReadyStockOrd && hasReadyStockItems && allItems.some((a: any) => !a.isReadyStock);
  const isQcOk =
    isReadyStockOrd ||
    (qcInfo.siapJahit >= ordPcs && ordPcs > 0) ||
    (totalKembali >= ordPcs && ordPcs > 0) ||
    (hasItemProgress && itemQcCount >= ordPcs && ordPcs > 0);
  const isSelesai =
    statusOrd === 'Selesai' ||
    statusOrd === 'Dikirim' ||
    (hasItemProgress && itemPackingCount >= ordPcs && ordPcs > 0) ||
    (isMakloonOrd && isQcOk);
  const isSublimOk = isReadyStockOrd || subInfo.status === 'Selesai' || (hasItemProgress && itemSublimCount >= ordPcs && ordPcs > 0);

  // Sync card summary flags with Ready Stock & per-item stageProgress so 1-pcs floor cards render accurate active states
  if (isSublimOk && subInfo.status !== 'Selesai') {
    subInfo.status = 'Selesai';
  } else if (hasItemProgress && itemSublimCount > 0 && subInfo.status === 'Belum Mulai') {
    subInfo.status = 'Proses';
  }
  if (isQcOk && (qcInfo.siapJahit || 0) <= 0) {
    qcInfo.siapJahit = Math.max(1, ordPcs || itemQcCount);
  } else if (hasItemProgress && itemQcCount > (qcInfo.siapJahit || 0)) {
    qcInfo.siapJahit = itemQcCount;
  }

  let mp = makloonPartsMap[ordId];
  if (!mp && ord.makloonPartsJson) {
    try {
      mp = JSON.parse(ord.makloonPartsJson);
    } catch { }
  }

  return {
    classification: isSelesai ? 'selesai' : isQcOk ? 'siapKirim' : isSublimOk ? 'belumQc' : 'belumSublim',
    ordPcs,
    record: {
      orderId: ordId,
      nomorOrder: ord.nomorOrder,
      tipeOrder: ord.tipeOrder,
      tanggal: ord.tanggalOrder || '',
      platform: ord.platform || 'Shopee',
      akunToko: ord.akunToko || '-',
      nomorMarketplace: ord.nomorMarketplace || '-',
      namaPelanggan: ord.namaPelanggan,
      nomorWa: canSeeFinance ? ord.nomorWa || '-' : '-',
      totalPcs: ordPcs,
      totalTagihan: canSeeFinance ? ord.totalTagihan || 0 : null,
      sisaTagihan: canSeeFinance ? ord.sisaTagihan || 0 : null,
      deadline: ord.deadline || '-',
      statusOrder: statusOrd,
      catatan: ord.catatan || '-',
      itemDetail: itemDet,
      allItems,
      firstNameset: namesetRows[0]
        ? {
          namesetId: namesetRows[0].id,
          namaPemain: namesetRows[0].namaPemain || '',
          nomorPunggung: namesetRows[0].nomorPunggung || '',
          ukuran: namesetRows[0].ukuran || 'L',
          keterangan: namesetRows[0].keterangan || '',
        }
        : null,
      namesetCount: namesetRows.length,
      isGroupOrder: ordPcs > 1 || allItems.length > 1,
      sublim: subInfo,
      qc: qcInfo,
      itemProgressSummary: {
        hasProgress: hasItemProgress,
        sublimCount: itemSublimCount,
        qcCount: itemQcCount,
        packingCount: itemPackingCount,
      },
      desainSent: !!(ord.desainSent || desainMap[ordId]),
      desainByRole: !!(ord.desainSent || desainMap[ordId]) ? (desainMetaMap?.[ordId]?.roleKey || '') : '',
      desainByName: !!(ord.desainSent || desainMap[ordId]) ? (desainMetaMap?.[ordId]?.actorName || '') : '',
      cuttingDone: !!(ord.cuttingDone || cuttingMap[ordId]),
      sumberPesanan: ord.sumberPesanan || '-',
      jenisPesanan: ord.jenisPesanan || 'Full Order',
      isReadyStock: isReadyStockOrd,
      hasReadyStock: hasReadyStockItems,
      isMixedReadyStock: isMixedReadyOrd,
      makloonParts: mp || { print: {}, qc: {} },
      makloonKain: isMakloonOrd && makloonKainMap?.[ordId]
        ? {
          barangId: makloonKainMap[ordId].barangId,
          kodeBarang: makloonKainMap[ordId].kodeBarang,
          namaBarang: makloonKainMap[ordId].namaBarang,
          satuan: makloonKainMap[ordId].satuan || 'Kg',
          jumlahKg: makloonKainMap[ordId].jumlahKg || 0,
          catatan: makloonKainMap[ordId].catatan || '-',
        }
        : null,
      konveksi: {
        totalKirim,
        totalKembali,
        sisaJahit: Math.max(0, totalKirim - totalKembali),
        konveksiNama,
        batches,
      },
    },
  };
}

export async function buildSafeWorksheetOrderSnapshot(orderId: string) {
  const [ord, desainMap, desainMetaMap, cuttingMap, makloonPartsMap, makloonKainMap, readyOrderMap] = await Promise.all([
    prisma.order.findFirst({
      where: { OR: [{ id: orderId }, { nomorOrder: orderId }] },
      include: {
        items: { select: ORDER_ITEM_LIGHT_SELECT, orderBy: { id: 'asc' } },
        namesets: true,
        sublim: true,
        qc: true,
        konveksiKirim: true,
        konveksiKembali: true,
      },
    }),
    getSettingJson<Record<string, boolean>>('WORKSHEET_DESAIN_FLAGS_JSON', {}),
    getSettingJson<Record<string, DesainFlagMeta>>('WORKSHEET_DESAIN_META_JSON', {}),
    getSettingJson<Record<string, boolean>>('WORKSHEET_CUTTING_FLAGS_JSON', {}),
    getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_PARTS_JSON', {}),
    getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_KAIN_JSON', {}),
    getSettingJson<Record<string, any[]>>(READY_ORDER_ITEMS_KEY, {}),
  ]);
  if (!ord || ord.isDeleted || ord.statusOrder === 'Dibatalkan') return null;
  const photoMetaMap = await getOrderItemPhotoMetaMap([ord.id]);
  return formatWorksheetOrderRecord(ord, {
    canSeeFinance: false, // Never broadcast financial or phone data over realtime channels
    desainMap,
    desainMetaMap,
    cuttingMap,
    makloonPartsMap,
    makloonKainMap,
    photoMetaMap,
    readyOrderMap,
  }).record;
}

export async function handleGetProductionWorksheet(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);

  return withServerMicroCache(
    `worksheet:${canSeeFinance ? 'fin' : 'ops'}`,
    ['stage', 'order'],
    60000,
    async () => {
      const [orders, photoMetaMap, desainMap, desainMetaMap, cuttingMap, makloonPartsMap, makloonKainMap, readyOrderMap] = await Promise.all([
        prisma.order.findMany({
          where: { isDeleted: false, NOT: { statusOrder: 'Dibatalkan' } },
          orderBy: [{ tanggalOrder: 'desc' }, { createdAt: 'desc' }],
          include: {
            items: { select: ORDER_ITEM_LIGHT_SELECT, orderBy: { id: 'asc' } },
            namesets: true,
            sublim: true,
            qc: true,
            konveksiKirim: true,
            konveksiKembali: true,
          },
        }),
        getOrderItemPhotoMetaMap(),
        getSettingJson<Record<string, boolean>>('WORKSHEET_DESAIN_FLAGS_JSON', {}),
        getSettingJson<Record<string, DesainFlagMeta>>('WORKSHEET_DESAIN_META_JSON', {}),
        getSettingJson<Record<string, boolean>>('WORKSHEET_CUTTING_FLAGS_JSON', {}),
        getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_PARTS_JSON', {}),
        getSettingJson<Record<string, any>>('WORKSHEET_MAKLOON_KAIN_JSON', {}),
        getSettingJson<Record<string, any[]>>(READY_ORDER_ITEMS_KEY, {}),
      ]);

      let countTotalOrders = 0;
      let countTotalPcs = 0;
      let countBelumSublimOrders = 0;
      let countBelumSublimPcs = 0;
      let countBelumQcOrders = 0;
      let countBelumQcPcs = 0;
      let countSiapKirimOrders = 0;
      let countSiapKirimPcs = 0;
      let countSelesaiOrders = 0;
      let countSelesaiPcs = 0;

      const itemsList = orders
        .filter((ord) => !isOpeningReceivableOrder(ord))
        .map((ord) => {
          const formatted = formatWorksheetOrderRecord(ord, {
            canSeeFinance,
            desainMap,
            desainMetaMap,
            cuttingMap,
            makloonPartsMap,
            makloonKainMap,
            photoMetaMap,
            readyOrderMap,
          });
          if (String(ord.tipeOrder || '').toLowerCase() !== 'makloon') {
            const ordPcs = formatted.ordPcs;
            countTotalOrders++;
            countTotalPcs += ordPcs;
            if (formatted.classification === 'selesai') {
              countSelesaiOrders++;
              countSelesaiPcs += ordPcs;
            } else if (formatted.classification === 'siapKirim') {
              countSiapKirimOrders++;
              countSiapKirimPcs += ordPcs;
            } else if (formatted.classification === 'belumQc') {
              countBelumQcOrders++;
              countBelumQcPcs += ordPcs;
            } else {
              countBelumSublimOrders++;
              countBelumSublimPcs += ordPcs;
            }
          }
          return formatted.record;
        });

      return {
        syncSeq: nextRealtimeSeq(),
        kpi: {
          totalOrders: countTotalOrders,
          totalPcs: countTotalPcs,
          belumSublimOrders: countBelumSublimOrders,
          belumSublimPcs: countBelumSublimPcs,
          belumQcOrders: countBelumQcOrders,
          belumQcPcs: countBelumQcPcs,
          siapKirimOrders: countSiapKirimOrders,
          siapKirimPcs: countSiapKirimPcs,
          selesaiOrders: countSelesaiOrders,
          selesaiPcs: countSelesaiPcs,
        },
        summary: {
          totalAktif: countTotalOrders,
          belumSublim: countBelumSublimOrders,
          prosesSublim: countBelumQcOrders,
          selesaiSublim: countSiapKirimOrders,
          sudahKirimKonveksi: countSiapKirimOrders,
        },
        orders: itemsList,
      };
    }
  );
}

/**
 * Computes the exact same worksheet pipeline KPI totals using minimal column projection
 * (zero photo columns, zero namesets) for Dashboard/Report analytics without duplicate queries.
 */
export async function getWorksheetKpiSummary() {
  return withServerMicroCache('worksheetKpi', ['stage', 'order'], 60000, async () => {
    const orders = await prisma.order.findMany({
      where: { isDeleted: false, NOT: { statusOrder: 'Dibatalkan' } },
      select: {
        nomorOrder: true,
        totalPcs: true,
        statusOrder: true,
        tipeOrder: true,
        jenisPesanan: true,
        sublim: { select: { status: true } },
        qc: { select: { jmlSiapJahit: true } },
        konveksiKembali: { select: { jmlKembali: true } },
        items: { select: { totalPcs: true, stageProgress: true } },
        namesets: { select: { namaPemain: true, nomorPunggung: true, ukuran: true, keterangan: true } },
      },
    });

    let totalOrders = 0;
    let totalPcs = 0;
    let belumSublimPcs = 0;
    let belumQcPcs = 0;
    let siapKirimPcs = 0;
    let selesaiPcs = 0;

    for (const ord of orders) {
      if (isOpeningReceivableOrder(ord)) continue;
      if (String(ord.tipeOrder || '').toLowerCase() === 'makloon') continue;
      const ordPcs = ord.totalPcs || 0;
      totalOrders++;
      totalPcs += ordPcs;

      const items = Array.isArray(ord.items) ? ord.items : [];
      let itemSublimCount = 0;
      let itemQcCount = 0;
      let itemPackingCount = 0;
      let hasItemProgress = false;
      for (const it of items) {
        const parsed = parseItemStageUnits(it.stageProgress, it.totalPcs);
        itemSublimCount += parsed.counts.sublim;
        itemQcCount += parsed.counts.qc;
        itemPackingCount += parsed.counts.packing;
        if (parsed.counts.any) hasItemProgress = true;
      }

      if (String(ord.tipeOrder || '').toLowerCase() === 'offline' && Array.isArray(ord.namesets) && ord.namesets.length > 0) {
        const offProg = summarizeOfflineNamesetProgress(ord.namesets, ordPcs);
        itemSublimCount = Math.max(itemSublimCount, offProg.sublimCount);
        itemQcCount = Math.max(itemQcCount, offProg.qcCount);
        itemPackingCount = Math.max(itemPackingCount, offProg.packingCount);
        if (offProg.hasNamesetProgress) hasItemProgress = true;
      }

      const totalKembali = (ord.konveksiKembali || []).reduce((s, k) => s + (k.jmlKembali || 0), 0);
      const isReadyStockOrd = String(ord.jenisPesanan || '').toLowerCase() === 'ready stock';
      const statusOrd = ord.statusOrder;
      const isSelesai =
        statusOrd === 'Selesai' ||
        statusOrd === 'Dikirim' ||
        (hasItemProgress && itemPackingCount >= ordPcs && ordPcs > 0);
      const isQcOk =
        isReadyStockOrd ||
        ((ord.qc?.jmlSiapJahit || 0) >= ordPcs && ordPcs > 0) ||
        (totalKembali >= ordPcs && ordPcs > 0) ||
        (hasItemProgress && itemQcCount >= ordPcs && ordPcs > 0);
      const isSublimOk = isReadyStockOrd || ord.sublim?.status === 'Selesai' || (hasItemProgress && itemSublimCount >= ordPcs && ordPcs > 0);

      if (isSelesai) selesaiPcs += ordPcs;
      else if (isQcOk) siapKirimPcs += ordPcs;
      else if (isSublimOk) belumQcPcs += ordPcs;
      else belumSublimPcs += ordPcs;
    }

    return { totalOrders, totalPcs, belumSublimPcs, belumQcPcs, siapKirimPcs, selesaiPcs };
  });
}

export async function handleToggleSublim(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  assertStageRolePermission(user, 'SUBLIM', 'Sublim');

  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.nomorOrder || payload.orderId }] },
  });
  if (!ord) throw new Error('Order tidak ditemukan.');

  const now = formatWibDateTime();
  const compactDate = formatWibCompactDate();
  const newStatus = payload.newStatus || 'Proses';
  const operator = payload.operator || user.namaLengkap;
  const kendala = payload.catatanKendala || '-';

  const existing = await prisma.productionSublim.findUnique({ where: { orderId: ord.id } });
  if (existing) {
    await prisma.productionSublim.update({
      where: { orderId: ord.id },
      data: {
        status: newStatus,
        operator,
        ...(newStatus === 'Selesai' ? { selesai: now } : {}),
        ...(newStatus === 'Belum Mulai' ? { selesai: '-', mulai: '-' } : {}),
        kendala,
        updatedAt: now,
      },
    });
    await logGasActivity(user.userId, user.username, 'Update Sublim', 'Produksi', ord.id, existing.status, newStatus, 'Status Printing Sublim diubah');
  } else {
    await prisma.productionSublim.create({
      data: {
        id: `SBL-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        orderId: ord.id,
        itemId: payload.itemId || '-',
        status: newStatus,
        operator,
        mulai: now,
        selesai: newStatus === 'Selesai' ? now : '-',
        kendala,
        updatedAt: now,
      },
    });
    await logGasActivity(user.userId, user.username, 'Mulai Sublim', 'Produksi', ord.id, 'Belum Mulai', newStatus, 'Pekerjaan Sublim dimulai');
  }
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_SUBLIM_PATCH',
    orderId: ord.id,
    actorUserId: user.userId,
    actorName: operator,
    payload: {
      orderId: ord.id,
      sublim: {
        status: newStatus,
        operator,
        mulai: existing ? existing.mulai || now : now,
        selesai: newStatus === 'Selesai' ? now : '-',
        kendala,
      },
    },
  });
  return { success: true, message: 'Status Sublim diperbarui menjadi: ' + newStatus, status: newStatus };
}

export async function handleSaveQC(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  assertStageRolePermission(user, 'QC', 'QC');

  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.nomorOrder || payload.orderId }] },
  });
  if (!ord) throw new Error('Order tidak ditemukan.');

  const now = formatWibDateTime();
  const compactDate = formatWibCompactDate();
  const periksa = parseInt(payload.jumlahDiperiksa, 10) || 0;
  const reject = parseInt(payload.jumlahReject, 10) || 0;
  const alasan = payload.alasanReject || '-';
  const siapJahit = Math.max(0, periksa - reject);
  const petugas = payload.petugasQC || user.namaLengkap;

  const existing = await prisma.productionQC.findUnique({ where: { orderId: ord.id } });
  if (existing) {
    await prisma.productionQC.update({
      where: { orderId: ord.id },
      data: {
        jmlPeriksa: periksa,
        jmlReject: reject,
        alasanReject: alasan,
        jmlSiapJahit: siapJahit,
        petugas,
        tanggal: now,
        catatan: payload.catatan || '-',
      },
    });
    await logGasActivity(user.userId, user.username, 'Koreksi QC', 'QC', ord.id, '-', 'Siap Jahit: ' + siapJahit, 'Pembaruan data inspeksi QC');
  } else {
    await prisma.productionQC.create({
      data: {
        id: `QC-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        orderId: ord.id,
        itemId: payload.itemId || '-',
        jmlPeriksa: periksa,
        jmlReject: reject,
        alasanReject: alasan,
        jmlSiapJahit: siapJahit,
        petugas,
        tanggal: now,
        catatan: payload.catatan || '-',
      },
    });
    await logGasActivity(user.userId, user.username, 'Simpan QC', 'QC', ord.id, '-', `Reject: ${reject}, Siap: ${siapJahit}`, 'Inspeksi QC Hasil Press');
  }
  const isMakloonOrder = String(ord.tipeOrder || '').toLowerCase() === 'makloon';
  let nextStatusOrder = ord.statusOrder;
  if (isMakloonOrder && siapJahit >= (Number(ord.totalPcs) || 1)) {
    nextStatusOrder = 'Selesai';
    await prisma.order.update({ where: { id: ord.id }, data: { statusOrder: 'Selesai' } });
  }
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_QC_PATCH',
    orderId: ord.id,
    actorUserId: user.userId,
    actorName: petugas,
    payload: {
      orderId: ord.id,
      statusOrder: nextStatusOrder,
      qc: { periksa, reject, alasan, siapJahit, petugas },
    },
  });
  return {
    success: true,
    statusOrder: nextStatusOrder,
    message: isMakloonOrder && nextStatusOrder === 'Selesai'
      ? `QC Makloon selesai (${siapJahit} PCS) & order otomatis ditandai Selesai 100%!`
      : `Hasil QC berhasil dicatat: ${siapJahit} PCS siap dijahit (Reject: ${reject} PCS)`,
    siapJahit,
  };
}

export async function handleCancelQC(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  assertStageRolePermission(user, 'QC', 'QC');
  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.nomorOrder || payload.orderId }] },
  });
  if (ord) {
    await prisma.productionQC.updateMany({
      where: { orderId: ord.id },
      data: { jmlPeriksa: 0, jmlReject: 0, jmlSiapJahit: 0, catatan: 'Inspeksi QC Dibatalkan', tanggal: formatWibDateTime() },
    });
    if (String(ord.tipeOrder || '').toLowerCase() === 'makloon' && ord.statusOrder === 'Selesai') {
      await prisma.order.update({ where: { id: ord.id }, data: { statusOrder: 'Siap Produksi' } });
    }
    await logGasActivity(user.userId, user.username, 'Batal QC', 'QC', ord.id, 'Siap Jahit', '0', 'Hasil inspeksi QC dibatalkan');
  }
  await bumpStageRev();
  if (ord) {
    await publishRealtimeEvent({
      channel: 'artees:ws:online',
      type: 'ONLINE_QC_PATCH',
      orderId: ord.id,
      actorUserId: user.userId,
      actorName: user.namaLengkap,
      payload: {
        orderId: ord.id,
        qc: { periksa: 0, reject: 0, alasan: '-', siapJahit: 0, petugas: '-' },
      },
    });
  }
  return { success: true, message: 'Status QC berhasil dibatalkan (reset kembali ke belum diperiksa).' };
}

export async function handleCancelShipping(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  assertStageRolePermission(user, 'PACKING', 'Packing & Kirim');
  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.nomorOrder || payload.orderId }] },
  });
  if (!ord) throw new Error('Order tidak ditemukan: ' + payload.orderId);
  const prev = ord.statusOrder;
  await prisma.order.update({ where: { id: ord.id }, data: { statusOrder: 'Diproses' } });
  await logGasActivity(user.userId, user.username, 'Batal Terkirim', 'Pengiriman', ord.id, prev, 'Diproses', 'Status pengiriman dibatalkan kembali ke Diproses');
  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_SHIPPING_PATCH',
    orderId: ord.id,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId: ord.id, statusOrder: 'Diproses' },
  });
  return { success: true, message: 'Status pengiriman berhasil dibatalkan. Pesanan dikembalikan ke Diproses.' };
}

const AUTO_KIRIM_PACKING_PREFIX = '[AUTO_KIRIM_PACKING]';

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Automatically completes or reverts Konveksi Surat Jalan return records for an order
 * when all units of that order are marked KIRIM (packing) or later unchecked.
 */
async function syncKonveksiSuratJalanOnPackingToggle(
  tx: PrismaTx,
  opts: {
    orderId: string;
    countPacking: number;
    totalUnits: number;
    actorName: string;
    todayStr: string;
    jamStr: string;
    compactDate: string;
  },
): Promise<{ sjAutoCompletedPcs: number; sjAutoRevertedPcs: number; sjNumbers: string[] }> {
  let sjAutoCompletedPcs = 0;
  let sjAutoRevertedPcs = 0;
  const sjSet = new Set<string>();

  if (opts.countPacking === opts.totalUnits && opts.totalUnits > 0) {
    const kirimRows = await tx.konveksiKirim.findMany({
      where: { orderId: opts.orderId },
      orderBy: { tanggal: 'asc' },
    });
    if (kirimRows.length === 0) {
      return { sjAutoCompletedPcs: 0, sjAutoRevertedPcs: 0, sjNumbers: [] };
    }

    const existingReturns = await tx.konveksiKembali.findMany({
      where: { orderId: opts.orderId },
      select: { kirimId: true, jmlKembali: true },
    });
    const prevSumByKirim: Record<string, number> = {};
    for (const r of existingReturns) {
      prevSumByKirim[r.kirimId] = (prevSumByKirim[r.kirimId] || 0) + (r.jmlKembali || 0);
    }

    for (let i = 0; i < kirimRows.length; i++) {
      const kirim = kirimRows[i];
      const prevSum = prevSumByKirim[kirim.id] || 0;
      const actualSisa = Math.max(0, (kirim.jmlKirim || 0) - prevSum);
      if (actualSisa <= 0) continue;

      const tarif = kirim.tarifPcs || 0;
      await tx.konveksiKembali.create({
        data: {
          id: `KMB-AUTO-${opts.compactDate}-${Date.now().toString().slice(-4)}-${makeRand3()}-${i}`,
          kirimId: kirim.id,
          orderId: opts.orderId,
          tanggal: opts.todayStr,
          jam: opts.jamStr,
          jmlKembali: actualSisa,
          biayaAktual: actualSisa * tarif,
          sisaBelum: 0,
          penerima: opts.actorName,
          catatan: `${AUTO_KIRIM_PACKING_PREFIX} Lengkap otomatis dari tombol KIRIM`,
        },
      });
      sjAutoCompletedPcs += actualSisa;
      if (kirim.noSuratJalan) sjSet.add(kirim.noSuratJalan);
    }
  } else {
    const autoRows = await tx.konveksiKembali.findMany({
      where: {
        orderId: opts.orderId,
        catatan: { startsWith: AUTO_KIRIM_PACKING_PREFIX },
      },
    });
    if (autoRows.length > 0) {
      const kirimIds = Array.from(new Set(autoRows.map((r) => r.kirimId)));
      const kirimRows = await tx.konveksiKirim.findMany({
        where: { id: { in: kirimIds } },
      });
      if (kirimRows.some((k) => (k.catatan || '').includes('[LUNAS:'))) {
        throw new Error(
          'Tidak dapat membatalkan tombol KIRIM karena Surat Jalan Konveksi pesanan ini sudah masuk Invoice Lunas.',
        );
      }
      await tx.konveksiKembali.deleteMany({
        where: { id: { in: autoRows.map((r) => r.id) } },
      });
      sjAutoRevertedPcs = autoRows.reduce((s, r) => s + (r.jmlKembali || 0), 0);
      for (const k of kirimRows) {
        if (k.noSuratJalan) sjSet.add(k.noSuratJalan);
      }
    }
  }

  return {
    sjAutoCompletedPcs,
    sjAutoRevertedPcs,
    sjNumbers: Array.from(sjSet),
  };
}

export async function handleToggleItemProgress(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const stg = payload?.stage as keyof ItemStageFlags;
  if (stg === 'sublim') assertStageRolePermission(user, 'SUBLIM', 'Sublim');
  else if (stg === 'qc') assertStageRolePermission(user, 'QC', 'QC');
  else if (stg === 'packing') assertStageRolePermission(user, 'PACKING', 'Packing & Kirim');
  else throw new Error('Parameter stage wajib diisi (sublim, qc, atau packing).');

  const desiredActive = typeof payload?.active === 'boolean' ? payload.active : undefined;
  const orderLookup = String(payload?.orderId || payload?.nomorOrder || '').trim();
  const nomorLookup = String(payload?.nomorOrder || payload?.orderId || '').trim();

  const txResult = await prisma.$transaction(async (tx) => {
    const ordHeader = await tx.order.findFirst({
      where: { OR: [{ id: orderLookup }, { nomorOrder: nomorLookup }] },
      select: { id: true, statusOrder: true, totalPcs: true, tipeOrder: true },
    });
    if (!ordHeader) throw new Error('Order tidak ditemukan.');

    // Serialize concurrent stage updates on the same order so rapid SUBLIM/QC/KIRIM clicks never overwrite each other
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ordHeader.id}))`;

    const allItems = await tx.orderItem.findMany({
      where: { orderId: ordHeader.id },
      orderBy: { id: 'asc' },
    });
    let targetItem = payload.itemId ? allItems.find((i) => i.id === payload.itemId) : undefined;
    if (!targetItem && payload.itemIndex !== undefined) targetItem = allItems[payload.itemIndex];
    if (!targetItem && allItems.length > 0) targetItem = allItems[0];

    let unitIdx = 0;
    let qtyTarget = 1;
    let toggledUnitProg: ItemStageFlags;
    let countSublim = 0;
    let countQc = 0;
    let countPacking = 0;
    let totalUnits = 0;

    if (targetItem) {
      const parsedTarget = parseItemStageUnits(targetItem.stageProgress, targetItem.totalPcs);
      qtyTarget = parsedTarget.qty;
      unitIdx =
        payload.unitIndex !== undefined && payload.unitIndex !== null && parsedTarget.qty > 1
          ? Math.max(0, Math.min(parsedTarget.qty - 1, parseInt(payload.unitIndex, 10) || 0))
          : 0;

      let nextJsonPayload: any;
      const partName = payload?.part ? String(payload.part).trim() : '';
      const applyUnitStageOrPart = (uObj: ItemStageFlags): ItemStageFlags => {
        const clone: ItemStageFlags = {
          sublim: !!uObj.sublim,
          qc: !!uObj.qc,
          packing: !!uObj.packing,
          ...(uObj.parts ? { parts: sanitizeStageParts(uObj.parts) } : {}),
        };
        if (partName && (stg === 'sublim' || stg === 'qc')) {
          const activeComps = parseMakloonItemKomponenList(targetItem!.catatanItem);
          const curParts: ItemStagePartsFlags = clone.parts ? { ...clone.parts } : {};
          const curMap: Record<string, boolean> = { ...(curParts[stg] || {}) };
          // If row was previously marked done wholly without per-part flags, seed active parts as done before toggling
          if (!curParts[stg] && clone[stg]) {
            for (const ac of activeComps) curMap[ac] = true;
          }
          const nextPartVal = desiredActive !== undefined ? desiredActive : !curMap[partName];
          if (nextPartVal) curMap[partName] = true;
          else delete curMap[partName];
          curParts[stg] = curMap;
          const sanitized = sanitizeStageParts(curParts);
          if (sanitized) clone.parts = sanitized;
          else delete clone.parts;
          clone[stg] = activeComps.length > 0 && activeComps.every((ac) => !!curMap[ac]);
          return clone;
        }
        const nextVal = desiredActive !== undefined ? desiredActive : !clone[stg];
        clone[stg] = nextVal;
        if ((stg === 'sublim' || stg === 'qc') && targetItem) {
          const activeComps = parseMakloonItemKomponenList(targetItem.catatanItem);
          const curParts: ItemStagePartsFlags = clone.parts ? { ...clone.parts } : {};
          if (nextVal) {
            const m: Record<string, boolean> = {};
            for (const ac of activeComps) m[ac] = true;
            curParts[stg] = m;
          } else {
            delete curParts[stg];
          }
          const sanitized = sanitizeStageParts(curParts);
          if (sanitized) clone.parts = sanitized;
          else delete clone.parts;
        }
        return clone;
      };

      if (parsedTarget.qty > 1) {
        const nextUnits = parsedTarget.units.map((u) => ({ ...u, ...(u.parts ? { parts: sanitizeStageParts(u.parts) } : {}) }));
        nextUnits[unitIdx] = applyUnitStageOrPart(nextUnits[unitIdx]);
        toggledUnitProg = nextUnits[unitIdx];
        const nextBase: ItemStageFlags = {
          sublim: nextUnits.every((u) => u.sublim),
          qc: nextUnits.every((u) => u.qc),
          packing: nextUnits.every((u) => u.packing),
        };
        nextJsonPayload = { ...nextBase, units: nextUnits };
      } else {
        const nextSingle = applyUnitStageOrPart(parsedTarget.base);
        toggledUnitProg = nextSingle;
        nextJsonPayload = nextSingle;
      }

      const nextStageProgressStr = JSON.stringify(nextJsonPayload);
      await tx.orderItem.update({
        where: { id: targetItem.id },
        data: { stageProgress: nextStageProgressStr },
      });

      for (const it of allItems) {
        const rawStr = it.id === targetItem.id ? nextStageProgressStr : it.stageProgress;
        const p = parseItemStageUnits(rawStr, it.totalPcs);
        totalUnits += p.qty;
        countSublim += p.counts.sublim;
        countQc += p.counts.qc;
        countPacking += p.counts.packing;
      }
    } else if (stg === 'packing') {
      // Defensive fallback for legacy orders with 0 orderItem rows
      totalUnits = Math.max(1, ordHeader.totalPcs || 1);
      const nextVal = desiredActive !== undefined ? desiredActive : ordHeader.statusOrder !== 'Dikirim';
      countPacking = nextVal ? totalUnits : 0;
      toggledUnitProg = { sublim: true, qc: true, packing: nextVal };
    } else {
      throw new Error('Item pesanan tidak ditemukan.');
    }

    const now = formatWibDateTime();
    const compactDate = formatWibCompactDate();

    if (stg === 'sublim') {
      const targetSubStatus = countSublim === totalUnits && totalUnits > 0 ? 'Selesai' : countSublim > 0 ? 'Proses' : 'Belum Mulai';
      await tx.productionSublim.upsert({
        where: { orderId: ordHeader.id },
        update: {
          status: targetSubStatus,
          ...(targetSubStatus === 'Selesai' ? { selesai: now } : targetSubStatus === 'Belum Mulai' ? { selesai: '-' } : {}),
          updatedAt: now,
        },
        create: {
          id: `SBL-${compactDate}-${Math.floor(Math.random() * 10000)}`,
          orderId: ordHeader.id,
          itemId: '-',
          status: targetSubStatus,
          operator: user.namaLengkap,
          mulai: now,
          selesai: targetSubStatus === 'Selesai' ? now : '-',
          kendala: '-',
          updatedAt: now,
        },
      });
    }

    if (stg === 'qc') {
      await tx.productionQC.upsert({
        where: { orderId: ordHeader.id },
        update: { jmlPeriksa: totalUnits, jmlSiapJahit: countQc, tanggal: now },
        create: {
          id: `QC-${compactDate}-${Math.floor(Math.random() * 10000)}`,
          orderId: ordHeader.id,
          itemId: '-',
          jmlPeriksa: totalUnits,
          jmlReject: 0,
          alasanReject: '-',
          jmlSiapJahit: countQc,
          petugas: user.namaLengkap,
          tanggal: now,
          catatan: 'Checklist Per Baju',
        },
      });
    }

    let nextStatusOrder = ordHeader.statusOrder;
    let sjAutoSync = { sjAutoCompletedPcs: 0, sjAutoRevertedPcs: 0, sjNumbers: [] as string[] };
    const isMakloonOrdToggle = String(ordHeader.tipeOrder || '').toLowerCase() === 'makloon';
    if (stg === 'qc' && isMakloonOrdToggle) {
      if (countQc >= totalUnits && totalUnits > 0 && ordHeader.statusOrder !== 'Selesai' && ordHeader.statusOrder !== 'Dikirim') {
        await tx.order.update({ where: { id: ordHeader.id }, data: { statusOrder: 'Selesai' } });
        nextStatusOrder = 'Selesai';
      } else if (countQc < totalUnits && ordHeader.statusOrder === 'Selesai') {
        await tx.order.update({ where: { id: ordHeader.id }, data: { statusOrder: 'Diproses' } });
        nextStatusOrder = 'Diproses';
      }
    }
    if (stg === 'packing') {
      if (countPacking === totalUnits && totalUnits > 0 && ordHeader.statusOrder !== 'Dikirim' && ordHeader.statusOrder !== 'Selesai') {
        await tx.order.update({ where: { id: ordHeader.id }, data: { statusOrder: 'Dikirim' } });
        nextStatusOrder = 'Dikirim';
      } else if (countPacking < totalUnits && ordHeader.statusOrder === 'Dikirim') {
        await tx.order.update({ where: { id: ordHeader.id }, data: { statusOrder: 'Diproses' } });
        nextStatusOrder = 'Diproses';
      }

      sjAutoSync = await syncKonveksiSuratJalanOnPackingToggle(tx, {
        orderId: ordHeader.id,
        countPacking,
        totalUnits,
        actorName: user.namaLengkap,
        todayStr: formatWibDateOnly(),
        jamStr: formatWibTimeOnly().slice(0, 5),
        compactDate,
      });
    }

    return {
      ordId: ordHeader.id,
      targetItemId: targetItem ? targetItem.id : '',
      qty: qtyTarget,
      unitIdx,
      toggledUnitProg,
      totalUnits,
      countSublim,
      countQc,
      countPacking,
      nextStatusOrder,
      sjAutoSync,
    };
  });

  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_ITEM_PROGRESS_PATCH',
    orderId: txResult.ordId,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: {
      orderId: txResult.ordId,
      itemId: txResult.targetItemId,
      unitIndex: txResult.unitIdx,
      progress: txResult.toggledUnitProg,
      statusOrder: txResult.nextStatusOrder,
      summary: {
        totalPcs: txResult.totalUnits,
        sublimCount: txResult.countSublim,
        qcCount: txResult.countQc,
        packingCount: txResult.countPacking,
        hasProgress: txResult.countSublim > 0 || txResult.countQc > 0 || txResult.countPacking > 0,
      },
    },
  });
  await logGasActivity(
    user.userId,
    user.username,
    'Checklist Item Baju',
    'Produksi',
    txResult.ordId,
    `${stg}${txResult.qty > 1 ? ' #' + (txResult.unitIdx + 1) : ''}`,
    txResult.toggledUnitProg[stg] ? 'Selesai' : 'Batal',
    txResult.sjAutoSync.sjAutoCompletedPcs > 0
      ? `Progress baju diubah (${stg}) • Auto Lengkap SJ ${txResult.sjAutoSync.sjNumbers.join(', ')} (${txResult.sjAutoSync.sjAutoCompletedPcs} PCS)`
      : txResult.sjAutoSync.sjAutoRevertedPcs > 0
        ? `Progress baju diubah (${stg}) • Batal Auto Lengkap SJ ${txResult.sjAutoSync.sjNumbers.join(', ')} (${txResult.sjAutoSync.sjAutoRevertedPcs} PCS)`
        : `Progress baju diubah (${stg})`,
  );

  let statusMsg = `Status ${String(stg).toUpperCase()}${txResult.qty > 1 ? ' Baju #' + (txResult.unitIdx + 1) : ''} berhasil diperbarui.`;
  if (txResult.sjAutoSync.sjAutoCompletedPcs > 0) {
    statusMsg += ` Surat Jalan ${txResult.sjAutoSync.sjNumbers.join(', ')} otomatis ✅ Lengkap (${txResult.sjAutoSync.sjAutoCompletedPcs} PCS).`;
  } else if (txResult.sjAutoSync.sjAutoRevertedPcs > 0) {
    statusMsg += ` Penerimaan otomatis Surat Jalan ${txResult.sjAutoSync.sjNumbers.join(', ')} ikut dibatalkan.`;
  }

  return {
    success: true,
    message: statusMsg,
    itemId: txResult.targetItemId,
    unitIndex: txResult.unitIdx,
    progress: txResult.toggledUnitProg,
    summary: {
      totalPcs: txResult.totalUnits,
      sublimPcs: txResult.countSublim,
      qcPcs: txResult.countQc,
      packingPcs: txResult.countPacking,
    },
  };
}

export async function handleKirimKonveksi(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const jam = formatWibTimeOnly().slice(0, 5);
  const compactDate = formatWibCompactDate();
  const count = await prisma.konveksiKirim.count();
  const noKirim = `KNV-${compactDate}-${String(count + 1).padStart(4, '0')}`;
  const jmlKirim = parseInt(payload.jumlahAktualKirim, 10) || 0;
  const tarifPcs = parseFloat(payload.tarifJahitPerPcs) || 0;

  await prisma.konveksiKirim.create({
    data: {
      id: `KNV-ID-${compactDate}-${Math.floor(Math.random() * 10000)}`,
      noSuratJalan: noKirim,
      orderId: payload.orderId,
      namaKonveksi: payload.konveksiNama || 'Konveksi Mitra',
      tanggal: payload.tanggalKirim || todayStr,
      jam,
      model: payload.modelProduk || 'Jersey',
      jmlQc: parseInt(payload.jumlahAcuanQC, 10) || 0,
      jmlKirim,
      tarifPcs,
      totalEstimasi: jmlKirim * tarifPcs,
      petugas: user.namaLengkap,
      catatan: payload.catatan || '-',
    },
  });
  await logGasActivity(user.userId, user.username, 'Kirim Konveksi', 'Konveksi', payload.orderId, '-', `${noKirim} (${jmlKirim} PCS ke ${payload.konveksiNama})`, 'Penyerahan bahan jahit');
  return { success: true, message: `Pengiriman konveksi ${noKirim} berhasil dicatat (${jmlKirim} PCS)!`, noKirim };
}

export async function handleTerimaKonveksi(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const todayStr = formatWibDateOnly();
  const jam = formatWibTimeOnly().slice(0, 5);
  const compactDate = formatWibCompactDate();
  const jmlKembali = parseInt(payload.jumlahKembali, 10) || 0;
  const tarifPcs = parseFloat(payload.tarifJahitPerPcs) || 0;
  const biayaAktual = jmlKembali * tarifPcs;
  const sisaBelum = Math.max(0, (parseInt(payload.totalKirim, 10) || 0) - (parseInt(payload.totalSudahKembali, 10) || 0) - jmlKembali);
  const kembaliId = `KMB-${compactDate}-${Math.floor(Math.random() * 10000)}`;

  await prisma.konveksiKembali.create({
    data: {
      id: kembaliId,
      kirimId: payload.kirimId || '-',
      orderId: payload.orderId,
      tanggal: payload.tanggalKembali || todayStr,
      jam,
      jmlKembali,
      biayaAktual,
      sisaBelum,
      penerima: user.namaLengkap,
      catatan: payload.catatan || '-',
    },
  });

  if (biayaAktual > 0) {
    await prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        noTransaksi: kembaliId,
        tanggal: todayStr,
        jenisArus: 'Pengeluaran',
        kategori: 'Biaya Jahit Konveksi',
        nominal: biayaAktual,
        refId: payload.orderId,
        keterangan: `Ongkos jahit ${jmlKembali} PCS kembali dari ${payload.konveksiNama || 'Konveksi'}`,
        createdBy: user.namaLengkap,
      },
    });
  }

  await logGasActivity(user.userId, user.username, 'Terima Pakaian Konveksi', 'Konveksi', payload.orderId, '-', `${jmlKembali} PCS (Biaya: Rp ${biayaAktual})`, 'Penerimaan pakaian jadi dari konveksi');
  return {
    success: true,
    message: `Penerimaan ${jmlKembali} PCS pakaian jadi berhasil dicatat. Biaya jahit: Rp ${biayaAktual.toLocaleString('id-ID')}`,
    sisaBelum,
  };
}

export async function handlePackingPengiriman(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  assertStageRolePermission(user, 'PACKING', 'Packing & Kirim');
  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: payload.orderId }, { nomorOrder: payload.nomorOrder || payload.orderId }] },
  });
  if (!ord) throw new Error('Order tidak ditemukan: ' + payload.orderId);

  const totalPcsOrder = ord.totalPcs || 0;
  const totalPcsKembali = parseInt(payload.totalPcsKembali, 10) || totalPcsOrder || 1;
  if (totalPcsKembali < totalPcsOrder) {
    throw new Error(`VALIDASI DITOLAK: Barang pesanan belum lengkap (${totalPcsKembali} dari ${totalPcsOrder} PCS). Pengiriman parsial dilarang oleh aturan bisnis Artees.`);
  }

  const todayStr = formatWibDateOnly();
  const compactDate = formatWibCompactDate();
  await prisma.$transaction([
    prisma.packingPengiriman.upsert({
      where: { orderId: ord.id },
      update: {
        tglPacking: todayStr,
        petugas: user.namaLengkap,
        namaPenerima: payload.namaPenerima || ord.namaPelanggan,
        alamat: payload.alamatPengiriman || '-',
        kurir: payload.kurir || 'J&T Express',
        noResi: payload.nomorResi || '-',
        tglKirimCust: todayStr,
        status: 'Dikirim ke Pelanggan',
        catatan: payload.catatan || '-',
      },
      create: {
        id: `PCK-${compactDate}-${Math.floor(Math.random() * 10000)}`,
        orderId: ord.id,
        tglPacking: todayStr,
        petugas: user.namaLengkap,
        namaPenerima: payload.namaPenerima || ord.namaPelanggan,
        alamat: payload.alamatPengiriman || '-',
        kurir: payload.kurir || 'J&T Express',
        noResi: payload.nomorResi || '-',
        tglKirimCust: todayStr,
        status: 'Dikirim ke Pelanggan',
        catatan: payload.catatan || '-',
      },
    }),
    prisma.order.update({ where: { id: ord.id }, data: { statusOrder: 'Dikirim' } }),
  ]);

  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:online',
    type: 'ONLINE_SHIPPING_PATCH',
    orderId: ord.id,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: { orderId: ord.id, statusOrder: 'Dikirim' },
  });
  await logGasActivity(user.userId, user.username, 'Kirim Paket Pelanggan', 'Pengiriman', ord.id, 'Siap Kirim', 'Dikirim', `Pesanan lengkap ${totalPcsOrder} PCS dikirim ke kurir ${payload.kurir || ''}`);
  return { success: true, message: 'Pesanan telah 100% lengkap dan berhasil diproses untuk pengiriman pelanggan!' };
}

function summarizeOfflineOrderCardMetrics(ord: {
  totalPcs?: number | null;
  statusOrder?: string | null;
  sublim?: { status?: string | null } | null;
  qc?: { jmlSiapJahit?: number | null } | null;
  namesets: { namaPemain?: string | null; nomorPunggung?: string | null; ukuran?: string | null; keterangan?: string | null }[];
}) {
  const totalPcsPO = Number(ord.totalPcs) || 0;
  const seenOfflineNs = new Set<string>();
  let totalNamesets = 0;
  let sublimDone = 0;
  let qcDone = 0;
  let packingDone = 0;

  for (const ns of ord.namesets) {
    const ket = ns.keterangan || '';
    const pNama = ns.namaPemain || '-';
    const pNo = ns.nomorPunggung || '-';
    const pUk = ns.ukuran || '-';
    if (totalPcsPO === 1) {
      const k = `${pNama.trim()}|${pNo.trim()}|${pUk.trim()}`.toLowerCase();
      if (seenOfflineNs.has(k)) continue;
      seenOfflineNs.add(k);
    }
    totalNamesets++;
    if (ket.includes('[S:OK]')) sublimDone++;
    if (ket.includes('[Q:OK]')) qcDone++;
    if (ket.includes('[P:OK]')) packingDone++;
  }

  const unitTotal = totalNamesets > 0 ? totalNamesets : totalPcsPO;
  if (totalNamesets === 0) {
    if (ord.sublim?.status === 'Selesai') sublimDone = unitTotal;
    qcDone = Math.min(unitTotal, Math.max(0, Number(ord.qc?.jmlSiapJahit) || 0));
    if (ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai') {
      sublimDone = unitTotal;
      qcDone = unitTotal;
      packingDone = unitTotal;
    }
  }

  const pct = (done: number, total: number) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0);
  return {
    unitTotal,
    sublimDone,
    qcDone,
    packingDone,
    sublimPct: pct(sublimDone, unitTotal),
    qcPct: pct(qcDone, unitTotal),
    packingPct: pct(packingDone, unitTotal),
    sisaJahit: Math.max(0, unitTotal - qcDone),
  };
}

export async function handleGetProductionWorksheetOffline(poId: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);
  const selectedId = typeof poId === 'string' && poId !== token ? poId : null;

  return withServerMicroCache(
    `worksheetOff:${selectedId || 'default'}:${canSeeFinance ? 'fin' : 'ops'}`,
    ['stage', 'order'],
    60000,
    async () => {
      const orders = await prisma.order.findMany({
        where: {
          isDeleted: false,
          tipeOrder: 'Offline',
          NOT: { statusOrder: { in: ['Dibatalkan', 'Selesai', 'Dikirim'] } },
        },
        orderBy: [{ tanggalOrder: 'desc' }, { createdAt: 'desc' }],
        include: { items: { select: ORDER_ITEM_LIGHT_SELECT }, namesets: true, sublim: true, qc: true },
      });

      const offlineOrders = orders.filter((ord) => {
        const stats = summarizeOfflineOrderCardMetrics(ord);
        return !(stats.unitTotal > 0 && stats.packingDone >= stats.unitTotal);
      });

      if (offlineOrders.length === 0) {
        return { syncSeq: nextRealtimeSeq(), poCards: [], selectedPO: null, canSeeFinance };
      }

      let targetOrder = selectedId
        ? offlineOrders.find((o) => o.id === selectedId || o.nomorOrder === selectedId)
        : undefined;
      if (!targetOrder) targetOrder = offlineOrders[0];

      const poCards = offlineOrders.map((o) => {
        const stats = summarizeOfflineOrderCardMetrics(o);
        return {
          orderId: o.id,
          nomorOrder: o.nomorOrder,
          namaPelanggan: o.namaPelanggan || '-',
          totalPcs: o.totalPcs || stats.unitTotal || 0,
          unitTotal: stats.unitTotal,
          sublimDone: stats.sublimDone,
          qcDone: stats.qcDone,
          packingDone: stats.packingDone,
          sublimPct: stats.sublimPct,
          qcPct: stats.qcPct,
          packingPct: stats.packingPct,
          sisaJahit: stats.sisaJahit,
          statusBadge: o.statusOrder || 'Siap Produksi',
          jenisPesanan: o.jenisPesanan || 'Full Order',
          isReadyStock: String(o.jenisPesanan || '').toLowerCase() === 'ready stock',
          deadline: o.deadline || '-',
          isSelected: o.id === targetOrder!.id,
        };
      });

      const selItem = targetOrder.items[0];
      const photoMetaMap = await getOrderItemPhotoMetaMap([targetOrder.id]);
      const selPhotos = selItem ? photoMetaMap[selItem.id] : undefined;
      const itemById: Record<string, any> = {};
      for (const it of targetOrder.items) itemById[it.id] = it;

      let sublimDone = 0;
      let qcDone = 0;
      let packingDone = 0;
      const totalPcsPO = targetOrder.totalPcs || 0;
      const seenOfflineNs = new Set<string>();
      const playerList: any[] = [];

      for (const ns of targetOrder.namesets) {
        const ket = ns.keterangan || '';
        const pNama = ns.namaPemain || '-';
        const pNo = ns.nomorPunggung || '-';
        const pUk = ns.ukuran || '-';
        if (totalPcsPO === 1) {
          const k = `${pNama.trim()}|${pNo.trim()}|${pUk.trim()}`.toLowerCase();
          if (seenOfflineNs.has(k)) continue;
          seenOfflineNs.add(k);
        }
        const sSublim = ket.includes('[S:OK]');
        const sQC = ket.includes('[Q:OK]');
        const sPack = ket.includes('[P:OK]');
        if (sSublim) sublimDone++;
        if (sQC) qcDone++;
        if (sPack) packingDone++;
        const nsItem = (ns.itemId && itemById[ns.itemId]) || selItem;
        const no = playerList.length + 1;
        playerList.push({
          namesetId: ns.id,
          noUrut: (no < 10 ? '0' : '') + no,
          namaPemain: pNama,
          nomorPunggung: pNo,
          ukuran: pUk,
          lengan: nsItem?.modelLengan || 'Pendek',
          keterangan: ket.replace(/\[[SQP]:OK\]/g, '').trim() || '-',
          stepSublim: sSublim,
          stepQC: sQC,
          stepPacking: sPack,
        });
      }

      const jenisOrderRaw = String(targetOrder.jenisPesanan || '').trim();
      const jenisOrderLow = jenisOrderRaw.toLowerCase();
      const resolvedFormatPaket =
        jenisOrderRaw && jenisOrderLow !== 'full order'
          ? jenisOrderRaw
          : selItem?.jenisProduk || jenisOrderRaw || 'Full Order';

      return {
        syncSeq: nextRealtimeSeq(),
        poCards,
        canSeeFinance,
        selectedPO: {
          orderId: targetOrder.id,
          nomorPO: targetOrder.nomorOrder,
          namaTim: targetOrder.namaPelanggan || '-',
          totalPcs: totalPcsPO,
          statusBayar: canSeeFinance ? targetOrder.statusBayar || '-' : null,
          dpLunas: canSeeFinance ? targetOrder.totalBayar || 0 : null,
          sisaTagihan: canSeeFinance ? targetOrder.sisaTagihan || 0 : null,
          deadline: targetOrder.deadline || '-',
          jenisPesanan: targetOrder.jenisPesanan || 'Full Order',
          isReadyStock: jenisOrderLow === 'ready stock',
          formatPaket: resolvedFormatPaket,
          bahanKain: selItem?.materialKain || '-',
          konstruksiKerah: selItem?.modelKerah || '-',
          bahanRib: selItem?.modelBawah || '-',
          konfigurasiLengan: selItem?.modelLengan || '-',
          profilTinta: selItem?.warna || '-',
          catatanKhusus: targetOrder.catatan || '-',
          supervisor: targetOrder.createdBy || '-',
          spkDicetak: targetOrder.createdAt || '-',
          accPhotos: {
            tampakDepan: selPhotos?.fotoDepan || '',
            tampakBelakang: selPhotos?.fotoBelakang || '',
            detailKerah: selPhotos?.fotoKerah || '',
            detailLengan: selPhotos?.fotoBawah || '',
          },
          players: playerList,
          metrics: {
            sublimDone,
            sublimTotal: playerList.length > 0 ? playerList.length : totalPcsPO,
            qcDone,
            qcTotal: playerList.length > 0 ? playerList.length : totalPcsPO,
            packingDone,
            packingTotal: playerList.length > 0 ? playerList.length : totalPcsPO,
            sisaJahit: Math.max(0, (playerList.length > 0 ? playerList.length : totalPcsPO) - qcDone),
          },
        },
      };
    }
  );
}

export async function handleTogglePlayerStep(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const stepKey = payload.stepKey;
  if (stepKey === 'sublim') assertStageRolePermission(user, 'SUBLIM', 'Sublim');
  else if (stepKey === 'qc') assertStageRolePermission(user, 'QC', 'QC');
  else if (stepKey === 'packing') assertStageRolePermission(user, 'PACKING', 'Packing & Kirim');

  const ns = await prisma.orderNameset.findUnique({ where: { id: payload.namesetId } });
  if (!ns) throw new Error('Data pemain tidak ditemukan di server.');
  const tagMap: Record<string, string> = { sublim: '[S:OK]', qc: '[Q:OK]', packing: '[P:OK]' };
  const tag = tagMap[stepKey];
  const cur = ns.keterangan || '';
  const nextDone = !cur.includes(tag);
  const newKet = nextDone ? (cur + ' ' + tag).trim() : cur.replace(tag, '').trim();
  await prisma.orderNameset.update({ where: { id: ns.id }, data: { keterangan: newKet } });

  const allNs = await prisma.orderNameset.findMany({ where: { orderId: ns.orderId } });
  const packOk = allNs.filter((x) => (x.keterangan || '').includes('[P:OK]')).length;
  let poCompleted = false;
  if (allNs.length > 0 && packOk >= allNs.length) {
    await prisma.order.updateMany({ where: { id: ns.orderId }, data: { statusOrder: 'Selesai' } });
    poCompleted = true;
  }

  await bumpStageRev();
  await publishRealtimeEvent({
    channel: 'artees:ws:offline',
    type: 'OFFLINE_PLAYER_STEP',
    orderId: ns.orderId,
    actorUserId: user.userId,
    actorName: user.namaLengkap,
    payload: {
      orderId: ns.orderId,
      namesetId: ns.id,
      stepKey,
      done: nextDone,
      poCompleted,
    },
  });
  const updatedSnapshot = await buildSafeWorksheetOrderSnapshot(ns.orderId);
  if (updatedSnapshot) {
    await publishRealtimeEvent({
      channel: 'artees:ws:online',
      type: 'ORDER_UPSERT',
      orderId: ns.orderId,
      actorUserId: user.userId,
      actorName: user.namaLengkap,
      payload: { orderId: ns.orderId, orderSnapshot: updatedSnapshot },
    });
  } else if (poCompleted) {
    await publishRealtimeEvent({
      channel: 'artees:ws:online',
      type: 'ONLINE_SHIPPING_PATCH',
      orderId: ns.orderId,
      actorUserId: user.userId,
      actorName: user.namaLengkap,
      payload: { orderId: ns.orderId, statusOrder: 'Selesai' },
    });
  }

  return {
    success: true,
    poCompleted,
    message: poCompleted
      ? 'Seluruh pemain selesai! PO otomatis dipindahkan ke Laporan Selesai.'
      : `Status ${String(stepKey).toUpperCase()} diperbarui.`,
  };
}

async function ensureMasterModelSeeds() {
  const count = await prisma.masterModel.count();
  if (count > 0) return;
  const seeds = [
    { id: 'MDL-001', namaModel: 'Jersey V-Neck Pendek', tarifJahit: 12000, catatan: 'Standar jahit reguler' },
    { id: 'MDL-002', namaModel: 'Jersey Kerah Wangky', tarifJahit: 15000, catatan: 'Pakai kerah polo / wangky' },
    { id: 'MDL-003', namaModel: 'Jersey Lengan Panjang', tarifJahit: 15000, catatan: 'Lengan panjang rib' },
    { id: 'MDL-004', namaModel: 'Jersey Kiper Padded', tarifJahit: 18000, catatan: 'Busa siku / padded' },
    { id: 'MDL-005', namaModel: 'Celana Printing', tarifJahit: 10000, catatan: 'Celana olahraga sublim' },
  ];
  await prisma.masterModel.createMany({ data: seeds.map((s) => ({ ...s, kategori: 'Jersey', isActive: true })) });
}

async function ensurePricelistSeeds() {
  const count = await prisma.pricelistRule.count();
  if (count > 0) return;
  const seeds = [
    ['PRC-007', 'Semua Model', 'Semua Bahan', 'XXL (Dewasa)', 10000],
    ['PRC-008', 'Semua Model', 'Semua Bahan', '3XL (Dewasa)', 15000],
    ['PRC-009', 'Semua Model', 'Semua Bahan', '4XL (Dewasa)', 20000],
    ['PRC-010', 'Semua Model', 'Semua Bahan', 'Anak (2-4 Thn)', -20000],
    ['PRC-011', 'Semua Model', 'Semua Bahan', 'L Anak (5-6 Thn)', -20000],
    ['PRC-012', 'Semua Model', 'Semua Bahan', 'XL Anak (7-8 Thn)', -15000],
    ['PRC-013', 'Semua Model', 'Semua Bahan', '2XL Anak (9-10 Thn)', -10000],
    ['PRC-014', 'Semua Model', 'Semua Bahan', '3XL Anak (11-12 Thn)', 0],
  ] as const;
  await prisma.pricelistRule.createMany({
    data: seeds.map(([id, namaModel, bahan, ukuran, harga]) => ({
      id,
      tipeOrder: 'Online',
      namaModel,
      bahan,
      ukuran,
      harga,
      catatan: 'Aktif',
    })),
  });
}

export async function handleGetMasterModels(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
  await ensureMasterModelSeeds();
  const rows = await prisma.masterModel.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } });
  return rows.map((m) => ({
    modelId: m.id,
    namaModel: m.namaModel,
    tarifJahit: canSeePrice ? m.tarifJahit : null,
    catatan: m.catatan || '-',
    status: m.isActive ? 'Aktif' : 'Dihapus',
  }));
}

export async function handleSaveMasterModel(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSetPrice = isOwnerOrAdminRole(user.role);
  if (!canSetPrice && user.role !== 'QC') throw new Error('Akses ditolak: Anda tidak berwenang menambah model.');
  const nama = String(payload?.namaModel || '').trim();
  if (!nama) throw new Error('Nama model wajib diisi.');
  const tarif = canSetPrice ? parseFloat(payload.tarifJahit) || 0 : 0;

  if (payload?.modelId) {
    if (!canSetPrice) throw new Error('Hanya Owner/Admin yang dapat mengedit master model.');
    await prisma.masterModel.update({
      where: { id: payload.modelId },
      data: { namaModel: nama, tarifJahit: tarif, catatan: payload.catatan || '-' },
    });
    await logGasActivity(user.userId, user.username, 'Edit Master Model', 'Konveksi', payload.modelId, '-', `${nama} (Rp ${tarif})`, 'Update master model');
    return { success: true, message: `Model "${nama}" berhasil diperbarui!` };
  }
  const newId = `MDL-${formatWibCompactDate()}-${makeRand3()}`;
  await prisma.masterModel.create({
    data: { id: newId, namaModel: nama, kategori: 'Jersey', tarifJahit: tarif, catatan: payload.catatan || '-', isActive: true },
  });
  await logGasActivity(user.userId, user.username, 'Tambah Master Model', 'Konveksi', newId, '-', nama, 'Tambah model baru ke dropdown');
  return { success: true, modelId: newId, namaModel: nama, message: `Model "${nama}" berhasil disimpan ke Master Dropdown!` };
}

export async function handleDeleteMasterModel(modelId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner/Admin yang dapat menghapus model.');
  const mdl = await prisma.masterModel.findUnique({ where: { id: modelId } });
  if (!mdl) throw new Error('Model tidak ditemukan.');
  await prisma.masterModel.update({ where: { id: modelId }, data: { isActive: false } });
  await logGasActivity(user.userId, user.username, 'Hapus Master Model', 'Konveksi', modelId, mdl.namaModel, 'Dihapus', 'Hapus model jersey');
  return { success: true, message: `Model "${mdl.namaModel}" berhasil dihapus.` };
}

export async function handleGetPricelist(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  await ensurePricelistSeeds();
  const rows = await prisma.pricelistRule.findMany({
    where: { NOT: { catatan: 'Dihapus' } },
    orderBy: { id: 'asc' },
  });
  const models = await handleGetMasterModels(token, user);
  return {
    rules: rows.map((r) => ({
      priceId: r.id,
      namaModel: r.namaModel,
      bahanKain: r.bahan,
      ukuran: r.ukuran || 'Semua Standar (XS-L)',
      hargaJual: r.harga,
      status: r.catatan || 'Aktif',
    })),
    models,
  };
}

export async function handleSavePricelistRule(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengatur Pricelist.');
  const harga = parseFloat(payload?.hargaJual);
  if (isNaN(harga)) throw new Error('Nominal harga tidak valid.');

  const namaModel = payload.namaModel || 'Semua Model';
  if (payload?.priceId) {
    await prisma.pricelistRule.update({
      where: { id: payload.priceId },
      data: {
        namaModel,
        bahan: payload.bahanKain || 'Semua Bahan',
        ukuran: payload.ukuran || 'Semua Standar (XS-L)',
        harga,
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Pricelist', 'Order', payload.priceId, '-', `${namaModel} Rp ${harga}`, 'Update aturan pricelist');
    return { success: true, message: 'Aturan Pricelist berhasil diperbarui & disinkronkan!' };
  }
  const newId = `PRC-${formatWibCompactDate()}-${makeRand3()}`;
  await prisma.pricelistRule.create({
    data: {
      id: newId,
      tipeOrder: 'Online',
      namaModel,
      bahan: payload.bahanKain || 'Semua Bahan',
      ukuran: payload.ukuran || 'Semua Standar (XS-L)',
      harga,
      catatan: 'Aktif',
    },
  });
  if (namaModel.toLowerCase() !== 'semua model') {
    const existsModel = await prisma.masterModel.findFirst({ where: { namaModel: { equals: namaModel, mode: 'insensitive' }, isActive: true } });
    if (!existsModel) {
      await prisma.masterModel.create({
        data: { id: `MDL-${formatWibCompactDate()}-${makeRand3()}`, namaModel, kategori: 'Jersey', tarifJahit: 0, catatan: 'Auto-sync dari Pricelist Jual', isActive: true },
      });
    }
  }
  await logGasActivity(user.userId, user.username, 'Tambah Pricelist', 'Order', newId, '-', `${namaModel} Rp ${harga}`, 'Tambah aturan pricelist');
  return { success: true, message: 'Aturan Pricelist baru berhasil disimpan & disinkronkan ke Master Model!' };
}

export async function handleDeletePricelistRule(priceId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat menghapus Pricelist.');
  await prisma.pricelistRule.update({ where: { id: priceId }, data: { catatan: 'Dihapus' } });
  await logGasActivity(user.userId, user.username, 'Hapus Pricelist', 'Order', priceId, '-', 'Dihapus', 'Hapus aturan pricelist');
  return { success: true, message: 'Aturan Pricelist berhasil dihapus.' };
}

const SJ_TAMBAHAN_SORE_TAG = '[TAMBAHAN_SORE]';
const ALLOWED_SJ_SESI = new Set(['KLOTER 1', 'KLOTER 2', 'KLOTER 3', 'KLOTER 4', 'KLOTER 5', 'SORE', 'URGENT']);

function normalizeSjSesiKirim(raw?: unknown): string {
  const s = String(raw || '').trim().toUpperCase();
  return ALLOWED_SJ_SESI.has(s) ? s : '';
}

function parseSuratJalanCatatanMeta(rawCat?: string | null) {
  const raw = String(rawCat || '');
  const isLunas = raw.includes('[LUNAS:');
  const mInv = raw.match(/\[LUNAS:([^\]]+)\]/);
  const invoiceNo = mInv ? mInv[1] : '';
  const isTambahanSore = raw.includes(SJ_TAMBAHAN_SORE_TAG);
  const mSesi = raw.match(/\[SESI:([^\]]+)\]/i);
  let sesiKirim = mSesi ? normalizeSjSesiKirim(mSesi[1]) : '';
  if (!sesiKirim && isTambahanSore) sesiKirim = 'SORE';
  const cleanCatatan =
    raw
      .replace(/\[LUNAS:[^\]]+\]/g, '')
      .replace(/\[TAMBAHAN_SORE\]/g, '')
      .replace(/\[SESI:[^\]]+\]/gi, '')
      .trim() || '-';
  return { isLunas, invoiceNo, isTambahanSore: isTambahanSore || sesiKirim === 'SORE', sesiKirim, cleanCatatan };
}

function buildSuratJalanCatatanStr(rawNote: unknown, isTambahanSore: boolean, sesiKirim?: unknown): string {
  const clean = String(rawNote ?? '-')
    .replace(/\[TAMBAHAN_SORE\]/g, '')
    .replace(/\[SESI:[^\]]+\]/gi, '')
    .trim();
  const normSesi = normalizeSjSesiKirim(sesiKirim) || (isTambahanSore ? 'SORE' : '');
  const tags: string[] = [];
  if (normSesi === 'SORE') {
    tags.push(SJ_TAMBAHAN_SORE_TAG);
  } else if (normSesi) {
    tags.push(`[SESI:${normSesi}]`);
  }
  const base = clean && clean !== '-' ? clean : '';
  if (tags.length === 0) return base || '-';
  return base ? `${base} ${tags.join(' ')}` : tags.join(' ');
}

const MASTER_MITRA_KONVEKSI_SETTING_KEY = 'MASTER_MITRA_KONVEKSI_JSON';

async function getMasterKonveksiList_(): Promise<string[]> {
  const saved = await getSettingJson<string[]>(MASTER_MITRA_KONVEKSI_SETTING_KEY, []);
  if (Array.isArray(saved) && saved.length > 0) {
    const uniq: string[] = [];
    const seen = new Set<string>();
    for (const raw of saved) {
      const name = String(raw || '').trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      uniq.push(name);
    }
    if (uniq.length > 0) return uniq.sort((a, b) => a.localeCompare(b, 'id'));
  }
  const existingRows = await prisma.konveksiKirim.findMany({
    select: { namaKonveksi: true },
    distinct: ['namaKonveksi'],
  });
  const seedSet = new Map<string, string>();
  for (const r of existingRows) {
    const n = String(r.namaKonveksi || '').trim();
    if (n && !seedSet.has(n.toLowerCase())) seedSet.set(n.toLowerCase(), n);
  }
  if (seedSet.size === 0) {
    seedSet.set('panghegar', 'Panghegar');
    seedSet.set('fake', 'Fake');
  }
  const initial = Array.from(seedSet.values()).sort((a, b) => a.localeCompare(b, 'id'));
  await setSettingJson(MASTER_MITRA_KONVEKSI_SETTING_KEY, initial);
  return initial;
}

export async function handleSaveMasterKonveksi(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner, Admin, atau Kepala Produksi yang dapat mengelola Master Mitra Konveksi.');
  }
  const action = String(payload?.action || 'add').trim().toLowerCase();
  const list = await getMasterKonveksiList_();

  if (action === 'add') {
    const newName = String(payload?.nama || '').trim();
    if (!newName) throw new Error('Nama Mitra Konveksi wajib diisi.');
    if (list.some((x) => x.toLowerCase() === newName.toLowerCase())) {
      throw new Error(`Mitra "${newName}" sudah ada di daftar resmi.`);
    }
    const nextList = [...list, newName].sort((a, b) => a.localeCompare(b, 'id'));
    await setSettingJson(MASTER_MITRA_KONVEKSI_SETTING_KEY, nextList);
    await logGasActivity(user.userId, user.username, 'Tambah Mitra Konveksi', 'Konveksi', newName, '-', newName, 'Tambah pilihan resmi dropdown Konveksi');
    return { success: true, list: nextList, message: `Mitra "${newName}" berhasil ditambahkan ke dropdown!` };
  }

  if (action === 'rename') {
    const oldName = String(payload?.oldName || '').trim();
    const newName = String(payload?.newName || '').trim();
    if (!oldName || !newName) throw new Error('Nama lama dan nama baru wajib diisi.');
    if (oldName === newName) return { success: true, list, message: 'Tidak ada perubahan nama mitra.' };

    const matchingRows = await prisma.konveksiKirim.findMany({
      select: { id: true, namaKonveksi: true },
    });
    const targetIds = matchingRows
      .filter((r) => String(r.namaKonveksi || '').trim().toLowerCase() === oldName.toLowerCase())
      .map((r) => r.id);

    if (targetIds.length > 0) {
      await prisma.konveksiKirim.updateMany({
        where: { id: { in: targetIds } },
        data: { namaKonveksi: newName },
      });
    }

    const nextMap = new Map<string, string>();
    for (const item of list) {
      if (item.toLowerCase() === oldName.toLowerCase()) continue;
      nextMap.set(item.toLowerCase(), item);
    }
    nextMap.set(newName.toLowerCase(), newName);
    const nextList = Array.from(nextMap.values()).sort((a, b) => a.localeCompare(b, 'id'));
    await setSettingJson(MASTER_MITRA_KONVEKSI_SETTING_KEY, nextList);
    await logGasActivity(user.userId, user.username, 'Gabung / Ubah Mitra Konveksi', 'Konveksi', newName, oldName, `${newName} (${targetIds.length} baris SJ)`, 'Normalisasi & penggabungan data Mitra Konveksi');
    return {
      success: true,
      list: nextList,
      updatedRows: targetIds.length,
      message: `"${oldName}" berhasil digabung/diubah menjadi "${newName}" (${targetIds.length} item Surat Jalan diperbarui)!`,
    };
  }

  if (action === 'delete') {
    const targetName = String(payload?.nama || '').trim();
    if (!targetName) throw new Error('Nama mitra wajib dipilih.');
    const nextList = list.filter((x) => x.toLowerCase() !== targetName.toLowerCase());
    if (nextList.length === 0) throw new Error('Minimal harus tersisa 1 Mitra Konveksi di daftar dropdown.');
    await setSettingJson(MASTER_MITRA_KONVEKSI_SETTING_KEY, nextList);
    await logGasActivity(user.userId, user.username, 'Hapus Mitra Konveksi', 'Konveksi', targetName, targetName, 'Dihapus dari dropdown', 'Hapus pilihan mitra dari dropdown SJ baru');
    return { success: true, list: nextList, message: `Mitra "${targetName}" dihapus dari pilihan dropdown baru.` };
  }

  throw new Error('Aksi Master Mitra Konveksi tidak dikenal.');
}

export async function handleGetSuratJalanData(
  token?: string | null,
  cookieUser?: GasUser | null,
  opts?: { summaryOnly?: boolean } | any
) {
  const user = await requireGasUser(token, cookieUser);
  const canSeePrice = isOwnerOrAdminRole(user.role);
  const canManageKonveksi = isProductionSupervisorOrAdminRole(user.role);
  const summaryOnly = !!(opts && typeof opts === 'object' && opts.summaryOnly);

  return withServerMicroCache(
    `suratJalan:${canSeePrice ? 'fin' : 'ops'}:${summaryOnly ? 'sum' : 'full'}`,
    ['stage', 'order', 'finance', 'master'],
    60000,
    async () => {
      const [orders, photoMetaMap, kirimRows, kembaliRows, masterModels, masterKonveksiList, desainMap, sjLenganMap, sjSpecMap, readyOrderMap] = await Promise.all([
        prisma.order.findMany({
          select: {
            id: true,
            nomorOrder: true,
            tipeOrder: true,
            tanggalOrder: true,
            namaPelanggan: true,
            deadline: true,
            catatan: true,
            totalPcs: true,
            desainSent: true,
            statusOrder: true,
            jenisPesanan: true,
            isDeleted: true,
            items: { select: ORDER_ITEM_LIGHT_SELECT, orderBy: { id: 'asc' } },
            namesets: summaryOnly ? false : { select: { keterangan: true } },
            sublim: summaryOnly ? false : { select: { status: true } },
            qc: summaryOnly ? false : { select: { jmlSiapJahit: true } },
          },
          orderBy: [{ tanggalOrder: 'desc' }],
        }),
        summaryOnly ? Promise.resolve({} as Record<string, OrderItemPhotoUrls>) : getOrderItemPhotoMetaMap(),
        prisma.konveksiKirim.findMany({ orderBy: { id: 'desc' } }),
        prisma.konveksiKembali.findMany(),
        handleGetMasterModels(token, user),
        getMasterKonveksiList_(),
        getSettingJson<Record<string, boolean>>('WORKSHEET_DESAIN_FLAGS_JSON', {}),
        getSettingJson<Record<string, string>>('SJ_LINE_LENGAN_JSON', {}),
        getSettingJson<Record<string, any>>('SJ_LINE_SPEC_JSON', {}),
        getSettingJson<Record<string, any[]>>(READY_ORDER_ITEMS_KEY, {}),
      ]);

      const tarifByModel: Record<string, number> = {};
      if (canSeePrice) {
        for (const m of masterModels) {
          tarifByModel[(m.namaModel || '').toLowerCase().trim()] = m.tarifJahit || 0;
        }
      }

      const kembaliByKirimId: Record<string, number> = {};
      const returnsByKirimId: Record<string, any[]> = {};
      const lastReturnByKirimId: Record<string, any> = {};
      for (const b of kembaliRows) {
        kembaliByKirimId[b.kirimId] = (kembaliByKirimId[b.kirimId] || 0) + (b.jmlKembali || 0);
        if (!returnsByKirimId[b.kirimId]) returnsByKirimId[b.kirimId] = [];
        returnsByKirimId[b.kirimId].push({
          returnId: b.id,
          kirimId: b.kirimId,
          tanggal: b.tanggal || '-',
          jam: b.jam || '',
          jmlKembali: b.jmlKembali || 0,
          penerima: b.penerima || '-',
          catatan: b.catatan || '-',
        });
        const prev = lastReturnByKirimId[b.kirimId];
        if (!prev || `${b.tanggal} ${b.jam || ''}` >= `${prev.tanggal} ${prev.jam || ''}`) {
          lastReturnByKirimId[b.kirimId] = { tanggal: b.tanggal, jam: b.jam || '', petugas: b.penerima || '' };
        }
      }

      const terkirimByOrderId: Record<string, number> = {};
      const terkirimByOrderSpecKey: Record<string, Record<string, number>> = {};
      const legacyTerkirimByOrderId: Record<string, number> = {};
      const sjMap: Record<string, any> = {};
      const sjOrderKeys: string[] = [];

      for (const kr of kirimRows) {
        const jmlKirim = kr.jmlKirim || 0;
        const jmlKembali = kembaliByKirimId[kr.id] || 0;
        const catMeta = parseSuratJalanCatatanMeta(kr.catatan);
        const { isLunas, invoiceNo, isTambahanSore, sesiKirim, cleanCatatan } = catMeta;
        const savedSpec = sjSpecMap[kr.id] && typeof sjSpecMap[kr.id] === 'object' ? sjSpecMap[kr.id] : null;

        terkirimByOrderId[kr.orderId] = (terkirimByOrderId[kr.orderId] || 0) + jmlKirim;
        if (savedSpec?.specKey) {
          if (!terkirimByOrderSpecKey[kr.orderId]) terkirimByOrderSpecKey[kr.orderId] = {};
          terkirimByOrderSpecKey[kr.orderId][savedSpec.specKey] =
            (terkirimByOrderSpecKey[kr.orderId][savedSpec.specKey] || 0) + jmlKirim;
        } else {
          legacyTerkirimByOrderId[kr.orderId] = (legacyTerkirimByOrderId[kr.orderId] || 0) + jmlKirim;
        }
        if (!sjMap[kr.noSuratJalan]) {
          sjMap[kr.noSuratJalan] = {
            noSuratJalan: kr.noSuratJalan,
            namaKonveksi: kr.namaKonveksi,
            tanggal: kr.tanggal,
            jam: kr.jam || '-',
            petugas: kr.petugas || '-',
            catatan: cleanCatatan,
            isTambahanSore,
            sesiKirim,
            totalKirim: 0,
            totalKembali: 0,
            isLunas,
            invoiceNo,
            lines: [],
          };
          sjOrderKeys.push(kr.noSuratJalan);
        }
        if (isTambahanSore) sjMap[kr.noSuratJalan].isTambahanSore = true;
        if (sesiKirim && !sjMap[kr.noSuratJalan].sesiKirim) sjMap[kr.noSuratJalan].sesiKirim = sesiKirim;

        const tarifRow = canSeePrice ? kr.tarifPcs || tarifByModel[(kr.model || '').toLowerCase().trim()] || 0 : null;
        sjMap[kr.noSuratJalan].totalKirim += jmlKirim;
        sjMap[kr.noSuratJalan].totalKembali += jmlKembali;
        if (!isLunas) sjMap[kr.noSuratJalan].isLunas = false;

        sjMap[kr.noSuratJalan].lines.push({
          kirimId: kr.id,
          orderId: kr.orderId,
          namaModel: kr.model || 'Jersey',
          jmlKirim,
          jmlKembali,
          sisaBelum: Math.max(0, jmlKirim - jmlKembali),
          tarifPcs: tarifRow,
          subtotal: canSeePrice ? jmlKembali * (tarifRow || 0) : null,
          isLunas,
          invoiceNo,
          lineSpec: savedSpec,
          returns: returnsByKirimId[kr.id] || [],
        });
      }

      const orderInfoMap: Record<string, any> = {};
      const readyOrders: any[] = [];

      for (const ord of orders) {
        if (isOpeningReceivableOrder(ord)) continue;
        const oItems = ord.items.map((it) => {
          const namaModel = it.namaModel || 'Jersey Custom';
          const material = it.materialKain || 'Dryfit Milano 160gsm';
          const lengan = it.modelLengan || 'Pendek';
          const kerah = it.modelKerah || 'V-Neck';
          const bawah = it.modelBawah || 'Standar';
          const warna = it.warna || '';
          const ukuran = formatSuratJalanSize(it.ukuran);
          const combinedNotes = [ord.catatan || '', it.catatanItem || ''].join(' ');
          const rawWarna = warna && warna !== 'Custom' && warna !== '-' ? String(warna).trim() : '';
          const warnaAuto = extractSuratJalanColors(rawWarna + ' ' + combinedNotes) || (rawWarna ? rawWarna.toUpperCase() : '-');
          const specKey = [
            namaModel.trim().toLowerCase(),
            material.trim().toLowerCase(),
            lengan.trim().toLowerCase(),
            ukuran.trim().toLowerCase(),
            warnaAuto.trim().toLowerCase(),
          ].join('|');
          return {
            itemId: it.id,
            namaModel,
            material,
            lengan,
            kerah,
            bawah,
            warna,
            warnaAuto,
            ukuran,
            specKey,
            catatanItem: it.catatanItem || '',
            fotoDepan: (photoMetaMap[it.id]?.fotoDepan) ?? '',
            fotoBelakang: (photoMetaMap[it.id]?.fotoBelakang) ?? '',
            fotoKerah: (photoMetaMap[it.id]?.fotoKerah) ?? '',
            fotoBawah: (photoMetaMap[it.id]?.fotoBawah) ?? '',
            totalPcs: it.totalPcs || 1,
            stageProgress: it.stageProgress || '',
          };
        });
        const firstSpec = oItems[0] || {};
        orderInfoMap[ord.id] = {
          nomorOrder: ord.nomorOrder,
          namaPelanggan: ord.namaPelanggan,
          tipeOrder: ord.tipeOrder,
          deadline: ord.deadline || '-',
          catatan: ord.catatan || '-',
          specDetail: firstSpec,
        };

        if (summaryOnly) continue;
        if (ord.isDeleted) continue;
        if (['Dibatalkan', 'Dikirim', 'Selesai'].includes(ord.statusOrder)) continue;
        if (
          (ord.tipeOrder || '').toLowerCase() === 'makloon' ||
          (ord.jenisPesanan || '').toLowerCase().includes('maklun') ||
          (ord.jenisPesanan || '').toLowerCase() === 'ready stock'
        ) continue;

        const isOnlineOrder = (ord.tipeOrder || '').toLowerCase() === 'online';
        const sublimOrderDone = (ord as any).sublim?.status === 'Selesai';
        const nsRows = Array.isArray(ord.namesets) ? ord.namesets : [];
        const nsSub = nsRows.filter((n: any) => (n.keterangan || '').includes('[S:OK]')).length;
        const nsQc = nsRows.filter((n: any) => (n.keterangan || '').includes('[Q:OK]')).length;

        let itemSubCount = 0;
        let unitQcCount = 0;
        let unitDesainOkCount = 0;
        const ordReadyLines = Array.isArray(readyOrderMap[ord.id]) ? readyOrderMap[ord.id] : [];
        const itemUnitDetails = oItems.map((it, oIdx) => {
          const isReadyItem = !!resolveReadyStockIdForWorksheetItem(ordReadyLines, it.itemId, oIdx);
          const unitInfo = buildItemUnitStates(ord.id, !!ord.desainSent, {
            id: it.itemId,
            totalPcs: it.totalPcs,
            stageProgress: it.stageProgress,
          }, desainMap);
          let readyUnits = 0;
          for (const us of unitInfo.unitStates) {
            if (us.desainSent) unitDesainOkCount++;
            if (us.stageProgress.sublim) itemSubCount++;
            if (us.stageProgress.qc) unitQcCount++;
            const uDesain = !isOnlineOrder || us.desainSent;
            const uSublim = sublimOrderDone || us.stageProgress.sublim;
            const uQc = us.stageProgress.qc;
            if (!isReadyItem && uDesain && uSublim && uQc) readyUnits++;
          }
          return { item: it, qty: unitInfo.qty, readyUnits, isReadyItem };
        });

        const orderQcJml = Math.min(ord.totalPcs, Math.max(0, Number((ord as any).qc?.jmlSiapJahit) || 0));
        let qcReadyTotal = 0;
        const itemReadyAllocated: number[] = [];
        const allocateLegacyNonReady = (totalAvail: number) => {
          let rem = totalAvail;
          for (const d of itemUnitDetails) {
            if (d.isReadyItem || rem <= 0) {
              itemReadyAllocated.push(0);
              continue;
            }
            const take = Math.min(d.qty, rem);
            itemReadyAllocated.push(take);
            rem -= take;
          }
          return itemReadyAllocated.reduce((s, n) => s + n, 0);
        };

        if (isOnlineOrder) {
          if (unitQcCount > 0) {
            // Per-unit stageProgress active: count only units that passed Desain + Sublim + QC
            qcReadyTotal = itemUnitDetails.reduce((s, d) => s + d.readyUnits, 0);
            for (const d of itemUnitDetails) itemReadyAllocated.push(d.readyUnits);
          } else {
            // Legacy order-level fallback (e.g. 1-pcs orders with ProductionQC row but empty stageProgress.qc)
            const anyDesainOk = !!(ord.desainSent || desainMap[ord.id] || unitDesainOkCount > 0);
            const anySublimOk = sublimOrderDone || itemSubCount > 0 || nsSub > 0;
            const legacyTotal = anyDesainOk && anySublimOk && orderQcJml > 0 ? orderQcJml : 0;
            qcReadyTotal = allocateLegacyNonReady(legacyTotal);
          }
        } else {
          const anySublimOk = sublimOrderDone || itemSubCount > 0 || nsSub > 0;
          const offlineQcCount = Math.min(ord.totalPcs, Math.max(orderQcJml, unitQcCount, nsQc));
          const legacyOfflineTotal = anySublimOk && offlineQcCount > 0 ? offlineQcCount : 0;
          if (unitQcCount > 0 && unitQcCount >= offlineQcCount) {
            for (const d of itemUnitDetails) {
              itemReadyAllocated.push(d.readyUnits);
            }
            qcReadyTotal = itemReadyAllocated.reduce((s, n) => s + n, 0);
          } else {
            qcReadyTotal = allocateLegacyNonReady(legacyOfflineTotal);
          }
        }

        const sudahKirim = terkirimByOrderId[ord.id] || 0;
        const sisaSiapKirim = Math.max(0, qcReadyTotal - sudahKirim);
        if (sisaSiapKirim > 0) {
          // Group ready items by specKey and deduct already-sent counts (specKey matches first, then legacy FIFO)
          const groupedSpecs: Record<string, any> = {};
          const groupedOrder: string[] = [];
          itemUnitDetails.forEach((d, idx) => {
            const readyQty = itemReadyAllocated[idx] || 0;
            if (readyQty <= 0) return;
            const it = d.item;
            if (!groupedSpecs[it.specKey]) {
              groupedSpecs[it.specKey] = {
                specKey: it.specKey,
                namaModel: it.namaModel,
                material: it.material,
                lengan: it.lengan,
                ukuran: it.ukuran,
                warnaAuto: it.warnaAuto,
                jmlPcs: 0,
              };
              groupedOrder.push(it.specKey);
            }
            groupedSpecs[it.specKey].jmlPcs += readyQty;
          });

          const sentBySpec = { ...(terkirimByOrderSpecKey[ord.id] || {}) };
          let legacyRem = legacyTerkirimByOrderId[ord.id] || 0;
          const specLines: any[] = [];
          for (const sk of groupedOrder) {
            const g = groupedSpecs[sk];
            const sentSpecific = Math.min(g.jmlPcs, sentBySpec[sk] || 0);
            if (sentBySpec[sk]) sentBySpec[sk] -= sentSpecific;
            let remain = g.jmlPcs - sentSpecific;
            if (legacyRem > 0 && remain > 0) {
              const takeLegacy = Math.min(remain, legacyRem);
              remain -= takeLegacy;
              legacyRem -= takeLegacy;
            }
            if (remain > 0) {
              specLines.push({ ...g, jmlPcs: remain });
            }
          }

          if (specLines.length === 0) {
            specLines.push({
              specKey: firstSpec.specKey || 'default',
              namaModel: firstSpec.namaModel || 'Jersey V-Neck Pendek',
              material: firstSpec.material || '-',
              lengan: firstSpec.lengan || 'Pendek',
              ukuran: firstSpec.ukuran || '-',
              warnaAuto: firstSpec.warnaAuto || '-',
              jmlPcs: sisaSiapKirim,
            });
          }

          const nonReadyItems = oItems.filter((_, oIdx) => !itemUnitDetails[oIdx]?.isReadyItem);
          const prodSpec = specLines[0] || nonReadyItems[0] || firstSpec;
          readyOrders.push({
            orderId: ord.id,
            nomorOrder: ord.nomorOrder,
            tipeOrder: ord.tipeOrder,
            tanggalOrder: ord.tanggalOrder,
            deadline: ord.deadline || '-',
            namaPelanggan: ord.namaPelanggan,
            totalPcs: nonReadyItems.length > 0 ? nonReadyItems.reduce((s, x) => s + (x.totalPcs || 1), 0) : ord.totalPcs,
            qcReadyTotal,
            sudahKirim,
            sisaSiapKirim,
            defaultModel: prodSpec.namaModel || 'Jersey V-Neck Pendek',
            defaultLengan: prodSpec.lengan || 'Lengan Pendek',
            items: nonReadyItems.length > 0 ? nonReadyItems : oItems,
            specLines,
          });
        }
      }

      const suratJalanList = sjOrderKeys.map((key) => {
        const sj = sjMap[key];
        let hasOffline = false;
        let hasUrgent = false;
        let lastRet: any = null;
        for (const line of sj.lines) {
          const inf = orderInfoMap[line.orderId] || {};
          const sp = inf.specDetail || {};
          const ls = line.lineSpec || null;
          const combinedNotes = [inf.catatan || '', sp.catatanItem || ''].join(' ');
          const rawWarna = (ls?.warna && ls.warna !== '-' ? ls.warna : sp.warna) && (ls?.warna || sp.warna) !== 'Custom' && (ls?.warna || sp.warna) !== '-'
            ? String(ls?.warna || sp.warna).trim()
            : '';
          const warnaAuto = ls?.warna && ls.warna !== '-' ? String(ls.warna) : extractSuratJalanColors(rawWarna + ' ' + combinedNotes);
          line.nomorOrder = inf.nomorOrder || line.orderId;
          line.namaPelanggan = inf.namaPelanggan || '-';
          line.tipeOrder = inf.tipeOrder || 'Online';
          line.deadline = inf.deadline || '-';
          line.catatanOrder = inf.catatan || '-';
          line.specDetail = sp;
          line.ukuran = ls?.ukuran || sp.ukuran || '-';
          line.material = ls?.material || sp.material || '-';
          line.lengan = sjLenganMap[line.kirimId] || ls?.lengan || sp.lengan || '-';
          line.warnaAuto = warnaAuto || (rawWarna ? rawWarna.toUpperCase() : '-');
          line.keteranganUrgent = extractSuratJalanUrgent(combinedNotes);
          if (line.keteranganUrgent === 'URGENT') hasUrgent = true;
          if (line.tipeOrder === 'Offline') hasOffline = true;
          const rInfo = lastReturnByKirimId[line.kirimId];
          if (rInfo && (!lastRet || `${rInfo.tanggal} ${rInfo.jam}` >= `${lastRet.tanggal} ${lastRet.jam}`)) {
            lastRet = rInfo;
          }
        }
        sj.tipeSuratJalan = hasOffline ? 'Offline' : 'Online';
        sj.hasUrgent = hasUrgent;
        sj.sisaBelum = Math.max(0, (sj.totalKirim || 0) - (sj.totalKembali || 0));
        sj.lastReturnInfo = lastRet;
        sj.statusPenerimaan = sj.totalKembali >= sj.totalKirim && sj.totalKirim > 0 ? 'LENGKAP' : sj.totalKembali > 0 ? 'PARSIAL' : 'DI KONVEKSI';

        const batchMap: Record<string, any> = {};
        for (const line of sj.lines) {
          const lineReturns = Array.isArray(line.returns) ? line.returns : [];
          for (const ret of lineReturns) {
            const bKey = `${ret.tanggal}|${ret.jam || ''}|${ret.penerima || ''}|${ret.catatan || ''}`;
            if (!batchMap[bKey]) {
              batchMap[bKey] = {
                tanggal: ret.tanggal || '-',
                jam: ret.jam || '',
                penerima: ret.penerima || '-',
                catatan: ret.catatan || '-',
                totalPcs: 0,
                returnIds: [],
                items: [],
              };
            }
            batchMap[bKey].totalPcs += Number(ret.jmlKembali) || 0;
            batchMap[bKey].returnIds.push(ret.returnId);
            batchMap[bKey].items.push({
              nomorOrder: line.nomorOrder,
              namaPelanggan: line.namaPelanggan,
              namaModel: line.namaModel,
              material: line.material,
              lengan: line.lengan,
              ukuran: line.ukuran,
              warna: line.warnaAuto,
              jmlKembali: Number(ret.jmlKembali) || 0,
            });
          }
        }
        sj.returnBatches = Object.values(batchMap).sort((a: any, b: any) =>
          `${a.tanggal} ${a.jam}`.localeCompare(`${b.tanggal} ${b.jam}`)
        );
        return sj;
      });

      return { readyOrders, suratJalanList, masterModels, masterKonveksiList, canSeePrice, canManageKonveksi };
    }
  );
}

function getNextKloterNumberForPrefix(rows: Array<{ noSuratJalan: string }>): number {
  let maxNum = 0;
  const uniqueNumbers = new Set<string>();
  for (const r of rows) {
    const sj = String(r.noSuratJalan || '').trim();
    if (!sj) continue;
    uniqueNumbers.add(sj);
    const m = sj.match(/(?:KLOTER\s*|-?)(\d+)\s*$/i);
    if (m) {
      const n = parseInt(m[1], 10) || 0;
      if (n > maxNum) maxNum = n;
    }
  }
  return Math.max(maxNum, uniqueNumbers.size) + 1;
}

function buildSuratJalanKirimLines_(opts: {
  lines: any[];
  noSuratJalan: string;
  namaKonveksi: string;
  tanggal: string;
  jam: string;
  petugas: string;
  catatan: string;
  tglCompact: string;
  tarifMap: Record<string, number>;
  sjLenganMap: Record<string, string>;
  sjSpecMap: Record<string, any>;
}) {
  const {
    lines,
    noSuratJalan,
    namaKonveksi,
    tanggal,
    jam,
    petugas,
    catatan,
    tglCompact,
    tarifMap,
    sjLenganMap,
    sjSpecMap,
  } = opts;
  let totalPcsAll = 0;
  const toCreate: any[] = [];
  const randSalt = makeRand3();

  lines.forEach((ln: any, i: number) => {
    const pcs = parseInt(ln.jmlPcs, 10) || 0;
    if (pcs <= 0 || !ln.orderId) return;
    totalPcsAll += pcs;
    const kirimId = `KNV-${tglCompact}-${randSalt}-${Math.floor(1000 + Math.random() * 9000)}-${i}`;
    const modelName = ln.namaModel || 'Jersey V-Neck Pendek';
    if (ln.lengan) sjLenganMap[kirimId] = String(ln.lengan).trim();
    if (ln.specKey || ln.ukuran || ln.material || ln.warna || ln.lengan) {
      sjSpecMap[kirimId] = {
        specKey: ln.specKey ? String(ln.specKey) : '',
        material: ln.material ? String(ln.material).trim() : '',
        ukuran: ln.ukuran ? String(ln.ukuran).trim() : '',
        lengan: ln.lengan ? String(ln.lengan).trim() : '',
        warna: ln.warna ? String(ln.warna).trim() : '',
      };
    }
    const tarif = tarifMap[modelName.toLowerCase().trim()] || 0;
    toCreate.push({
      id: kirimId,
      noSuratJalan,
      orderId: ln.orderId,
      namaKonveksi,
      tanggal,
      jam,
      model: modelName,
      jmlQc: pcs,
      jmlKirim: pcs,
      tarifPcs: tarif,
      totalEstimasi: pcs * tarif,
      petugas,
      catatan,
    });
  });

  return { toCreate, totalPcsAll };
}

export async function handleCreateSuratJalanBatch(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role) && user.role !== 'QC') {
    throw new Error('Akses ditolak: Hanya Bagian QC, Kepala Produksi, Admin, atau Owner yang dapat membuat Surat Jalan Konveksi.');
  }
  const lines = Array.isArray(payload?.lines) ? payload.lines : [];
  if (lines.length === 0) throw new Error('Pilih minimal 1 pesanan untuk dibuatkan Surat Jalan.');

  const rawTgl = payload?.tanggal ? String(payload.tanggal).trim().slice(0, 10) : '';
  const tgl = /^\d{4}-\d{2}-\d{2}$/.test(rawTgl) ? rawTgl : formatWibDateOnly();
  const tglCompact = tgl.replace(/[^0-9]/g, '').slice(0, 8) || formatWibCompactDate();
  const jam = formatWibTimeOnly().slice(0, 5);
  const prefix = `SJ-KNV-${tglCompact}-`;

  const existing = await prisma.konveksiKirim.findMany({
    where: { noSuratJalan: { startsWith: prefix } },
    select: { noSuratJalan: true },
  });
  const nextSeq = getNextKloterNumberForPrefix(existing);
  const seqPadded = String(nextSeq).padStart(2, '0');
  const noSuratJalan = `${prefix}${seqPadded}`;

  const models = await prisma.masterModel.findMany({ where: { isActive: true } });
  const tarifMap: Record<string, number> = {};
  for (const m of models) tarifMap[m.namaModel.toLowerCase().trim()] = m.tarifJahit || 0;

  const masterKonveksiList = await getMasterKonveksiList_();
  const reqKonveksiRaw = String(payload?.namaKonveksi || '').trim();
  const canonicalKonveksi = masterKonveksiList.find((x) => x.toLowerCase() === reqKonveksiRaw.toLowerCase());
  if (!canonicalKonveksi) {
    throw new Error('Mitra Konveksi wajib dipilih dari daftar resmi. Hubungi Owner/Admin/Kepala Produksi jika perlu menambah mitra baru.');
  }

  const sjLenganMap = await getSettingJson<Record<string, string>>('SJ_LINE_LENGAN_JSON', {});
  const sjSpecMap = await getSettingJson<Record<string, any>>('SJ_LINE_SPEC_JSON', {});
  const isTambahanSore = Boolean(payload?.isTambahanSore) || String(payload?.sesiKirim || '').toUpperCase() === 'SORE';
  const sesiKirim = normalizeSjSesiKirim(payload?.sesiKirim) || (isTambahanSore ? 'SORE' : '');
  const catatanFinal = buildSuratJalanCatatanStr(payload?.catatan, isTambahanSore, sesiKirim);
  const { toCreate, totalPcsAll } = buildSuratJalanKirimLines_({
    lines,
    noSuratJalan,
    namaKonveksi: canonicalKonveksi,
    tanggal: tgl,
    jam,
    petugas: user.namaLengkap,
    catatan: catatanFinal,
    tglCompact,
    tarifMap,
    sjLenganMap,
    sjSpecMap,
  });

  await prisma.konveksiKirim.createMany({ data: toCreate });
  await Promise.all([
    setSettingJson('SJ_LINE_LENGAN_JSON', sjLenganMap),
    setSettingJson('SJ_LINE_SPEC_JSON', sjSpecMap),
  ]);
  await bumpSyncDomains(['stage', 'order', 'finance']);
  await logGasActivity(user.userId, user.username, 'Terbit Surat Jalan Konveksi', 'Konveksi', noSuratJalan, '-', `${canonicalKonveksi} (${totalPcsAll} PCS)`, 'QC terbitkan Surat Jalan');
  return { success: true, noSuratJalan, message: `Surat Jalan ${noSuratJalan} (${totalPcsAll} PCS) berhasil diterbitkan!` };
}

export async function handleTerimaSuratJalan(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role) && user.role !== 'PACKING') {
    throw new Error('Akses ditolak: Hanya Bagian Packing, Kepala Produksi, Admin, atau Owner yang berhak mengecek penerimaan dari konveksi.');
  }
  const rawTgl = payload?.tanggalTerima ? String(payload.tanggalTerima).trim().slice(0, 10) : '';
  const tgl = /^\d{4}-\d{2}-\d{2}$/.test(rawTgl) ? rawTgl : formatWibDateOnly();
  const jam = formatWibTimeOnly().slice(0, 5);
  const compactDate = formatWibCompactDate();
  const lines = Array.isArray(payload?.lines) ? payload.lines : [];
  const catatanVal = String(payload?.catatan || '').trim() || ('Dicek oleh ' + user.namaLengkap);
  let totalDiterimaNow = 0;

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const reqTerima = parseInt(ln.jmlTerimaBaru, 10) || 0;
    if (reqTerima <= 0) continue;

    const kirim = await prisma.konveksiKirim.findUnique({ where: { id: ln.kirimId } });
    if (!kirim) continue;
    const prevReturns = await prisma.konveksiKembali.findMany({ where: { kirimId: ln.kirimId } });
    const prevSum = prevReturns.reduce((s, r) => s + (r.jmlKembali || 0), 0);
    const actualSisa = Math.max(0, (kirim.jmlKirim || 0) - prevSum);
    const jmlTerima = Math.min(reqTerima, actualSisa);
    if (jmlTerima <= 0) continue;

    totalDiterimaNow += jmlTerima;
    const tarif = kirim.tarifPcs || 0;
    const sisa = Math.max(0, actualSisa - jmlTerima);
    await prisma.konveksiKembali.create({
      data: {
        id: `KMB-${compactDate}-${Date.now().toString().slice(-4)}-${makeRand3()}-${i}`,
        kirimId: ln.kirimId,
        orderId: ln.orderId,
        tanggal: tgl,
        jam,
        jmlKembali: jmlTerima,
        biayaAktual: jmlTerima * tarif,
        sisaBelum: sisa,
        penerima: user.namaLengkap,
        catatan: catatanVal,
      },
    });
  }
  if (totalDiterimaNow <= 0) throw new Error('Centang dan masukkan jumlah PCS diterima minimal 1 PCS (atau seluruh sisa item sudah lengkap).');
  await logGasActivity(user.userId, user.username, 'Terima Jahitan Konveksi', 'Konveksi', payload.noSuratJalan, '-', `${totalDiterimaNow} PCS`, 'Packing audit penerimaan Surat Jalan');
  return { success: true, message: `Penerimaan ${totalDiterimaNow} PCS untuk Surat Jalan ${payload.noSuratJalan} (${tgl}) berhasil dicatat!` };
}

export async function handleDeleteKonveksiReturnBatch(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang berhak membatalkan gelombang penerimaan.');
  }
  const returnIds: string[] = Array.isArray(payload?.returnIds)
    ? payload.returnIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
    : [];
  const noSuratJalan = String(payload?.noSuratJalan || '-').trim();
  if (returnIds.length === 0) throw new Error('Daftar ID penerimaan yang dibatalkan kosong.');

  const targetRows = await prisma.konveksiKembali.findMany({ where: { id: { in: returnIds } } });
  if (targetRows.length === 0) throw new Error('Data penerimaan tidak ditemukan atau sudah dihapus.');

  const kirimIds = Array.from(new Set(targetRows.map((r) => r.kirimId)));
  const kirimRows = await prisma.konveksiKirim.findMany({ where: { id: { in: kirimIds } } });
  const hasPaid = kirimRows.some((k) => (k.catatan || '').includes('[LUNAS:'));
  if (hasPaid) {
    throw new Error('Tidak dapat membatalkan gelombang penerimaan karena Surat Jalan ini sudah masuk Invoice Lunas.');
  }

  const totalRemovedPcs = targetRows.reduce((s, r) => s + (r.jmlKembali || 0), 0);
  await prisma.$transaction([
    prisma.konveksiKembali.deleteMany({ where: { id: { in: returnIds } } }),
  ]);

  await logGasActivity(
    user.userId,
    user.username,
    'Batalkan Penerimaan Konveksi',
    'Konveksi',
    noSuratJalan,
    `${totalRemovedPcs} PCS`,
    'DIBATALKAN',
    `Pembatalan gelombang penerimaan Surat Jalan ${noSuratJalan}`
  );
  return {
    success: true,
    message: `Gelombang penerimaan (${totalRemovedPcs} PCS) pada ${noSuratJalan} berhasil dibatalkan!`,
  };
}

export async function handleBayarInvoiceJahit(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Admin dan Owner yang berhak memproses Invoice & Pembayaran Jasa Jahit.');
  const todayStr = formatWibDateOnly();
  const compactDate = formatWibCompactDate();
  const noInvoice = `INV-JHT-${compactDate}-${makeRand3()}`;
  const lines = Array.isArray(payload?.lines) ? payload.lines : [];
  if (lines.length === 0) throw new Error('Tidak ada baris tagihan jahit untuk dibayar.');

  let grandTotal = 0;
  for (const ln of lines) {
    const jmlBayar = parseInt(ln.jmlKembali, 10) || 0;
    const tarif = parseFloat(ln.tarifPcs) || 0;
    const sub = jmlBayar * tarif;
    grandTotal += sub;
    const kRow = await prisma.konveksiKirim.findUnique({ where: { id: ln.kirimId } });
    if (kRow) {
      const retAgg = await prisma.konveksiKembali.aggregate({
        where: { kirimId: kRow.id },
        _sum: { jmlKembali: true },
      });
      const returnedTotal = retAgg._sum.jmlKembali || 0;
      if (returnedTotal < (kRow.jmlKirim || 0)) {
        throw new Error(
          `Item ${kRow.model || 'Jersey'} pada ${kRow.noSuratJalan} masih berstatus PARSIAL (${returnedTotal}/${kRow.jmlKirim} PCS). Tunggu penerimaan lengkap sebelum ditandai LUNAS.`
        );
      }
      const cleanCat = (kRow.catatan || '').replace(/\[LUNAS:[^\]]+\]/g, '').trim();
      await prisma.konveksiKirim.update({
        where: { id: kRow.id },
        data: { tarifPcs: tarif, totalEstimasi: sub, catatan: `${cleanCat ? cleanCat + ' ' : ''}[LUNAS:${noInvoice}]` },
      });
    }
  }
  if (grandTotal <= 0) throw new Error('Total nominal pembayaran jasa jahit harus lebih besar dari Rp 0.');

  await prisma.financeBiaya.create({
    data: {
      id: `BIAYA-${compactDate}-${Math.floor(Math.random() * 10000)}`,
      noTransaksi: noInvoice,
      tanggal: todayStr,
      jenisArus: 'Pengeluaran',
      kategori: 'Ongkos Jahit Konveksi',
      nominal: grandTotal,
      refId: noInvoice,
      keterangan: `Pembayaran Jasa Jahit Mingguan - ${payload.namaKonveksi || 'Semua Mitra'} (${payload.periodeLabel || todayStr})`,
      createdBy: user.namaLengkap,
    },
  });
  await logGasActivity(user.userId, user.username, 'Bayar Invoice Jahit Mingguan', 'Finance', noInvoice, 'Belum Lunas', `Rp ${grandTotal}`, `Pembayaran konveksi ${payload.namaKonveksi || ''}`);
  return {
    success: true,
    noInvoice,
    totalBayar: grandTotal,
    message: `Invoice ${noInvoice} (Rp ${grandTotal.toLocaleString('id-ID')}) ditandai LUNAS & otomatis masuk Buku Kas Pengeluaran!`,
  };
}

export async function handleUpdateSuratJalanBatch(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role) && user.role !== 'QC') {
    throw new Error('Akses ditolak: Anda tidak berwenang mengedit Surat Jalan Konveksi.');
  }
  const noSJ = payload?.noSuratJalan;
  if (!noSJ) throw new Error('Nomor Surat Jalan wajib diisi.');
  const rows = await prisma.konveksiKirim.findMany({ where: { noSuratJalan: noSJ } });
  if (rows.length === 0) throw new Error(`Surat Jalan ${noSJ} tidak ditemukan.`);
  if (rows.some((r) => (r.catatan || '').includes('[LUNAS:'))) {
    throw new Error('Surat Jalan ini sudah berstatus LUNAS di Invoice & Buku Kas, tidak dapat diedit.');
  }
  if (user.role === 'QC') {
    const returns = await prisma.konveksiKembali.findMany({ where: { kirimId: { in: rows.map((r) => r.id) } } });
    if (returns.some((r) => r.jmlKembali > 0)) {
      throw new Error('Akses ditolak: Barang pada Surat Jalan ini sudah diterima Packing. Hanya Admin/Owner/Kepala Produksi yang dapat mengedit.');
    }
  }

  const models = await prisma.masterModel.findMany({ where: { isActive: true } });
  const tarifMap: Record<string, number> = {};
  for (const m of models) tarifMap[m.namaModel.toLowerCase().trim()] = m.tarifJahit || 0;

  const masterKonveksiList = await getMasterKonveksiList_();
  const reqKonveksiRaw = String(payload?.namaKonveksi || '').trim();
  const canonicalKonveksi = reqKonveksiRaw
    ? masterKonveksiList.find((x) => x.toLowerCase() === reqKonveksiRaw.toLowerCase())
    : '';
  if (reqKonveksiRaw && !canonicalKonveksi && !isProductionSupervisorOrAdminRole(user.role)) {
    throw new Error('Mitra Konveksi wajib dipilih dari daftar resmi. Hubungi Owner/Admin/Kepala Produksi jika perlu menambah mitra baru.');
  }
  const finalKonveksiName = canonicalKonveksi || reqKonveksiRaw;
  const lineMap: Record<string, any> = {};
  for (const l of payload.lines || []) lineMap[l.kirimId] = l;

  const prevMetaFirst = parseSuratJalanCatatanMeta(rows[0].catatan);
  const hasSesiInPayload = payload?.sesiKirim !== undefined;
  const reqSesi = hasSesiInPayload ? normalizeSjSesiKirim(payload.sesiKirim) : prevMetaFirst.sesiKirim;
  const batchIsSore =
    typeof payload?.isTambahanSore === 'boolean'
      ? payload.isTambahanSore
      : reqSesi
        ? reqSesi === 'SORE'
        : prevMetaFirst.isTambahanSore;
  const batchSesi = hasSesiInPayload ? reqSesi : batchIsSore ? 'SORE' : prevMetaFirst.sesiKirim;
  const shouldUpdateCatatan = payload?.catatan !== undefined || typeof payload?.isTambahanSore === 'boolean' || hasSesiInPayload;
  const batchCatatan = buildSuratJalanCatatanStr(
    payload?.catatan !== undefined ? payload.catatan : prevMetaFirst.cleanCatatan,
    batchIsSore,
    batchSesi,
  );

  for (const r of rows) {
    const upd = lineMap[r.id];
    const newModel = upd?.namaModel || r.model || 'Jersey V-Neck Pendek';
    const newPcs = upd ? parseInt(upd.jmlKirim, 10) || 1 : r.jmlKirim;
    const newTarif = tarifMap[newModel.toLowerCase().trim()] ?? r.tarifPcs;
    const prevMeta = parseSuratJalanCatatanMeta(r.catatan);
    const nextIsSore =
      typeof payload?.isTambahanSore === 'boolean'
        ? payload.isTambahanSore
        : reqSesi
          ? reqSesi === 'SORE'
          : prevMeta.isTambahanSore;
    const nextSesi = hasSesiInPayload ? reqSesi : nextIsSore ? 'SORE' : prevMeta.sesiKirim;
    const nextCatatan = buildSuratJalanCatatanStr(
      payload?.catatan !== undefined ? payload.catatan : prevMeta.cleanCatatan,
      nextIsSore,
      nextSesi,
    );
    await prisma.konveksiKirim.update({
      where: { id: r.id },
      data: {
        ...(finalKonveksiName ? { namaKonveksi: finalKonveksiName } : {}),
        ...(payload.tanggal ? { tanggal: payload.tanggal } : {}),
        ...(shouldUpdateCatatan ? { catatan: nextCatatan } : {}),
        ...(upd ? { model: newModel, jmlQc: newPcs, jmlKirim: newPcs, tarifPcs: newTarif, totalEstimasi: newPcs * newTarif } : {}),
      },
    });
  }

  const rawAddedLines = Array.isArray(payload?.addedLines) ? payload.addedLines : [];
  let addedPcsCount = 0;
  let addedLinesCount = 0;
  if (rawAddedLines.length > 0) {
    const [sjLenganMap, sjSpecMap] = await Promise.all([
      getSettingJson<Record<string, string>>('SJ_LINE_LENGAN_JSON', {}),
      getSettingJson<Record<string, any>>('SJ_LINE_SPEC_JSON', {}),
    ]);
    const batchTanggal = payload?.tanggal ? String(payload.tanggal).trim() : rows[0].tanggal;
    const tglCompact = batchTanggal.replace(/[^0-9]/g, '').slice(0, 8) || formatWibCompactDate();
    const { toCreate, totalPcsAll } = buildSuratJalanKirimLines_({
      lines: rawAddedLines,
      noSuratJalan: noSJ,
      namaKonveksi: finalKonveksiName || rows[0].namaKonveksi,
      tanggal: batchTanggal,
      jam: rows[0].jam || formatWibTimeOnly().slice(0, 5),
      petugas: user.namaLengkap,
      catatan: shouldUpdateCatatan ? batchCatatan : (rows[0].catatan || batchCatatan),
      tglCompact,
      tarifMap,
      sjLenganMap,
      sjSpecMap,
    });
    if (toCreate.length > 0) {
      await prisma.konveksiKirim.createMany({ data: toCreate });
      await Promise.all([
        setSettingJson('SJ_LINE_LENGAN_JSON', sjLenganMap),
        setSettingJson('SJ_LINE_SPEC_JSON', sjSpecMap),
      ]);
      addedPcsCount = totalPcsAll;
      addedLinesCount = toCreate.length;
    }
  }

  await bumpSyncDomains(['stage', 'order', 'finance']);
  await logGasActivity(
    user.userId,
    user.username,
    'Edit Surat Jalan Konveksi',
    'Konveksi',
    noSJ,
    '-',
    finalKonveksiName || '-',
    addedLinesCount > 0 ? `Perubahan data & +${addedLinesCount} order (${addedPcsCount} PCS)` : 'Perubahan data Surat Jalan',
  );
  return {
    success: true,
    message: addedLinesCount > 0
      ? `Surat Jalan ${noSJ} berhasil diperbarui (+${addedLinesCount} order / +${addedPcsCount} PCS ditambahkan)!`
      : `Surat Jalan ${noSJ} berhasil diperbarui!`,
  };
}

export async function handleDeleteSuratJalanBatch(noSuratJalan: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role) && user.role !== 'QC') {
    throw new Error('Akses ditolak: Anda tidak berwenang menghapus Surat Jalan Konveksi.');
  }
  const rows = await prisma.konveksiKirim.findMany({ where: { noSuratJalan } });
  if (rows.length === 0) throw new Error(`Surat Jalan ${noSuratJalan} tidak ditemukan.`);
  if (rows.some((r) => (r.catatan || '').includes('[LUNAS:'))) {
    throw new Error('Surat Jalan ini sudah LUNAS di Invoice & Buku Kas, tidak dapat dihapus.');
  }
  const ids = rows.map((r) => r.id);
  const returns = await prisma.konveksiKembali.findMany({ where: { kirimId: { in: ids } } });
  if (user.role === 'QC' && returns.some((r) => r.jmlKembali > 0)) {
    throw new Error('Akses ditolak: Barang sudah diterima Packing. Hanya Admin/Owner yang dapat menghapus.');
  }
  await prisma.$transaction([
    prisma.konveksiKembali.deleteMany({ where: { kirimId: { in: ids } } }),
    prisma.konveksiKirim.deleteMany({ where: { id: { in: ids } } }),
  ]);
  const [sjLenganMap, sjSpecMap] = await Promise.all([
    getSettingJson<Record<string, string>>('SJ_LINE_LENGAN_JSON', {}),
    getSettingJson<Record<string, any>>('SJ_LINE_SPEC_JSON', {}),
  ]);
  let touchedMeta = false;
  for (const id of ids) {
    if (id in sjLenganMap) { delete sjLenganMap[id]; touchedMeta = true; }
    if (id in sjSpecMap) { delete sjSpecMap[id]; touchedMeta = true; }
  }
  if (touchedMeta) {
    await Promise.all([
      setSettingJson('SJ_LINE_LENGAN_JSON', sjLenganMap),
      setSettingJson('SJ_LINE_SPEC_JSON', sjSpecMap),
    ]);
  }
  await logGasActivity(user.userId, user.username, 'Hapus Surat Jalan Konveksi', 'Konveksi', noSuratJalan, noSuratJalan, 'Dihapus', 'Order dikembalikan ke antrean siap kirim');
  return { success: true, message: `Surat Jalan ${noSuratJalan} berhasil dihapus & pesanan kembali ke antrean siap kirim.` };
}

const CATALOG_SIZE_ORDER = [
  'XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL', '3XL', 'XXXL', '4XL', 'XXXXL', '5XL',
  'ANAK 2-4', 'ANAK 5-7', 'ANAK 8-12', 'ALL SIZE', 'ALLSIZE',
];

function formatCatalogSizeLabel(rawSize?: string | null): string {
  const base = formatSuratJalanSize(rawSize);
  if (!base || base === '-') return '-';
  return (
    base
      .replace(/\(\s*([0-9]+\s*-\s*[0-9]+)\s*(?:thn|tahun)?\s*\)/gi, ' $1')
      .replace(/\b(?:Thn|Tahun)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || '-'
  );
}

function getCatalogSizeRank(label: string): number {
  const upper = label.toUpperCase().replace(/\s+/g, ' ').trim();
  const idx = CATALOG_SIZE_ORDER.indexOf(upper);
  return idx >= 0 ? idx : CATALOG_SIZE_ORDER.length + 1;
}

function addCatalogSizeCounts(target: Record<string, number>, rawSize: string | null | undefined, qty: number) {
  if (qty <= 0) return;
  const label = formatCatalogSizeLabel(rawSize);
  if (/^[A-Za-z0-9\s-]+\(\d+\)(?:\s*,\s*[A-Za-z0-9\s-]+\(\d+\))+$/.test(label)) {
    const parsed: Array<[string, number]> = [];
    let totalParsed = 0;
    for (const seg of label.split(',')) {
      const m = seg.trim().match(/^(.+?)\((\d+)\)$/);
      if (m) {
        const sz = formatCatalogSizeLabel(m[1]);
        const n = Number(m[2]) || 0;
        if (n > 0) {
          parsed.push([sz, n]);
          totalParsed += n;
        }
      }
    }
    if (totalParsed === qty && parsed.length > 0) {
      for (const [sz, n] of parsed) target[sz] = (target[sz] || 0) + n;
      return;
    }
  }
  target[label] = (target[label] || 0) + qty;
}

function formatCatalogSizesSummary(sizeMap: Record<string, number>): string {
  const entries = Object.entries(sizeMap).filter(([, qty]) => qty > 0);
  entries.sort((a, b) => {
    const rA = getCatalogSizeRank(a[0]);
    const rB = getCatalogSizeRank(b[0]);
    if (rA !== rB) return rA - rB;
    return a[0].localeCompare(b[0]);
  });
  return entries.map(([sz, qty]) => `${sz}(${qty}pcs)`).join(' ');
}

type ResolvedCatalogImage = {
  dataUri: string;
  hash: string;
  format: 'JPEG' | 'PNG' | 'WEBP';
};

function detectImageFormatFromBuffer(buf: Buffer, mimeHint?: string | null): { format: 'JPEG' | 'PNG' | 'WEBP'; mime: string } {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { format: 'PNG', mime: 'image/png' };
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { format: 'WEBP', mime: 'image/webp' };
  }
  const low = String(mimeHint || '').toLowerCase();
  if (low.includes('png')) return { format: 'PNG', mime: 'image/png' };
  if (low.includes('webp')) return { format: 'WEBP', mime: 'image/webp' };
  return { format: 'JPEG', mime: 'image/jpeg' };
}

async function resolveCatalogImage(
  rawSource: string | null | undefined,
  cache: Map<string, ResolvedCatalogImage | null>
): Promise<ResolvedCatalogImage | null> {
  let src = String(rawSource || '').trim();
  if (!src || src === '-') return null;
  if (cache.has(src)) return cache.get(src) || null;

  const originalKey = src;
  // Support internal /api/media proxy references if stored directly on a row
  if (src.includes('/api/media?')) {
    const ref = parseMediaRefFromUrl(src);
    if (ref?.type === 'item' && ref.id) {
      const slot = ref.slot === 'fotoBelakang' || ref.slot === 'fotoKerah' || ref.slot === 'fotoBawah' ? ref.slot : 'fotoDepan';
      const itemRow = await prisma.orderItem.findUnique({
        where: { id: ref.id },
        select: { fotoDepan: true, fotoBelakang: true, fotoKerah: true, fotoBawah: true },
      });
      const slotMap: Record<string, string | null | undefined> = itemRow || {};
      src = String(slotMap[slot] || '').trim();
    }
  }

  let resolved: ResolvedCatalogImage | null = null;
  if (src.startsWith('data:image/')) {
    const commaIdx = src.indexOf(',');
    if (commaIdx !== -1) {
      const meta = src.slice(5, commaIdx);
      const b64Part = src.slice(commaIdx + 1);
      if (b64Part) {
        try {
          const buf = Buffer.from(b64Part, 'base64');
          if (buf.length > 0) {
            const hash = crypto.createHash('sha256').update(buf).digest('hex');
            const det = detectImageFormatFromBuffer(buf, meta);
            resolved = { dataUri: `data:${det.mime};base64,${b64Part}`, hash, format: det.format };
          }
        } catch { }
      }
    }
  } else if (src.startsWith('http://') || src.startsWith('https://')) {
    try {
      const res = await fetch(src, { signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0) {
          const hash = crypto.createHash('sha256').update(buf).digest('hex');
          const det = detectImageFormatFromBuffer(buf, res.headers.get('content-type'));
          resolved = {
            dataUri: `data:${det.mime};base64,${buf.toString('base64')}`,
            hash,
            format: det.format,
          };
        }
      }
    } catch { }
  }

  cache.set(originalKey, resolved);
  return resolved;
}

function drawPdfPolygon(
  doc: JsPDFDoc,
  pts: Array<[number, number]>,
  fillRgb: [number, number, number],
  strokeRgb?: [number, number, number],
  lineWidth = 0.3
) {
  if (pts.length < 3) return;
  doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
  doc.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    doc.lineTo(pts[i][0], pts[i][1]);
  }
  doc.close();
  if (strokeRgb) {
    doc.setDrawColor(strokeRgb[0], strokeRgb[1], strokeRgb[2]);
    doc.setLineWidth(lineWidth);
    doc.fillStroke();
  } else {
    doc.fill();
  }
}

function drawCatalogPageChrome(doc: JsPDFDoc, sjNo: string, subBadgeText: string, pageNum: number, totalPages: number) {
  // Subtle cool-tint page background
  doc.setFillColor(247, 250, 254);
  doc.rect(0, 0, 210, 297, 'F');

  // Top-left blue corner waves (kept clear of header tagline & stripes)
  doc.setFillColor(125, 198, 252);
  doc.moveTo(0, 0).lineTo(52, 0).curveTo(29, 10, 14, 19, 0, 32).close().fill();
  doc.setFillColor(42, 134, 226);
  doc.moveTo(0, 0).lineTo(42, 0).curveTo(23, 8, 10, 15, 0, 26).close().fill();
  doc.setFillColor(11, 43, 94);
  doc.moveTo(0, 0).lineTo(31, 0).curveTo(16, 6, 7, 11, 0, 19).close().fill();

  // Bottom-right blue corner waves
  doc.setFillColor(42, 134, 226);
  doc.moveTo(210, 297).lineTo(142, 297).curveTo(170, 292, 192, 284, 210, 269).close().fill();
  doc.setFillColor(11, 43, 94);
  doc.moveTo(210, 297).lineTo(162, 297).curveTo(182, 293, 198, 287, 210, 278).close().fill();

  // Top tagline flanked by rules
  doc.setDrawColor(45, 76, 124);
  doc.setLineWidth(0.35);
  doc.line(50, 9.2, 74, 9.2);
  doc.line(136, 9.2, 160, 9.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(13, 37, 76);
  doc.text('K A T A L O G   J E R S E Y', 105, 10.4, { align: 'center' });

  // Main slanted navy banner
  const bTopY = 13.6;
  const bBotY = 24.4;
  const skew = 3.2;
  drawPdfPolygon(
    doc,
    [
      [33.5 + skew, bTopY],
      [176.5 + skew, bTopY],
      [176.5, bBotY],
      [33.5, bBotY],
    ],
    [11, 43, 94]
  );

  // Twin slanted sky-blue stripes on left & right
  const stripeW = 2.1;
  const leftBars = [28.4, 24.7];
  for (const bx of leftBars) {
    drawPdfPolygon(
      doc,
      [
        [bx + skew, bTopY],
        [bx + skew + stripeW, bTopY],
        [bx + stripeW, bBotY],
        [bx, bBotY],
      ],
      [78, 165, 244]
    );
  }
  const rightBars = [179.5, 183.2];
  for (const bx of rightBars) {
    drawPdfPolygon(
      doc,
      [
        [bx + skew, bTopY],
        [bx + skew + stripeW, bTopY],
        [bx + stripeW, bBotY],
        [bx, bBotY],
      ],
      [78, 165, 244]
    );
  }

  // Banner SJ number text
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(16.5);
  doc.setTextColor(255, 255, 255);
  doc.text(sjNo.toUpperCase(), 105 + skew * 0.45, 21.1, { align: 'center' });

  // White overlapping sub-badge (KLOTER / TAMBAHAN SORE / KONVEKSI)
  const badgeLabel = subBadgeText.toUpperCase();
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(9.5);
  const badgeW = Math.min(110, Math.max(54, doc.getTextWidth(badgeLabel) + 18));
  const badgeX = 105 - badgeW / 2;
  const subTopY = 23.3;
  const subBotY = 30.1;
  const subSkew = 1.8;
  drawPdfPolygon(
    doc,
    [
      [badgeX + subSkew, subTopY],
      [badgeX + badgeW + subSkew, subTopY],
      [badgeX + badgeW - subSkew, subBotY],
      [badgeX - subSkew, subBotY],
    ],
    [255, 255, 255],
    [22, 74, 146],
    0.45
  );
  doc.setTextColor(11, 43, 94);
  doc.text(badgeLabel, 105, 28.0, { align: 'center' });

  // Subtle bottom-left page indicator
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Halaman ${pageNum} / ${totalPages}`, 12, 291);
}

type CatalogCardData = {
  image: ResolvedCatalogImage;
  model: string;
  sizeMap: Record<string, number>;
  totalPcs: number;
};

function drawLabeledCatalogRow(
  doc: JsPDFDoc,
  opts: {
    barX: number;
    barW: number;
    textX: number;
    endX: number;
    curY: number;
    textMaxW: number;
    lineStep: number;
    prefix: string;
    value: string;
    maxExtraLines: number;
    valueRgb: [number, number, number];
  }
): { extraLines: number; nextY: number } {
  doc.setFontSize(6.6);
  doc.setFont('helvetica', 'bold');
  const prefixW = doc.getTextWidth(opts.prefix);
  const firstAvail = Math.max(12, opts.textMaxW - prefixW);
  const tokens = String(opts.value || '-').trim().split(/\s+/).filter(Boolean);
  let line1 = '';
  let restIdx = tokens.length;
  for (let i = 0; i < tokens.length; i++) {
    const candidate = line1 ? `${line1} ${tokens[i]}` : tokens[i];
    if (doc.getTextWidth(candidate) <= firstAvail || i === 0) {
      line1 = candidate;
    } else {
      restIdx = i;
      break;
    }
  }
  const overflow = restIdx < tokens.length ? tokens.slice(restIdx).join(' ') : '';
  const extraLines: string[] = overflow
    ? (doc.splitTextToSize(overflow, opts.textMaxW) as string[]).slice(0, opts.maxExtraLines)
    : [];
  const lineCount = 1 + extraLines.length;
  const blockH = lineCount * opts.lineStep + 1.0;

  doc.setFillColor(29, 118, 224);
  doc.rect(opts.barX, opts.curY - 2.4, opts.barW, blockH - 0.6, 'F');

  doc.setTextColor(11, 34, 72);
  doc.text(opts.prefix, opts.textX, opts.curY);
  doc.setTextColor(opts.valueRgb[0], opts.valueRgb[1], opts.valueRgb[2]);
  doc.text(line1, opts.textX + prefixW, opts.curY);
  for (let li = 0; li < extraLines.length; li++) {
    doc.text(extraLines[li], opts.textX, opts.curY + (li + 1) * opts.lineStep);
  }
  const underlineY = opts.curY + (lineCount - 1) * opts.lineStep + 1.25;
  doc.setDrawColor(180, 194, 214);
  doc.setLineWidth(0.22);
  doc.line(opts.textX, underlineY, opts.endX, underlineY);
  return { extraLines: extraLines.length, nextY: underlineY + 3.4 };
}

function drawCatalogCard(doc: JsPDFDoc, cx: number, cy: number, cardW: number, cardH: number, card: CatalogCardData) {
  // Soft card shadow + crisp white container
  doc.setFillColor(220, 229, 241);
  doc.roundedRect(cx + 0.7, cy + 0.85, cardW, cardH, 3.0, 3.0, 'F');
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(198, 211, 229);
  doc.setLineWidth(0.32);
  doc.roundedRect(cx, cy, cardW, cardH, 3.0, 3.0, 'FD');

  // Image frame
  const imgPad = 2.2;
  const imgBoxX = cx + imgPad;
  const imgBoxY = cy + imgPad;
  const imgBoxW = cardW - imgPad * 2;
  const imgBoxH = 54.2;
  doc.setFillColor(249, 251, 253);
  doc.roundedRect(imgBoxX, imgBoxY, imgBoxW, imgBoxH, 2.0, 2.0, 'F');

  try {
    const innerPad = 1.0;
    const maxW = imgBoxW - innerPad * 2;
    const maxH = imgBoxH - innerPad * 2;
    const props = doc.getImageProperties(card.image.dataUri);
    const ratio = (props?.width || 1) / (props?.height || 1);
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    const drawX = imgBoxX + innerPad + (maxW - drawW) / 2;
    const drawY = imgBoxY + innerPad + (maxH - drawH) / 2;
    doc.addImage(card.image.dataUri, card.image.format, drawX, drawY, drawW, drawH);
  } catch { }

  // Metadata rows: MODEL JERSEY & SIZE
  const barX = cx + 2.8;
  const barW = 1.05;
  const textX = cx + 4.9;
  const textMaxW = cardW - 7.3;
  const lineStep = 3.05;
  const endX = cx + cardW - 2.6;
  const row1Y = cy + imgPad + imgBoxH + 3.8;

  const modelRes = drawLabeledCatalogRow(doc, {
    barX,
    barW,
    textX,
    endX,
    curY: row1Y,
    textMaxW,
    lineStep,
    prefix: 'MODEL JERSEY : ',
    value: card.model || '-',
    maxExtraLines: 1,
    valueRgb: [30, 41, 59],
  });

  drawLabeledCatalogRow(doc, {
    barX,
    barW,
    textX,
    endX,
    curY: modelRes.nextY,
    textMaxW,
    lineStep,
    prefix: 'SIZE : ',
    value: formatCatalogSizesSummary(card.sizeMap) || '-',
    maxExtraLines: modelRes.extraLines > 0 ? 1 : 2,
    valueRgb: [11, 43, 94],
  });
}

type SjLineSpecEntry = { specKey?: string; ukuran?: string };

export async function handleGenerateSuratJalanImagesPDF(noSuratJalan: string, token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const sjNo = String(noSuratJalan || '').trim();
  const kirimRows = await prisma.konveksiKirim.findMany({
    where: { noSuratJalan: sjNo },
    orderBy: { id: 'asc' },
  });
  const orderIds = Array.from(new Set(kirimRows.map((k) => k.orderId)));
  if (orderIds.length === 0) throw new Error(`Surat Jalan ${sjNo} tidak memiliki daftar order.`);

  const [sjSpecMap, orders] = await Promise.all([
    getSettingJson<Record<string, SjLineSpecEntry>>('SJ_LINE_SPEC_JSON', {}),
    prisma.order.findMany({
      where: { id: { in: orderIds } },
      include: { items: { orderBy: { id: 'asc' } } },
    }),
  ]);

  type SjOrderItemRow = (typeof orders)[number]['items'][number];
  type EnrichedSjItem = {
    item: SjOrderItemRow;
    specKey: string;
    modelLower: string;
    ukuranClean: string;
    remainingQty: number;
  };
  const orderItemsByOrderId: Record<string, EnrichedSjItem[]> = {};
  for (const ord of orders) {
    orderItemsByOrderId[ord.id] = ord.items.map((it) => {
      const namaModel = it.namaModel || 'Jersey Custom';
      const material = it.materialKain || 'Dryfit Milano 160gsm';
      const lengan = it.modelLengan || 'Pendek';
      const warna = it.warna || '';
      const ukuran = formatSuratJalanSize(it.ukuran);
      const combinedNotes = [ord.catatan || '', it.catatanItem || ''].join(' ');
      const rawWarna = warna && warna !== 'Custom' && warna !== '-' ? String(warna).trim() : '';
      const warnaAuto = extractSuratJalanColors(rawWarna + ' ' + combinedNotes) || (rawWarna ? rawWarna.toUpperCase() : '-');
      const specKey = [
        namaModel.trim().toLowerCase(),
        material.trim().toLowerCase(),
        lengan.trim().toLowerCase(),
        ukuran.trim().toLowerCase(),
        warnaAuto.trim().toLowerCase(),
      ].join('|');
      return {
        item: it,
        specKey,
        modelLower: namaModel.trim().toLowerCase(),
        ukuranClean: formatCatalogSizeLabel(it.ukuran),
        remainingQty: Math.max(1, Number(it.totalPcs) || 1),
      };
    });
  }

  const imageCache = new Map<string, ResolvedCatalogImage | null>();
  const cardMap: Record<string, CatalogCardData> = {};
  const cardOrder: string[] = [];

  for (const kr of kirimRows) {
    const sentQty = Number(kr.jmlKirim) || 0;
    if (sentQty <= 0) continue;

    const savedSpec = sjSpecMap[kr.id] && typeof sjSpecMap[kr.id] === 'object' ? sjSpecMap[kr.id] : null;
    const lineModelDisplay = String(kr.model || '').trim() || 'Jersey Custom';
    const lineModelLower = lineModelDisplay.toLowerCase();
    const targetSpecKey = savedSpec?.specKey ? String(savedSpec.specKey).trim().toLowerCase() : '';
    const targetSizeRaw = savedSpec?.ukuran && savedSpec.ukuran !== '-' ? String(savedSpec.ukuran) : '';
    const targetSizeClean = targetSizeRaw ? formatCatalogSizeLabel(targetSizeRaw) : '';

    const ordItems = orderItemsByOrderId[kr.orderId] || [];
    const itemsWithPhoto = ordItems.filter((e) => e.item.fotoDepan && String(e.item.fotoDepan).trim() !== '' && String(e.item.fotoDepan).trim() !== '-');

    // Match shipped line to OrderItem(s) (exact specKey -> model+size -> model -> first photo item)
    let matched = targetSpecKey
      ? itemsWithPhoto.filter((e) => e.specKey === targetSpecKey)
      : [];
    if (matched.length === 0 && targetSizeClean && targetSizeClean !== '-') {
      matched = itemsWithPhoto.filter((e) => e.modelLower === lineModelLower && e.ukuranClean === targetSizeClean);
    }
    if (matched.length === 0) {
      matched = itemsWithPhoto.filter((e) => e.modelLower === lineModelLower);
    }
    if (matched.length === 0) {
      matched = itemsWithPhoto.slice(0, 1);
    }
    if (matched.length === 0) continue;

    // Distribute sentQty across matched items (if 1 item matches, gets full sentQty)
    const allocations: Array<{ entry: EnrichedSjItem; qty: number }> = [];
    if (matched.length === 1) {
      allocations.push({ entry: matched[0], qty: sentQty });
      matched[0].remainingQty = Math.max(0, matched[0].remainingQty - sentQty);
    } else {
      let rem = sentQty;
      for (const e of matched) {
        if (rem <= 0) break;
        if (e.remainingQty <= 0) continue;
        const take = Math.min(e.remainingQty, rem);
        allocations.push({ entry: e, qty: take });
        e.remainingQty -= take;
        rem -= take;
      }
      if (rem > 0) {
        allocations.push({ entry: matched[0], qty: rem });
      }
    }

    for (const alloc of allocations) {
      const resolved = await resolveCatalogImage(alloc.entry.item.fotoDepan, imageCache);
      if (!resolved) continue;

      // Group strictly by (image content hash + model name): identical image + different model stays separate
      const modelDisplay = lineModelDisplay || String(alloc.entry.item.namaModel || 'Jersey Custom').trim();
      const modelKey = modelDisplay.toLowerCase().replace(/\s+/g, ' ').trim();
      const groupKey = `${resolved.hash}::${modelKey}`;

      if (!cardMap[groupKey]) {
        cardMap[groupKey] = {
          image: resolved,
          model: modelDisplay,
          sizeMap: {},
          totalPcs: 0,
        };
        cardOrder.push(groupKey);
      }
      const sizeSource = targetSizeRaw || alloc.entry.item.ukuran || '-';
      addCatalogSizeCounts(cardMap[groupKey].sizeMap, sizeSource, alloc.qty);
      cardMap[groupKey].totalPcs += alloc.qty;
    }
  }

  const cards = cardOrder.map((k) => cardMap[k]);
  if (cards.length === 0) throw new Error(`Belum ada foto desain tampak depan pada Surat Jalan ${sjNo}.`);

  const firstMeta = parseSuratJalanCatatanMeta(kirimRows[0]?.catatan);
  const pdfSesiLabel = firstMeta.sesiKirim === 'SORE' ? 'TAMBAHAN SORE' : firstMeta.sesiKirim;
  const subBadgeText = pdfSesiLabel || String(kirimRows[0]?.namaKonveksi || 'KONVEKSI').trim() || 'KONVEKSI';

  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const perPage = 9;
  const totalPages = Math.max(1, Math.ceil(cards.length / perPage));
  const marginX = 11;
  const gapX = 5;
  const gapY = 4.8;
  const cardW = (210 - marginX * 2 - gapX * 2) / 3;
  const cardH = 79.5;
  const gridStartY = 34.5;

  for (let p = 0; p < totalPages; p++) {
    if (p > 0) doc.addPage();
    drawCatalogPageChrome(doc, sjNo, subBadgeText, p + 1, totalPages);

    const pageCards = cards.slice(p * perPage, (p + 1) * perPage);
    pageCards.forEach((card, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const cx = marginX + col * (cardW + gapX);
      const cy = gridStartY + row * (cardH + gapY);
      drawCatalogCard(doc, cx, cy, cardW, cardH, card);
    });
  }

  const b64 = doc.output('datauristring').split(',')[1] || '';
  return {
    success: true,
    filename: `GAMBAR_${sjNo.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`,
    base64: b64,
    totalImages: cards.length,
  };
}

export async function handleGetMakloonSuratJalan(token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const [sjRows, makloonOrds] = await Promise.all([
    prisma.makloonSuratJalan.findMany({ where: { isDeleted: false }, orderBy: { id: 'desc' } }),
    prisma.order.findMany({
      where: { isDeleted: false, tipeOrder: 'Makloon' },
      select: {
        id: true,
        nomorOrder: true,
        tanggalOrder: true,
        namaPelanggan: true,
        akunToko: true,
        jenisPesanan: true,
        sumberPesanan: true,
        totalPcs: true,
        items: { select: { namaModel: true, materialKain: true, ukuran: true, totalPcs: true } },
      },
      orderBy: { tanggalOrder: 'desc' },
    }),
  ]);
  return {
    suratJalanList: sjRows.map((r) => ({
      sjId: r.id,
      noSuratJalan: r.noSuratJalan,
      tanggal: r.tanggal,
      klien: r.klien,
      namaPo: r.namaPo || '-',
      layanan: r.layanan,
      totalPcs: r.totalQty,
      keterangan: r.keterangan || '-',
      items: (() => {
        try {
          return JSON.parse(r.itemsJson || '[]');
        } catch {
          return [];
        }
      })(),
      createdBy: r.createdBy || '-',
      createdAt: r.tanggal,
    })),
    makloonOrders: makloonOrds.map((ord) => ({
      orderId: ord.id,
      nomorOrder: ord.nomorOrder,
      tanggalOrder: ord.tanggalOrder,
      klien: ord.namaPelanggan,
      namaPo: ord.akunToko && ord.akunToko !== '-' ? ord.akunToko : '-',
      layanan: ord.jenisPesanan || ord.sumberPesanan || 'Print + Press',
      totalPcs: ord.totalPcs,
      items: ord.items.map((it) => ({
        jenisItem: it.namaModel || 'Setelan',
        bahan: it.materialKain || '-',
        ukuran: formatSuratJalanSize(it.ukuran),
        qty: it.totalPcs || 1,
      })),
    })),
  };
}

export async function handleCreateMakloonSuratJalan(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const r = (user.role || '').toUpperCase();
  if (!isProductionSupervisorOrAdminRole(r) && !['QC', 'SUBLIM', 'CUTTING'].includes(r)) {
    throw new Error('Akses ditolak: Anda tidak berwenang membuat Surat Jalan Makloon.');
  }
  const items = Array.isArray(payload?.items) ? payload.items : [];
  if (items.length === 0) throw new Error('Tambahkan minimal 1 item ke Surat Jalan Makloon.');
  const tgl = String(payload?.tanggal || formatWibDateOnly());
  const tglCompact = tgl.replace(/[^0-9]/g, '').slice(0, 8) || formatWibCompactDate();
  const prefix = `SJ-MKL-${tglCompact}-`;
  const existingCount = await prisma.makloonSuratJalan.count({ where: { noSuratJalan: { startsWith: prefix } } });
  const noSJ = prefix + String(existingCount + 1).padStart(3, '0');
  const sjId = `SJMKL-${tglCompact}-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalPcs = items.reduce((s: number, it: any) => s + (parseInt(it.qty, 10) || 0), 0);

  await prisma.makloonSuratJalan.create({
    data: {
      id: sjId,
      noSuratJalan: noSJ,
      tanggal: tgl,
      klien: String(payload.klien || '-').trim(),
      namaPo: String(payload.namaPo || '-').trim() || '-',
      layanan: String(payload.layanan || 'Print + Press').trim(),
      totalQty: totalPcs,
      keterangan: String(payload.keterangan || '-').trim() || '-',
      itemsJson: JSON.stringify(items),
      createdBy: user.namaLengkap || user.username,
      isDeleted: false,
    },
  });
  await logGasActivity(user.userId, user.username, 'Terbit Surat Jalan Makloon', 'Makloon', noSJ, '-', `${payload.klien} (${totalPcs} PCS)`, 'Surat Jalan Makloon diterbitkan');
  return { success: true, sjId, noSuratJalan: noSJ, message: `Surat Jalan Makloon ${noSJ} berhasil diterbitkan!` };
}

export async function handleDeleteMakloonSuratJalan(sjId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner dan Admin yang boleh menghapus Surat Jalan Makloon.');
  await prisma.makloonSuratJalan.update({ where: { id: sjId }, data: { isDeleted: true } });
  await logGasActivity(user.userId, user.username, 'Hapus Surat Jalan Makloon', 'Makloon', sjId, 'Aktif', 'Dihapus', 'Hapus Surat Jalan Makloon');
  return { success: true, message: 'Surat Jalan Makloon berhasil dihapus.' };
}

export async function handleGetRejectDashboard(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);
  const periode = filters?.periode ? String(filters.periode) : 'all';
  const tzDateStr = formatWibDateOnly();
  const [y, m, d] = tzDateStr.split('-').map(Number);
  const baseDate = new Date(y, m - 1, d);
  const dw = baseDate.getDay();
  const diffToMon = dw === 0 ? -6 : 1 - dw;
  const thisMon = new Date(baseDate.getTime() + diffToMon * 86400000);
  const thisSun = new Date(thisMon.getTime() + 6 * 86400000);
  const lastMon = new Date(thisMon.getTime() - 7 * 86400000);
  const lastSun = new Date(thisMon.getTime() - 86400000);

  const fmtYMD = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const thisMonStr = fmtYMD(thisMon);
  const thisSunStr = fmtYMD(thisSun);
  const lastMonStr = fmtYMD(lastMon);
  const lastSunStr = fmtYMD(lastSun);

  let minDateStr = '';
  let maxDateStr = '';
  if (periode === 'thisWeek') {
    minDateStr = thisMonStr;
    maxDateStr = thisSunStr;
  } else if (periode === 'lastWeek') {
    minDateStr = lastMonStr;
    maxDateStr = lastSunStr;
  } else if (periode === '30d') {
    minDateStr = fmtYMD(new Date(baseDate.getTime() - 29 * 86400000));
  } else if (periode === '90d') {
    minDateStr = fmtYMD(new Date(baseDate.getTime() - 89 * 86400000));
  }

  const formatShortRange = (monStr: string) => {
    const [yy, mm, dd] = monStr.split('-').map(Number);
    const monD = new Date(yy, mm - 1, dd);
    const sunD = new Date(monD.getTime() + 6 * 86400000);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${String(monD.getDate()).padStart(2, '0')} ${months[monD.getMonth()]} – ${String(sunD.getDate()).padStart(2, '0')} ${months[sunD.getMonth()]} ${sunD.getFullYear()}`;
  };

  const getMondayStr = (ymd: string) => {
    const p = String(ymd || '').split('-').map(Number);
    if (p.length !== 3) return '';
    const dt = new Date(p[0], p[1] - 1, p[2]);
    const dayW = dt.getDay();
    return fmtYMD(new Date(dt.getTime() + (dayW === 0 ? -6 : 1 - dayW) * 86400000));
  };

  const [rows, users, invItems] = await Promise.all([
    prisma.rejectReport.findMany({ where: { isDeleted: false }, orderBy: { tanggal: 'desc' } }),
    prisma.user.findMany({ where: { status: 'Aktif' } }),
    prisma.inventoryItem.findMany(),
  ]);

  let thisWeekLembar = 0,
    thisWeekKerugian = 0,
    lastWeekLembar = 0,
    lastWeekKerugian = 0,
    periodLembar = 0,
    periodKerugian = 0;

  const dailyCompare = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((lbl) => ({
    dayLabel: lbl,
    thisWeekLembar: 0,
    lastWeekLembar: 0,
    thisWeekRp: 0,
    lastWeekRp: 0,
  }));

  const bagianMap: Record<string, any> = {};
  const weekMap: Record<string, any> = {};
  const operatorMap: Record<string, any> = {};
  const list: any[] = [];

  for (const r of rows) {
    const tgl = (r.tanggal || '').slice(0, 10);
    const lembar = r.jumlahLembar || 0;
    const kerugian = r.totalKerugian || Math.round(lembar * (r.hargaPerLembar || 0));

    if (tgl >= thisMonStr && tgl <= thisSunStr) {
      thisWeekLembar += lembar;
      thisWeekKerugian += kerugian;
      const [ty, tm, td] = tgl.split('-').map(Number);
      const dIdx = new Date(ty, tm - 1, td).getDay();
      const mapIdx = dIdx === 0 ? 6 : dIdx - 1;
      dailyCompare[mapIdx].thisWeekLembar += lembar;
      dailyCompare[mapIdx].thisWeekRp += kerugian;
    } else if (tgl >= lastMonStr && tgl <= lastSunStr) {
      lastWeekLembar += lembar;
      lastWeekKerugian += kerugian;
      const [ly, lm, ld] = tgl.split('-').map(Number);
      const lIdx = new Date(ly, lm - 1, ld).getDay();
      const mapIdx = lIdx === 0 ? 6 : lIdx - 1;
      dailyCompare[mapIdx].lastWeekLembar += lembar;
      dailyCompare[mapIdx].lastWeekRp += kerugian;
    }

    const wkKey = getMondayStr(tgl);
    if (wkKey) {
      if (!weekMap[wkKey]) {
        weekMap[wkKey] = {
          weekKey: wkKey,
          rangeLabel: formatShortRange(wkKey),
          isCurrentWeek: wkKey === thisMonStr,
          isLastWeek: wkKey === lastMonStr,
          kasusCount: 0,
          totalLembar: 0,
          totalKerugian: 0,
          bagianCounts: {} as Record<string, number>,
        };
      }
      weekMap[wkKey].kasusCount++;
      weekMap[wkKey].totalLembar += lembar;
      weekMap[wkKey].totalKerugian += kerugian;
      weekMap[wkKey].bagianCounts[r.bagian] = (weekMap[wkKey].bagianCounts[r.bagian] || 0) + lembar;
    }

    if (minDateStr && tgl && tgl < minDateStr) continue;
    if (maxDateStr && tgl && tgl > maxDateStr) continue;

    periodLembar += lembar;
    periodKerugian += kerugian;
    if (!bagianMap[r.bagian]) bagianMap[r.bagian] = { bagian: r.bagian, kasusCount: 0, totalLembar: 0, totalKerugian: 0 };
    bagianMap[r.bagian].kasusCount++;
    bagianMap[r.bagian].totalLembar += lembar;
    bagianMap[r.bagian].totalKerugian += kerugian;

    const opKey = r.namaOperator.toLowerCase();
    if (!operatorMap[opKey]) operatorMap[opKey] = { nama: r.namaOperator, bagian: r.bagian, kasusCount: 0, totalLembar: 0, totalKerugian: 0 };
    operatorMap[opKey].kasusCount++;
    operatorMap[opKey].totalLembar += lembar;
    operatorMap[opKey].totalKerugian += kerugian;

    list.push({
      rejectId: r.id,
      tanggal: tgl || '-',
      bagian: r.bagian,
      namaOperator: r.namaOperator,
      noOrder: r.noOrder || '-',
      bahan: r.bahan || '-',
      jumlahLembar: lembar,
      hargaPerLembar: canSeeFinance ? Math.round(r.hargaPerLembar || 0) : 0,
      totalKerugian: canSeeFinance ? Math.round(kerugian) : 0,
      penyebab: r.penyebab || '-',
      statusTindakan: r.statusTindakan || 'Evaluasi / Ditanggung Usaha',
      dicatatOleh: r.dicatatOleh || '-',
    });
  }

  const byBagian = Object.values(bagianMap)
    .map((b: any) => ({
      ...b,
      totalKerugian: canSeeFinance ? Math.round(b.totalKerugian) : 0,
      pct: periodLembar > 0 ? Math.round((b.totalLembar / periodLembar) * 1000) / 10 : 0,
    }))
    .sort((a: any, b: any) => b.totalLembar - a.totalLembar);

  const weeklyRecap = Object.keys(weekMap)
    .sort()
    .reverse()
    .map((wk) => {
      const w = weekMap[wk];
      let topB = '-';
      let topV = 0;
      for (const bk of Object.keys(w.bagianCounts)) {
        if (w.bagianCounts[bk] > topV) {
          topV = w.bagianCounts[bk];
          topB = bk;
        }
      }
      return {
        weekKey: w.weekKey,
        rangeLabel: w.rangeLabel,
        isCurrentWeek: w.isCurrentWeek,
        isLastWeek: w.isLastWeek,
        kasusCount: w.kasusCount,
        totalLembar: w.totalLembar,
        totalKerugian: canSeeFinance ? Math.round(w.totalKerugian) : 0,
        topBagian: topB,
      };
    });

  const operatorRecap = Object.values(operatorMap)
    .map((o: any) => ({ ...o, totalKerugian: canSeeFinance ? Math.round(o.totalKerugian) : 0 }))
    .sort((a: any, b: any) => b.totalLembar - a.totalLembar);

  return {
    hidePrices: !canSeeFinance,
    todayStr: tzDateStr,
    thisWeekRange: formatShortRange(thisMonStr),
    lastWeekRange: formatShortRange(lastMonStr),
    kpi: {
      thisWeekLembar,
      thisWeekKerugian: canSeeFinance ? Math.round(thisWeekKerugian) : 0,
      lastWeekLembar,
      lastWeekKerugian: canSeeFinance ? Math.round(lastWeekKerugian) : 0,
      diffLembarPct: lastWeekLembar > 0 ? Math.round(((thisWeekLembar - lastWeekLembar) / lastWeekLembar) * 100) : thisWeekLembar > 0 ? 100 : 0,
      diffKerugianPct: canSeeFinance ? (lastWeekKerugian > 0 ? Math.round(((thisWeekKerugian - lastWeekKerugian) / lastWeekKerugian) * 100) : thisWeekKerugian > 0 ? 100 : 0) : 0,
      periodLembar,
      periodKerugian: canSeeFinance ? Math.round(periodKerugian) : 0,
      topBagian: byBagian[0] || null,
    },
    dailyCompare: dailyCompare.map((dc) => canSeeFinance ? dc : { ...dc, thisWeekRp: 0, lastWeekRp: 0 }),
    byBagian,
    weeklyRecap,
    operatorRecap,
    list,
    employees: users.map((u) => u.namaLengkap || u.username),
    fabrics: invItems.filter((i) => i.kategori.toLowerCase() === 'kain').map((i) => i.nama),
  };
}

export async function handleSaveRejectReport(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canSeeFinance = isOwnerOrAdminRole(user.role);
  if (!isProductionSupervisorOrAdminRole(user.role)) throw new Error('Akses ditolak: Hanya Owner, Admin, dan Kepala Produksi yang dapat mencatat Laporan Reject.');
  const tgl = String(payload.tanggal || formatWibDateOnly()).slice(0, 10);
  const bagian = String(payload.bagian || '').trim();
  const nama = String(payload.namaOperator || '').trim();
  const bahan = String(payload.bahan || '').trim();
  const lembar = parseInt(payload.jumlahLembar, 10) || 0;
  const harga = canSeeFinance ? (parseFloat(payload.hargaPerLembar) || 0) : 0;
  const totalKerugian = Math.round(lembar * harga);
  if (!bagian || !nama || !bahan || lembar <= 0) {
    throw new Error('Bagian, Nama Operator, Bahan, dan Jumlah Lembar (> 0) wajib diisi.');
  }

  if (payload.rejectId) {
    const existing = await prisma.rejectReport.findUnique({ where: { id: payload.rejectId } });
    const nextHarga = canSeeFinance ? Math.round(harga) : (existing?.hargaPerLembar || 0);
    const nextKerugian = canSeeFinance ? totalKerugian : Math.round(lembar * nextHarga);
    await prisma.rejectReport.update({
      where: { id: payload.rejectId },
      data: {
        tanggal: tgl,
        bagian,
        namaOperator: nama,
        noOrder: payload.noOrder || '-',
        bahan,
        jumlahLembar: lembar,
        hargaPerLembar: nextHarga,
        totalKerugian: nextKerugian,
        penyebab: payload.penyebab || '-',
        statusTindakan: payload.statusTindakan || 'Evaluasi / Ditanggung Usaha',
        dicatatOleh: user.namaLengkap,
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Laporan Reject', 'Produksi', payload.rejectId, '-', `${lembar} Lbr` + (canSeeFinance ? ` (Rp ${nextKerugian})` : ''), `${bagian} - ${nama}`);
    return { success: true, message: 'Laporan Reject berhasil diperbarui!' };
  }

  const rejectId = `REJ-${formatWibCompactDate()}-${makeRand3()}`;
  await prisma.rejectReport.create({
    data: {
      id: rejectId,
      tanggal: tgl,
      bagian,
      namaOperator: nama,
      noOrder: payload.noOrder || '-',
      bahan,
      jumlahLembar: lembar,
      hargaPerLembar: Math.round(harga),
      totalKerugian,
      penyebab: payload.penyebab || '-',
      statusTindakan: payload.statusTindakan || 'Evaluasi / Ditanggung Usaha',
      dicatatOleh: user.namaLengkap,
      isDeleted: false,
    },
  });
  await logGasActivity(user.userId, user.username, 'Catat Laporan Reject', 'Produksi', rejectId, '-', `${lembar} Lbr` + (canSeeFinance ? ` (Rp ${totalKerugian})` : ''), `${bagian} - ${nama}`);
  return { success: true, message: canSeeFinance ? `Laporan Reject (${lembar} lembar • Rp ${totalKerugian.toLocaleString('id-ID')}) berhasil dicatat!` : `Laporan Reject (${lembar} lembar) berhasil dicatat!` };
}

export async function handleDeleteRejectReport(rejectId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role)) throw new Error('Akses ditolak.');
  await prisma.rejectReport.update({ where: { id: rejectId }, data: { isDeleted: true } });
  await logGasActivity(user.userId, user.username, 'Hapus Laporan Reject', 'Produksi', rejectId, 'Aktif', 'Dihapus', 'Hapus laporan reject');
  return { success: true, message: 'Laporan Reject berhasil dihapus.' };
}

// ============================================================================
// PRODUCTION COMMAND CENTER & DAILY CHECKLIST KEPALA PRODUKSI
// ============================================================================

export type DailyChecklistTemplateItem = {
  id: string;
  sesi: 'Pagi' | 'Siang' | 'Sore';
  judul: string;
  deskripsi?: string;
};

export type DailyChecklistDayLog = {
  date: string;
  checkedIds: string[];
  notesPerItem?: Record<string, string>;
  catatanShift?: string;
  kendalaUrgent?: string;
  urgentResolved?: boolean;
  urgentResolvedBy?: string;
  urgentResolvedAt?: string;
  totalCount: number;
  doneCount: number;
  updatedAt: string;
  updatedBy: string;
  updatedByRole?: string;
};

const DEFAULT_DAILY_CHECKLIST_TEMPLATES: DailyChecklistTemplateItem[] = [
  { id: 'sop_pagi_order', sesi: 'Pagi', judul: 'Cek order masuk baru (Online, Offline, Makloon) & kesiapan file desain cetak' },
  { id: 'sop_pagi_deadline', sesi: 'Pagi', judul: 'Cek daftar order Deadline Hari Ini / Terlambat & atur prioritas antrean ke operator' },
  { id: 'sop_pagi_stok', sesi: 'Pagi', judul: 'Cek stok fisik harian (Kain, Tinta Sublim, Kertas Sublim, Polybag & Kerah)' },
  { id: 'sop_siang_flow', sesi: 'Siang', judul: 'Pantau bottleneck antrean Sublim -> Cutting -> QC -> Konveksi -> Packing agar tidak macet' },
  { id: 'sop_siang_po', sesi: 'Siang', judul: 'Verifikasi penerimaan fisik barang bahan baku (PO datang) & mutasi timbangan kain' },
  { id: 'sop_sore_sync', sesi: 'Sore', judul: 'Audit kesesuaian fisik barang selesai hari ini dengan status klik operator di sistem' },
  { id: 'sop_sore_reject', sesi: 'Sore', judul: 'Input seluruh Laporan Reject / kesalahan produksi hari ini & briefing evaluasi ke tim' },
  { id: 'sop_sore_handover', sesi: 'Sore', judul: 'Isi catatan kendala & serah terima rencana kerja besok sebelum tutup shift' },
];

async function getDailyChecklistTemplates_(): Promise<DailyChecklistTemplateItem[]> {
  const saved = await getSettingJson<DailyChecklistTemplateItem[]>('DAILY_CHECKLIST_TEMPLATES_JSON', []);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  return DEFAULT_DAILY_CHECKLIST_TEMPLATES;
}

async function computeTodayFloorStats_(dateStr: string) {
  const [logsToday, cuttingToday, rejectToday] = await Promise.all([
    prisma.activityLog.findMany({
      where: { waktu: { startsWith: dateStr } },
      select: { aktivitas: true, modul: true, nilaiSesudah: true, alasan: true },
    }),
    prisma.inventoryMutasi.findMany({
      where: { tanggal: dateStr },
      select: { jenis: true, jumlah: true },
    }),
    prisma.rejectReport.findMany({
      where: { isDeleted: false, tanggal: dateStr },
      select: { jumlahLembar: true },
    }),
  ]);

  let sublimCount = 0;
  let qcCount = 0;
  let packingCount = 0;
  let sjKirimCount = 0;
  let sjTerimaCount = 0;
  let poTerimaCount = 0;
  for (const lg of logsToday) {
    const act = (lg.aktivitas || '').toLowerCase();
    if (act.includes('sublim')) sublimCount++;
    else if (act.includes('simpan qc') || act.includes('checklist offline (qc)')) qcCount++;
    else if (act.includes('packing') || act.includes('pengiriman')) packingCount++;
    else if (act.includes('terbit surat jalan')) sjKirimCount++;
    else if (act.includes('terima jahitan konveksi')) sjTerimaCount++;
    else if (act.includes('terima po')) poTerimaCount++;
  }

  let cuttingKg = 0;
  for (const m of cuttingToday) {
    if ((m.jenis || '').toLowerCase().includes('cutting')) cuttingKg += Number(m.jumlah) || 0;
  }
  const rejectTodayLembar = rejectToday.reduce((s, r) => s + (Number(r.jumlahLembar) || 0), 0);

  return {
    date: dateStr,
    sublimCount,
    cuttingKg: Math.round(cuttingKg * 100) / 100,
    qcCount,
    packingCount,
    sjKirimCount,
    sjTerimaCount,
    poTerimaCount,
    rejectTodayLembar,
  };
}

export async function getTodayDailyChecklistSummary() {
  const todayStr = formatWibDateOnly();
  const [templates, logsMap] = await Promise.all([
    getDailyChecklistTemplates_(),
    getSettingJson<Record<string, DailyChecklistDayLog>>('DAILY_CHECKLIST_LOGS_JSON', {}),
  ]);
  const todayLog = logsMap[todayStr] || null;
  const totalCount = templates.length;
  const doneCount = todayLog ? Math.min(totalCount, (todayLog.checkedIds || []).length) : 0;
  const kendalaUrgent = todayLog?.kendalaUrgent ? String(todayLog.kendalaUrgent).trim() : '';
  return {
    date: todayStr,
    totalCount,
    doneCount,
    isCompleted: totalCount > 0 && doneCount >= totalCount,
    hasUrgent: Boolean(kendalaUrgent && kendalaUrgent !== '-' && !todayLog?.urgentResolved),
    urgentResolved: Boolean(todayLog?.urgentResolved),
    kendalaUrgent,
    catatanShift: todayLog?.catatanShift || '',
    updatedBy: todayLog?.updatedBy || '',
    updatedAt: todayLog?.updatedAt || '',
  };
}

export async function handleGetProductionDashboard(_filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Halaman ini khusus Kepala Produksi, Admin, atau Owner.');
  }

  const todayStr = formatWibDateOnly();
  const soonCutoff = formatWibDateOnly(new Date(Date.now() + 2 * 86400000));

  const [wsRes, invRows, todayFloorStats, todayChecklistSummary, activeNamesetRows] = await Promise.all([
    handleGetProductionWorksheet(token, cookieUser),
    prisma.inventoryItem.findMany({ where: { NOT: { status: 'Dihapus' } }, orderBy: { stok: 'asc' } }),
    computeTodayFloorStats_(todayStr),
    getTodayDailyChecklistSummary(),
    prisma.orderNameset.findMany({
      where: {
        order: {
          isDeleted: false,
          statusOrder: { notIn: ['Dibatalkan', 'Selesai', 'Dikirim', 'Retur'] },
        },
      },
      select: { orderId: true, keterangan: true },
    }),
  ]);

  const nsStatsByOrder: Record<string, { total: number; sub: number; qc: number; pack: number }> = {};
  for (const ns of activeNamesetRows) {
    if (!nsStatsByOrder[ns.orderId]) {
      nsStatsByOrder[ns.orderId] = { total: 0, sub: 0, qc: 0, pack: 0 };
    }
    const entry = nsStatsByOrder[ns.orderId];
    entry.total++;
    const ket = String(ns.keterangan || '');
    if (ket.includes('[S:OK]')) entry.sub++;
    if (ket.includes('[Q:OK]')) entry.qc++;
    if (ket.includes('[P:OK]')) entry.pack++;
  }

  const wsOrders: any[] = Array.isArray((wsRes as any)?.orders) ? (wsRes as any).orders : [];
  type ChannelBucket = {
    aktifOrders: number;
    aktifPcs: number;
    terlambatCount: number;
    hariIniDeadlineCount: number;
    besokH2DeadlineCount: number;
    belumDesainPcs: number;
    belumSublimPcs: number;
    belumQcPcs: number;
    belumPackingPcs: number;
  };
  const makeBucket = (): ChannelBucket => ({
    aktifOrders: 0,
    aktifPcs: 0,
    terlambatCount: 0,
    hariIniDeadlineCount: 0,
    besokH2DeadlineCount: 0,
    belumDesainPcs: 0,
    belumSublimPcs: 0,
    belumQcPcs: 0,
    belumPackingPcs: 0,
  });
  const channelKpi: Record<'online' | 'offline' | 'makloon', ChannelBucket> = {
    online: makeBucket(),
    offline: makeBucket(),
    makloon: makeBucket(),
  };

  let aktifOrders = 0;
  let aktifPcs = 0;
  let terlambatCount = 0;
  let hariIniDeadlineCount = 0;
  let besokH2DeadlineCount = 0;
  let belumDesainPcs = 0;
  let belumSublimPcs = 0;
  let belumCuttingOrderCount = 0;
  let belumQcPcs = 0;
  let belumPackingPcs = 0;

  const priorityQueue: any[] = [];
  for (const ord of wsOrders) {
    const st = String(ord.statusOrder || '').trim().toLowerCase();
    if (st === 'selesai' || st === 'dibatalkan' || st === 'retur' || st === 'terkirim' || st === 'dikirim') continue;

    const pcs = Number(ord.totalPcs) || 0;
    const tipeL = String(ord.tipeOrder || 'Online').toLowerCase();
    const isOffline = tipeL === 'offline';
    const isMakloon = tipeL === 'makloon' || String(ord.jenisPesanan || '').toLowerCase().includes('maklun');
    const isOnline = !isOffline && !isMakloon;
    const chKey: 'online' | 'offline' | 'makloon' = isOffline ? 'offline' : isMakloon ? 'makloon' : 'online';

    const items: any[] = Array.isArray(ord.allItems)
      ? ord.allItems
      : Array.isArray(ord.items)
        ? ord.items
        : [];
    let sublimDone = 0;
    let qcDone = 0;
    let packingDone = 0;
    let desainOkCount = 0;

    const nsStat = nsStatsByOrder[ord.orderId];
    if (isOffline && nsStat && nsStat.total > 0) {
      sublimDone = Math.min(pcs, nsStat.sub);
      qcDone = Math.min(pcs, nsStat.qc);
      packingDone = Math.min(pcs, nsStat.pack);
    } else {
      for (const it of items) {
        const itPcs = Number(it.totalPcs) || 1;
        const units = Array.isArray(it.unitStates) ? it.unitStates : [];
        if (units.length > 0) {
          for (const u of units) {
            if (u?.desainSent) desainOkCount++;
            if (u?.stageProgress?.sublim) sublimDone++;
            if (u?.stageProgress?.qc) qcDone++;
            if (u?.stageProgress?.packing) packingDone++;
          }
        } else {
          if (it?.desainSent || ord.desainSent) desainOkCount += itPcs;
          if (it?.stageProgress?.sublim) sublimDone += itPcs;
          if (it?.stageProgress?.qc) qcDone += itPcs;
          if (it?.stageProgress?.packing) packingDone += itPcs;
        }
      }
      if (ord.sublim?.status === 'Selesai' && sublimDone < pcs) {
        sublimDone = pcs;
      }
      const qcReadyCap = Math.min(pcs, Math.max(0, Number(ord.qc?.siapJahit) || 0));
      if (qcReadyCap > qcDone) {
        qcDone = qcReadyCap;
      }
    }

    // Sinkron dengan Lembar Kerja: jika semua unit sudah packing selesai (atau Makloon sudah QC OK), tidak dihitung antrean aktif/terlambat
    if (pcs > 0 && (packingDone >= pcs || (isMakloon && qcDone >= pcs))) continue;

    const cb = channelKpi[chKey];
    aktifOrders++;
    aktifPcs += pcs;
    cb.aktifOrders++;
    cb.aktifPcs += pcs;

    const dlRaw = String(ord.deadline || '').trim().slice(0, 10);
    const hasDl = /^\d{4}-\d{2}-\d{2}$/.test(dlRaw);
    let dlStatus: 'late' | 'today' | 'soon' | 'normal' = 'normal';
    if (hasDl) {
      if (dlRaw < todayStr) {
        dlStatus = 'late';
        terlambatCount++;
        cb.terlambatCount++;
      } else if (dlRaw === todayStr) {
        dlStatus = 'today';
        hariIniDeadlineCount++;
        cb.hariIniDeadlineCount++;
      } else if (dlRaw <= soonCutoff) {
        dlStatus = 'soon';
        besokH2DeadlineCount++;
        cb.besokH2DeadlineCount++;
      }
    }

    const isDesainOk = !isOnline || Boolean(ord.desainSent || (pcs > 0 && desainOkCount >= pcs));
    const isCuttingOk = Boolean(ord.cuttingDone);
    if (isOnline) {
      const remDesain = ord.desainSent ? 0 : Math.max(0, pcs - desainOkCount);
      belumDesainPcs += remDesain;
      cb.belumDesainPcs += remDesain;
    }
    const remSublim = Math.max(0, pcs - sublimDone);
    const remQc = Math.max(0, pcs - qcDone);
    const remPack = isMakloon ? 0 : Math.max(0, pcs - packingDone);
    belumSublimPcs += remSublim;
    if (!isCuttingOk) belumCuttingOrderCount++;
    belumQcPcs += remQc;
    belumPackingPcs += remPack;

    cb.belumSublimPcs += remSublim;
    cb.belumQcPcs += remQc;
    cb.belumPackingPcs += remPack;

    let currentStage = isMakloon ? 'qc' : 'packing';
    if (!isDesainOk && isOnline) currentStage = 'desain';
    else if (remSublim > 0) currentStage = 'sublim';
    else if (!isCuttingOk && !isMakloon) currentStage = 'cutting';
    else if (remQc > 0) currentStage = 'qc';
    else if (remPack > 0) currentStage = 'packing';

    priorityQueue.push({
      orderId: ord.orderId,
      nomorOrder: ord.nomorOrder,
      tipeOrder: ord.tipeOrder || 'Online',
      channelKey: chKey,
      namaPelanggan: ord.namaPelanggan || '-',
      akunToko: ord.akunToko || '-',
      totalPcs: pcs,
      deadline: hasDl ? dlRaw : '-',
      deadlineStatus: dlStatus,
      statusOrder: ord.statusOrder || 'Diproses',
      desainOk: isDesainOk,
      cuttingOk: isCuttingOk,
      sublimDone,
      qcDone,
      packingDone,
      currentStage,
      catatan: ord.catatan || '-',
    });
  }

  const dlRank: Record<string, number> = { late: 0, today: 1, soon: 2, normal: 3 };
  priorityQueue.sort((a, b) => {
    const rDiff = dlRank[a.deadlineStatus] - dlRank[b.deadlineStatus];
    if (rDiff !== 0) return rDiff;
    if (a.deadline !== '-' && b.deadline !== '-') return a.deadline.localeCompare(b.deadline);
    if (a.deadline !== '-') return -1;
    if (b.deadline !== '-') return 1;
    return String(a.nomorOrder || '').localeCompare(String(b.nomorOrder || ''));
  });

  const lowStockItems: any[] = [];
  for (const ir of invRows) {
    const satL = (ir.satuan || '').toLowerCase();
    const minThresh = satL === 'kg' ? 20 : satL === 'roll' ? 5 : satL === 'liter' ? 4 : 10;
    if (ir.stok <= minThresh) {
      lowStockItems.push({
        barangId: ir.id,
        kodeBarang: ir.kode,
        namaBarang: ir.nama,
        kategori: ir.kategori,
        stok: Math.round(ir.stok * 100) / 100,
        satuan: ir.satuan,
        isKritis: ir.stok <= minThresh * 0.5,
      });
    }
  }

  return {
    todayStr,
    kpi: {
      aktifOrders,
      aktifPcs,
      terlambatCount,
      hariIniDeadlineCount,
      besokH2DeadlineCount,
      belumDesainPcs,
      belumSublimPcs,
      belumCuttingOrderCount,
      belumQcPcs,
      belumPackingPcs,
      lowStockCount: lowStockItems.length,
    },
    channelKpi,
    todayFloorStats,
    todayChecklistSummary,
    lowStockItems,
    priorityQueue: priorityQueue.slice(0, 500),
  };
}

export async function handleGetDailyChecklistDashboard(filters: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isProductionSupervisorOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Anda tidak berwenang membuka Checklist Harian Produksi.');
  }
  const todayStr = formatWibDateOnly();
  const targetDate = filters?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(filters.date)) ? String(filters.date) : todayStr;
  const [templates, logsMap, todayFloorStats] = await Promise.all([
    getDailyChecklistTemplates_(),
    getSettingJson<Record<string, DailyChecklistDayLog>>('DAILY_CHECKLIST_LOGS_JSON', {}),
    computeTodayFloorStats_(targetDate),
  ]);

  const savedLog = logsMap[targetDate] || null;
  const currentLog: DailyChecklistDayLog = savedLog
    ? {
      ...savedLog,
      totalCount: templates.length,
      doneCount: (savedLog.checkedIds || []).filter((id) => templates.some((t) => t.id === id)).length,
    }
    : {
      date: targetDate,
      checkedIds: [],
      notesPerItem: {},
      catatanShift: '',
      kendalaUrgent: '',
      urgentResolved: false,
      totalCount: templates.length,
      doneCount: 0,
      updatedAt: '',
      updatedBy: '',
    };

  const recentLogs = Object.keys(logsMap)
    .sort()
    .reverse()
    .slice(0, 21)
    .map((dt) => logsMap[dt]);

  return {
    todayStr,
    targetDate,
    templates,
    currentLog,
    todayFloorStats,
    recentLogs,
    canFillChecklist: isKepalaProduksiRole(user.role) || isOwnerRole(user.role),
    canEditTemplates: isOwnerRole(user.role),
    canResolveUrgent: isOwnerOrAdminRole(user.role),
  };
}

export async function handleSaveDailyChecklist(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isOwner = isOwnerRole(user.role);
  const isAdmin = isOwnerOrAdminRole(user.role);
  const isKp = isKepalaProduksiRole(user.role);
  if (!isOwner && !isKp && !(isAdmin && payload?.action === 'resolveUrgent')) {
    throw new Error('Akses ditolak: Hanya Kepala Produksi atau Owner yang dapat mengisi Checklist Harian.');
  }

  const todayStr = formatWibDateOnly();
  const targetDate = payload?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.date)) ? String(payload.date) : todayStr;
  const [templates, logsMap] = await Promise.all([
    getDailyChecklistTemplates_(),
    getSettingJson<Record<string, DailyChecklistDayLog>>('DAILY_CHECKLIST_LOGS_JSON', {}),
  ]);

  const existing = logsMap[targetDate] || {
    date: targetDate,
    checkedIds: [],
    notesPerItem: {},
    catatanShift: '',
    kendalaUrgent: '',
    urgentResolved: false,
    totalCount: templates.length,
    doneCount: 0,
    updatedAt: '',
    updatedBy: '',
  };

  if (payload?.action === 'resolveUrgent') {
    const nextResolved = payload?.resolved !== undefined ? !!payload.resolved : !existing.urgentResolved;
    logsMap[targetDate] = {
      ...existing,
      urgentResolved: nextResolved,
      urgentResolvedBy: nextResolved ? user.namaLengkap : '',
      urgentResolvedAt: nextResolved ? formatWibDateTime() : '',
    };
    await setSettingJson('DAILY_CHECKLIST_LOGS_JSON', logsMap);
    await logGasActivity(user.userId, user.username, 'Tindak Lanjut Kendala Produksi', 'Checklist Harian', targetDate, '-', nextResolved ? 'Ditangani' : 'Dibuka Kembali', existing.kendalaUrgent || '-');
    return { success: true, message: nextResolved ? 'Status kendala ditandai sudah ditangani!' : 'Status kendala dibuka kembali.', log: logsMap[targetDate] };
  }

  const validSet = new Set(templates.map((t) => t.id));
  const checkedIds: string[] = Array.isArray(payload?.checkedIds)
    ? Array.from(new Set(payload.checkedIds.map((x: unknown) => String(x)).filter((id: string) => validSet.has(id))))
    : [];
  const kendalaUrgent = String(payload?.kendalaUrgent || '').trim();
  const catatanShift = String(payload?.catatanShift || '').trim();
  const nowStr = formatWibDateTime();

  const updatedLog: DailyChecklistDayLog = {
    date: targetDate,
    checkedIds,
    notesPerItem: payload?.notesPerItem && typeof payload.notesPerItem === 'object' ? payload.notesPerItem : (existing.notesPerItem || {}),
    catatanShift,
    kendalaUrgent,
    urgentResolved: kendalaUrgent && kendalaUrgent !== existing.kendalaUrgent ? false : Boolean(existing.urgentResolved),
    urgentResolvedBy: kendalaUrgent && kendalaUrgent !== existing.kendalaUrgent ? '' : (existing.urgentResolvedBy || ''),
    urgentResolvedAt: kendalaUrgent && kendalaUrgent !== existing.kendalaUrgent ? '' : (existing.urgentResolvedAt || ''),
    totalCount: templates.length,
    doneCount: checkedIds.length,
    updatedAt: nowStr,
    updatedBy: user.namaLengkap || user.username,
    updatedByRole: user.role,
  };

  // Prune older than 90 days to keep AppSetting compact
  const keepKeys = Object.keys({ ...logsMap, [targetDate]: updatedLog }).sort().reverse().slice(0, 90);
  const prunedMap: Record<string, DailyChecklistDayLog> = {};
  for (const k of keepKeys) {
    prunedMap[k] = k === targetDate ? updatedLog : logsMap[k];
  }
  await setSettingJson('DAILY_CHECKLIST_LOGS_JSON', prunedMap);
  await logGasActivity(
    user.userId,
    user.username,
    'Simpan Checklist Harian Produksi',
    'Checklist Harian',
    targetDate,
    `${existing.doneCount || 0}/${templates.length}`,
    `${checkedIds.length}/${templates.length}`,
    kendalaUrgent ? `Kendala: ${kendalaUrgent.slice(0, 120)}` : (catatanShift || 'Checklist shift diperbarui')
  );
  return {
    success: true,
    message: `Laporan harian ${targetDate} tersimpan (${checkedIds.length}/${templates.length} selesai)!`,
    log: updatedLog,
  };
}

export async function handleSaveDailyChecklistTemplates(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang dapat mengubah daftar SOP Checklist Harian.');
  }
  const rawList = Array.isArray(payload?.templates) ? payload.templates : [];
  const cleaned: DailyChecklistTemplateItem[] = rawList
    .map((it: any, idx: number) => {
      const judul = String(it?.judul || '').trim();
      if (!judul) return null;
      const rawSesi = String(it?.sesi || 'Pagi');
      const sesi: 'Pagi' | 'Siang' | 'Sore' = rawSesi === 'Siang' ? 'Siang' : rawSesi === 'Sore' ? 'Sore' : 'Pagi';
      return {
        id: String(it?.id || `sop_${Date.now()}_${idx}`).trim(),
        sesi,
        judul,
        deskripsi: String(it?.deskripsi || '').trim() || undefined,
      };
    })
    .filter(Boolean) as DailyChecklistTemplateItem[];

  if (cleaned.length === 0) throw new Error('Minimal harus ada 1 poin SOP Checklist Harian.');
  await setSettingJson('DAILY_CHECKLIST_TEMPLATES_JSON', cleaned);
  await logGasActivity(user.userId, user.username, 'Update SOP Checklist Harian', 'Settings', 'DAILY_CHECKLIST', '-', `${cleaned.length} Poin SOP`, 'Pembaruan daftar SOP Kepala Produksi');
  return { success: true, message: `Daftar SOP Checklist Harian (${cleaned.length} poin) berhasil disimpan!`, templates: cleaned };
}
