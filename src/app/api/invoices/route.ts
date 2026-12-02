import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';

export async function GET() {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Pusat Invoice hanya untuk Owner & Admin.' }, { status: 403 });
  }

  const [orders, makloon, konveksi] = await Promise.all([
    prisma.order.findMany({
      where: { isDeleted: false, statusOrder: { not: 'Dibatalkan' } },
      orderBy: [{ tanggalOrder: 'desc' }, { nomorOrder: 'desc' }],
      take: 300,
    }),
    prisma.makloonInvoice.findMany({
      where: { isDeleted: false },
      orderBy: [{ tanggal: 'desc' }, { noInvoice: 'desc' }],
    }),
    prisma.konveksiKirim.findMany({
      orderBy: [{ tanggal: 'desc' }],
    }),
  ]);

  return NextResponse.json({ orders, makloon, konveksi });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const body = await req.json();

  if (body.action === 'payMakloon') {
    const id = String(body.id || '');
    const nominal = parseFloat(String(body.nominal || 0)) || 0;
    if (nominal <= 0) return NextResponse.json({ error: 'Nominal harus > 0.' }, { status: 400 });

    const inv = await prisma.makloonInvoice.findUnique({ where: { id } });
    if (!inv) return NextResponse.json({ error: 'Invoice makloon tidak ditemukan.' }, { status: 404 });

    const newBayar = Math.min(inv.totalTagihan, inv.totalBayar + nominal);
    const newSisa = Math.max(0, inv.totalTagihan - newBayar);
    const newStatus = newSisa <= 0 ? 'Lunas' : 'DP';
    const today = new Date().toISOString().slice(0, 10);
    const compact = today.replace(/-/g, '');

    await prisma.$transaction([
      prisma.makloonInvoice.update({
        where: { id },
        data: { totalBayar: newBayar, sisaTagihan: newSisa, statusBayar: newStatus },
      }),
      prisma.financeBiaya.create({
        data: {
          id: `BIAYA-${compact}-${Math.floor(1000 + Math.random() * 9000)}`,
          noTransaksi: inv.noInvoice,
          tanggal: today,
          jenisArus: 'Pemasukan',
          kategori: 'Omzet Makloon Print & Press',
          nominal,
          refId: inv.id,
          keterangan: `Pembayaran Makloon ${inv.noInvoice} (${inv.klien})`,
          createdBy: user.namaLengkap,
        },
      }),
    ]);

    return NextResponse.json({ success: true, message: 'Pembayaran makloon berhasil dicatat!' });
  }

  const klien = String(body.klien || '').trim();
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (!klien || rawItems.length === 0) {
    return NextResponse.json({ error: 'Nama klien dan minimal 1 item wajib diisi.' }, { status: 400 });
  }

  let totalMeter = 0;
  let totalTagihan = 0;
  const svcTypes = new Set<string>();
  const cleanItems = rawItems.map((it: Record<string, unknown>) => {
    const meter = Math.round((parseFloat(String(it.meter || 0)) || 0) * 1000) / 1000;
    const hargaPerMeter = Math.round(parseFloat(String(it.hargaPerMeter || 0)) || 0);
    const subtotal = Math.round(meter * hargaPerMeter);
    const layanan = it.layanan === 'Print Saja' ? 'Print Saja' : 'Print + Press';
    svcTypes.add(layanan);
    totalMeter += meter;
    totalTagihan += subtotal;
    return { layanan, deskripsi: String(it.deskripsi || 'Cetak Sublim').trim(), meter, hargaPerMeter, subtotal };
  });

  totalMeter = Math.round(totalMeter * 1000) / 1000;
  totalTagihan = Math.round(totalTagihan);
  if (totalTagihan <= 0) return NextResponse.json({ error: 'Total tagihan harus > 0.' }, { status: 400 });

  const tanggal = String(body.tanggal || new Date().toISOString().slice(0, 10));
  const layananSummary = Array.from(svcTypes).join(' & ') || 'Print + Press';
  const namaPo = String(body.namaPo || '-').trim() || '-';

  if (body.id) {
    const ex = await prisma.makloonInvoice.findUnique({ where: { id: String(body.id) } });
    if (!ex) return NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
    const sisaEdit = Math.max(0, totalTagihan - ex.totalBayar);
    const stEdit = sisaEdit <= 0 ? 'Lunas' : ex.totalBayar > 0 ? 'DP' : 'Belum Lunas';

    await prisma.makloonInvoice.update({
      where: { id: ex.id },
      data: {
        tanggal,
        klien,
        namaPo,
        noWa: String(body.noWa || '-'),
        layanan: layananSummary,
        itemsJson: JSON.stringify(cleanItems),
        totalMeter,
        totalTagihan,
        sisaTagihan: sisaEdit,
        statusBayar: stEdit,
        metodeBayar: String(body.metodeBayar || 'Transfer Bank'),
        catatan: String(body.catatan || '-'),
      },
    });
    return NextResponse.json({ success: true, message: `Invoice ${ex.noInvoice} berhasil diperbarui!` });
  }

  const ym = tanggal.slice(0, 7).replace('-', '');
  const cnt = await prisma.makloonInvoice.count({ where: { noInvoice: { startsWith: `INV-MKL-${ym}-` } } });
  const noInvoice = `INV-MKL-${ym}-${String(cnt + 1).padStart(4, '0')}`;
  const compact = tanggal.replace(/-/g, '');
  const id = `MKL-${compact}-${Math.floor(100 + Math.random() * 900)}`;
  const bayarAwal = Math.min(totalTagihan, Math.max(0, parseFloat(String(body.totalBayar || 0)) || 0));
  const sisa = Math.max(0, totalTagihan - bayarAwal);
  const statusBayar = sisa <= 0 ? 'Lunas' : bayarAwal > 0 ? 'DP' : 'Belum Lunas';

  await prisma.makloonInvoice.create({
    data: {
      id,
      noInvoice,
      tanggal,
      klien,
      namaPo,
      noWa: String(body.noWa || '-'),
      layanan: layananSummary,
      itemsJson: JSON.stringify(cleanItems),
      totalMeter,
      totalTagihan,
      totalBayar: bayarAwal,
      sisaTagihan: sisa,
      statusBayar,
      metodeBayar: String(body.metodeBayar || 'Transfer Bank'),
      catatan: String(body.catatan || '-'),
      createdBy: user.namaLengkap,
    },
  });

  if (bayarAwal > 0) {
    await prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compact}-${Math.floor(1000 + Math.random() * 9000)}`,
        noTransaksi: noInvoice,
        tanggal,
        jenisArus: 'Pemasukan',
        kategori: 'Omzet Makloon Print & Press',
        nominal: bayarAwal,
        refId: id,
        keterangan: `Pembayaran Makloon ${noInvoice} (${klien})`,
        createdBy: user.namaLengkap,
      },
    });
  }

  invalidateServerMicroCache(['finance', 'order', 'dashboard']);
  return NextResponse.json({ success: true, message: `Invoice Makloon ${noInvoice} berhasil dibuat!` });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'ID wajib diisi.' }, { status: 400 });

  await prisma.makloonInvoice.update({ where: { id }, data: { isDeleted: true } });
  invalidateServerMicroCache(['finance', 'order', 'dashboard']);
  return NextResponse.json({ success: true });
}
