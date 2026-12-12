import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isOwnerOrAdminRole } from '@/lib/gas-rpc/context';
import { getOrderItemPhotoMetaMap, ORDER_ITEM_LIGHT_SELECT, invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';
import { sanitizeAndValidateMediaInput } from '@/lib/mediaSecurity';

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const tipe = searchParams.get('tipe') || 'Online';
  const q = (searchParams.get('q') || '').trim();
  const statusBayar = searchParams.get('statusBayar') || 'all';

  const canSeeFinance = isOwnerOrAdminRole(user.role);

  const orders = await prisma.order.findMany({
    where: {
      isDeleted: false,
      tipeOrder: tipe,
      ...(statusBayar !== 'all' ? { statusBayar } : {}),
      ...(q
        ? {
          OR: [
            { nomorOrder: { contains: q, mode: 'insensitive' } },
            { namaPelanggan: { contains: q, mode: 'insensitive' } },
            { akunToko: { contains: q, mode: 'insensitive' } },
            { nomorMarketplace: { contains: q, mode: 'insensitive' } },
          ],
        }
        : {}),
    },
    include: {
      items: { select: ORDER_ITEM_LIGHT_SELECT },
    },
    orderBy: [{ tanggalOrder: 'desc' }, { nomorOrder: 'desc' }],
    take: 250,
  });

  const photoMap = await getOrderItemPhotoMetaMap(orders.map((o) => o.id));
  const safeOrders = orders.map((o) => ({
    ...o,
    items: o.items.map((it) => ({
      ...it,
      hargaSatuan: canSeeFinance ? it.hargaSatuan : 0,
      subtotal: canSeeFinance ? it.subtotal : 0,
      fotoDepan: photoMap[it.id]?.fotoDepan || '',
      fotoBelakang: photoMap[it.id]?.fotoBelakang || '',
      fotoKerah: photoMap[it.id]?.fotoKerah || '',
      fotoBawah: photoMap[it.id]?.fotoBawah || '',
    })),
    hargaKotor: canSeeFinance ? o.hargaKotor : null,
    diskon: canSeeFinance ? o.diskon : null,
    biayaTambahan: canSeeFinance ? o.biayaTambahan : null,
    biayaAdminMarketplace: canSeeFinance ? o.biayaAdminMarketplace : null,
    totalTagihan: canSeeFinance ? o.totalTagihan : null,
    totalBayar: canSeeFinance ? o.totalBayar : null,
    sisaTagihan: canSeeFinance ? o.sisaTagihan : null,
    statusBayar: canSeeFinance ? o.statusBayar : '-',
  }));

  return NextResponse.json({ items: safeOrders, canSeeFinance });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat membuat/mengedit order.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const tipeOrder = String(body.tipeOrder || 'Online');
    const namaPelanggan = String(body.namaPelanggan || '').trim();
    if (!namaPelanggan) {
      return NextResponse.json({ error: 'Nama pelanggan wajib diisi.' }, { status: 400 });
    }

    const itemsInput = Array.isArray(body.items) ? body.items : [];
    if (itemsInput.length === 0) {
      return NextResponse.json({ error: 'Minimal 1 item baju wajib diisi.' }, { status: 400 });
    }

    const todayDateOnly = new Date().toISOString().slice(0, 10);
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const compactDate = todayDateOnly.replace(/-/g, '');

    let totalPcs = 0;
    let hargaKotor = 0;
    for (const it of itemsInput) {
      const q = Math.max(1, parseInt(String(it.totalPcs || 1), 10) || 1);
      const h = parseFloat(String(it.hargaSatuan || 0)) || 0;
      totalPcs += q;
      hargaKotor += q * h;
    }

    const diskon = parseFloat(String(body.diskon || 0)) || 0;
    const biayaTambahan = parseFloat(String(body.biayaTambahan || 0)) || 0;
    const biayaAdminMarketplace = parseFloat(String(body.biayaAdminMarketplace || 0)) || 0;
    const totalTagihan = Math.max(0, hargaKotor - diskon + biayaTambahan + biayaAdminMarketplace);

    const isEdit = Boolean(body.orderId);
    let orderId = isEdit ? String(body.orderId) : `ORD-ID-${compactDate}-${Math.floor(100 + Math.random() * 900)}`;

    let existingBayar = 0;
    let nomorOrder = '';
    if (isEdit) {
      const ex = await prisma.order.findUnique({ where: { id: orderId } });
      if (!ex) return NextResponse.json({ error: 'Order tidak ditemukan.' }, { status: 404 });
      existingBayar = ex.totalBayar;
      nomorOrder = ex.nomorOrder;
    } else {
      const ym = todayDateOnly.slice(0, 7).replace('-', '');
      const countMonth = await prisma.order.count({
        where: { nomorOrder: { startsWith: `ORD-${ym}-` } },
      });
      nomorOrder = `ORD-${ym}-${String(countMonth + 1).padStart(4, '0')}`;
    }

    const totalBayar = isEdit ? existingBayar : (parseFloat(String(body.totalBayar || 0)) || 0);
    const sisaTagihan = Math.max(0, totalTagihan - totalBayar);
    const statusBayar =
      totalBayar >= totalTagihan && totalTagihan > 0
        ? 'Lunas'
        : totalBayar > 0
          ? 'DP / Sebagian'
          : 'Belum Bayar';

    const itemsCreate: Array<{
      id: string;
      namaModel: string;
      jenisProduk: string;
      bawahanType: string;
      materialKain: string;
      modelLengan: string;
      modelKerah: string;
      modelBawah: string;
      warna: string;
      ukuran: string;
      totalPcs: number;
      hargaSatuan: number;
      subtotal: number;
      fotoDepan: string;
      fotoBelakang: string;
      fotoKerah: string;
      fotoBawah: string;
      catatanItem: string;
    }> = [];

    const namesetsCreate: Array<{
      id: string;
      itemId: string;
      namaPemain: string;
      nomorPunggung: string;
      ukuran: string;
      keterangan: string;
    }> = [];

    const catatanParts: string[] = [];

    itemsInput.forEach((it: Record<string, unknown>, idx: number) => {
      const q = Math.max(1, parseInt(String(it.totalPcs || 1), 10) || 1);
      const h = parseFloat(String(it.hargaSatuan || 0)) || 0;
      const itemId = `ITM-${compactDate}-${Math.floor(1000 + Math.random() * 9000)}-${idx + 1}`;
      const namaModel = strOr(it.namaModel, 'Setelan Jersey Tim Pro');
      const ukuran = strOr(it.ukuran, 'L (Dewasa)');
      const catItem = strOr(it.catatanItem, '');
      if (catItem) catatanParts.push(`Baju #${idx + 1} (${namaModel}, ${q} pcs): ${catItem}`);

      itemsCreate.push({
        id: itemId,
        namaModel,
        jenisProduk: strOr(it.jenisProduk, 'Setelan'),
        bawahanType: strOr(it.bawahanType, 'Celana Pendek'),
        materialKain: strOr(it.materialKain, 'Milano Dryfit Premium 160gsm'),
        modelLengan: strOr(it.modelLengan, 'Pendek'),
        modelKerah: strOr(it.modelKerah, 'V-Neck Kerah Belah'),
        modelBawah: strOr(it.modelBawah, 'Standar'),
        warna: strOr(it.warna, 'Custom'),
        ukuran,
        totalPcs: q,
        hargaSatuan: h,
        subtotal: Math.round(q * h),
        fotoDepan: sanitizeAndValidateMediaInput(it.fotoDepan, 'RASTER_IMAGE_ONLY'),
        fotoBelakang: sanitizeAndValidateMediaInput(it.fotoBelakang, 'RASTER_IMAGE_ONLY'),
        fotoKerah: sanitizeAndValidateMediaInput(it.fotoKerah, 'RASTER_IMAGE_ONLY'),
        fotoBawah: sanitizeAndValidateMediaInput(it.fotoBawah, 'RASTER_IMAGE_ONLY'),
        catatanItem: catItem,
      });

      const np = strOr(it.namaPemain, '');
      const no = strOr(it.noPunggung, '');
      for (let u = 0; u < q; u++) {
        const nsId = `NS-${compactDate}-${Math.floor(Math.random() * 100000)}-${idx + 1}x${u + 1}`;
        namesetsCreate.push({
          id: nsId,
          itemId,
          namaPemain: np || (q > 1 ? `${namaModel} #${u + 1}` : namaModel),
          nomorPunggung: no || '-',
          ukuran,
          keterangan: catItem || namaModel,
        });
      }
    });

    const finalCatatan = strOr(body.catatan, catatanParts.join(' | ') || '-');

    const saved = await prisma.$transaction(async (tx) => {
      if (isEdit) {
        await tx.orderItem.deleteMany({ where: { orderId } });
        await tx.orderNameset.deleteMany({ where: { orderId } });
        return tx.order.update({
          where: { id: orderId },
          data: {
            tipeOrder,
            namaPelanggan,
            nomorWa: strOr(body.nomorWa, '-'),
            platform: strOr(body.platform, tipeOrder === 'Offline' ? 'Direct' : 'Shopee'),
            akunToko: strOr(body.akunToko, '-'),
            nomorMarketplace: strOr(body.nomorMarketplace, '-'),
            sumberPesanan: strOr(body.sumberPesanan, 'Direct'),
            jenisPesanan: strOr(body.jenisPesanan, 'Full Order'),
            totalPcs,
            hargaKotor,
            diskon,
            biayaTambahan,
            biayaAdminMarketplace,
            totalTagihan,
            totalBayar,
            sisaTagihan,
            statusBayar,
            deadline: strOr(body.deadline, todayDateOnly),
            catatan: finalCatatan,
            items: { create: itemsCreate },
            namesets: { create: namesetsCreate },
          },
        });
      }

      const ord = await tx.order.create({
        data: {
          id: orderId,
          nomorOrder,
          tipeOrder,
          tanggalOrder: todayDateOnly,
          namaPelanggan,
          nomorWa: strOr(body.nomorWa, '-'),
          platform: strOr(body.platform, tipeOrder === 'Offline' ? 'Direct' : 'Shopee'),
          akunToko: strOr(body.akunToko, '-'),
          nomorMarketplace: strOr(body.nomorMarketplace, '-'),
          sumberPesanan: strOr(body.sumberPesanan, 'Direct'),
          jenisPesanan: strOr(body.jenisPesanan, 'Full Order'),
          totalPcs,
          hargaKotor,
          diskon,
          biayaTambahan,
          biayaAdminMarketplace,
          totalTagihan,
          totalBayar,
          sisaTagihan,
          statusBayar,
          statusOrder: 'Siap Produksi',
          deadline: strOr(body.deadline, todayDateOnly),
          catatan: finalCatatan,
          createdAt: nowStr,
          createdBy: user.namaLengkap,
          isDeleted: false,
          items: { create: itemsCreate },
          namesets: { create: namesetsCreate },
        },
      });

      const existingCust = await tx.customer.findFirst({
        where: { namaPelanggan: { equals: namaPelanggan, mode: 'insensitive' } },
      });
      if (existingCust) {
        await tx.customer.update({
          where: { id: existingCust.id },
          data: {
            totalOrder: { increment: 1 },
            ...(body.nomorWa && body.nomorWa !== '-' ? { nomorWa: String(body.nomorWa) } : {}),
          },
        });
      } else {
        await tx.customer.create({
          data: {
            id: `CUST-${compactDate}-${Math.floor(1000 + Math.random() * 9000)}`,
            namaPelanggan,
            nomorWa: strOr(body.nomorWa, '-'),
            platformUtama: strOr(body.platform, 'Shopee'),
            akunToko: strOr(body.akunToko, '-'),
            totalOrder: 1,
            createdAt: nowStr,
            createdBy: user.namaLengkap,
          },
        });
      }

      return ord;
    });

    invalidateServerMicroCache(['order', 'stage', 'finance', 'dashboard', 'customers']);
    return NextResponse.json({
      success: true,
      message: `Pesanan ${saved.nomorOrder} berhasil disimpan!`,
      order: saved,
    });
  } catch (err) {
    console.error('Save order error:', err);
    return NextResponse.json({ error: (err as Error).message || 'Gagal menyimpan order.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'ID order wajib diisi.' }, { status: 400 });

  await prisma.order.update({
    where: { id },
    data: { isDeleted: true, statusOrder: 'Dibatalkan' },
  });
  invalidateServerMicroCache(['order', 'stage', 'finance', 'dashboard', 'customers']);
  return NextResponse.json({ success: true, message: 'Pesanan berhasil dihapus.' });
}

function strOr(v: unknown, def: string): string {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s || def;
}
