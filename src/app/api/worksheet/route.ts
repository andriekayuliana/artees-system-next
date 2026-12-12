import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isOwnerOrAdminRole } from '@/lib/gas-rpc/context';
import { publishRealtimeEvent } from '@/lib/realtime/ablyServer';
import { getOrderItemPhotoMetaMap, ORDER_ITEM_LIGHT_SELECT, invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const canSeeFinance = isOwnerOrAdminRole(user.role);

  const orders = await prisma.order.findMany({
    where: { isDeleted: false, statusOrder: { not: 'Dibatalkan' } },
    include: {
      items: { select: ORDER_ITEM_LIGHT_SELECT },
      namesets: true,
      sublim: true,
      qc: true,
      konveksiKirim: true,
      konveksiKembali: true,
      packing: true,
    },
    orderBy: [{ tanggalOrder: 'desc' }, { nomorOrder: 'desc' }],
    take: 300,
  });

  const photoMap = await getOrderItemPhotoMetaMap(orders.map((o) => o.id));
  const dehydrated = orders.map((o) => ({
    ...o,
    hargaKotor: canSeeFinance ? o.hargaKotor : null,
    diskon: canSeeFinance ? o.diskon : null,
    biayaTambahan: canSeeFinance ? o.biayaTambahan : null,
    biayaAdminMarketplace: canSeeFinance ? o.biayaAdminMarketplace : null,
    totalTagihan: canSeeFinance ? o.totalTagihan : null,
    totalBayar: canSeeFinance ? o.totalBayar : null,
    sisaTagihan: canSeeFinance ? o.sisaTagihan : null,
    statusBayar: canSeeFinance ? o.statusBayar : '-',
    items: o.items.map((it) => ({
      ...it,
      hargaSatuan: canSeeFinance ? it.hargaSatuan : 0,
      subtotal: canSeeFinance ? it.subtotal : 0,
      fotoDepan: photoMap[it.id]?.fotoDepan || '',
      fotoBelakang: photoMap[it.id]?.fotoBelakang || '',
      fotoKerah: photoMap[it.id]?.fotoKerah || '',
      fotoBawah: photoMap[it.id]?.fotoBawah || '',
    })),
    konveksiKirim: o.konveksiKirim.map((kk) => ({
      ...kk,
      tarifPcs: canSeeFinance ? kk.tarifPcs : 0,
      totalEstimasi: canSeeFinance ? kk.totalEstimasi : 0,
    })),
    konveksiKembali: o.konveksiKembali.map((kb) => ({
      ...kb,
      biayaAktual: canSeeFinance ? kb.biayaAktual : 0,
    })),
  }));

  return NextResponse.json({ orders: dehydrated, role: user.role, canSeeFinance });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const action = String(body.action || '');
  const role = user.role.toUpperCase();
  const isAdminOrOwner = role === ROLES.OWNER || role === ROLES.ADMIN;

  const canSublim = isAdminOrOwner || role === ROLES.SUBLIM;
  const canQc = isAdminOrOwner || role === ROLES.QC;
  const canPacking = isAdminOrOwner || role === ROLES.PACKING;
  const canCutting = isAdminOrOwner || role === ROLES.CUTTING;

  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const today = now.slice(0, 10);

  if (action === 'playerStep') {
    const namesetId = String(body.namesetId || '');
    const stepKey = String(body.stepKey || '');
    if ((stepKey === 'sublim' && !canSublim) || (stepKey === 'qc' && !canQc) || (stepKey === 'packing' && !canPacking)) {
      return NextResponse.json({ error: 'Akses ditolak untuk tahap ini.' }, { status: 403 });
    }
    const ns = await prisma.orderNameset.findUnique({ where: { id: namesetId } });
    if (!ns) return NextResponse.json({ error: 'Baris operator tidak ditemukan.' }, { status: 404 });

    const tag = stepKey === 'sublim' ? '[S:OK]' : stepKey === 'qc' ? '[Q:OK]' : '[P:OK]';
    const cur = String(ns.keterangan || '');
    const hasTag = cur.includes(tag);
    const nextKet = hasTag ? cur.replaceAll(tag, '').trim() : `${cur} ${tag}`.trim();

    await prisma.orderNameset.update({ where: { id: namesetId }, data: { keterangan: nextKet || '-' } });
    invalidateServerMicroCache(['stage', 'order', 'dashboard']);
    await publishRealtimeEvent({
      channel: 'artees:ws:offline',
      type: 'OFFLINE_PLAYER_STEP',
      orderId: ns.orderId,
      actorUserId: user.userId,
      actorName: user.namaLengkap,
      payload: {
        orderId: ns.orderId,
        namesetId,
        stepKey,
        done: !hasTag,
        poCompleted: false,
      },
    });
    return NextResponse.json({ success: true, active: !hasTag });
  }

  const orderId = String(body.orderId || '');
  const ord = await prisma.order.findFirst({
    where: { OR: [{ id: orderId }, { nomorOrder: orderId }] },
    include: { konveksiKirim: true, sublim: true, qc: true },
  });
  if (!ord) return NextResponse.json({ error: 'Order tidak ditemukan.' }, { status: 404 });

  const isLockedBySJ = ord.konveksiKirim.length > 0;
  if ((action === 'desain' || action === 'sublim' || action === 'qc') && isLockedBySJ) {
    return NextResponse.json(
      { error: 'Terkunci: Order ini sudah masuk Surat Jalan Konveksi sehingga tidak bisa diubah lagi.' },
      { status: 409 }
    );
  }

  const clearWsCache = () => invalidateServerMicroCache(['stage', 'order', 'dashboard']);

  if (action === 'desain') {
    if (!canSublim) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    const nextVal = !ord.desainSent;
    await prisma.order.update({ where: { id: ord.id }, data: { desainSent: nextVal } });
    clearWsCache();
    return NextResponse.json({ success: true, desainSent: nextVal });
  }

  if (action === 'cutting') {
    if (!canCutting) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    const nextVal = !ord.cuttingDone;
    await prisma.order.update({ where: { id: ord.id }, data: { cuttingDone: nextVal } });
    clearWsCache();
    return NextResponse.json({ success: true, cuttingDone: nextVal });
  }

  if (action === 'sublim') {
    if (!canSublim) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    const nextStatus = ord.sublim?.status === 'Selesai' ? 'Belum Mulai' : 'Selesai';
    await prisma.productionSublim.upsert({
      where: { orderId: ord.id },
      create: {
        id: `SUB-${Date.now()}`,
        orderId: ord.id,
        status: nextStatus,
        operator: user.namaLengkap,
        mulai: now,
        selesai: nextStatus === 'Selesai' ? now : '-',
        updatedAt: now,
      },
      update: {
        status: nextStatus,
        operator: user.namaLengkap,
        selesai: nextStatus === 'Selesai' ? now : '-',
        updatedAt: now,
      },
    });
    clearWsCache();
    return NextResponse.json({ success: true, status: nextStatus });
  }

  if (action === 'qc') {
    if (!canQc) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    const pcs = Math.max(1, ord.totalPcs || 1);
    const currentlyOk = (ord.qc?.jmlSiapJahit || 0) >= pcs;
    const nextSiap = currentlyOk ? 0 : pcs;
    await prisma.productionQC.upsert({
      where: { orderId: ord.id },
      create: {
        id: `QC-${Date.now()}`,
        orderId: ord.id,
        jmlPeriksa: nextSiap,
        jmlReject: 0,
        jmlSiapJahit: nextSiap,
        petugas: user.namaLengkap,
        tanggal: today,
        catatan: 'Quick Toggle QC',
      },
      update: {
        jmlPeriksa: nextSiap,
        jmlReject: 0,
        jmlSiapJahit: nextSiap,
        petugas: user.namaLengkap,
        tanggal: today,
        catatan: nextSiap > 0 ? 'Quick Toggle QC' : 'QC Dibatalkan',
      },
    });
    clearWsCache();
    return NextResponse.json({ success: true, siapJahit: nextSiap });
  }

  if (action === 'kirim') {
    if (!canPacking) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
    const nextStatus = ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai' ? 'Siap Produksi' : 'Dikirim';
    await prisma.order.update({ where: { id: ord.id }, data: { statusOrder: nextStatus } });
    clearWsCache();
    return NextResponse.json({ success: true, statusOrder: nextStatus });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
