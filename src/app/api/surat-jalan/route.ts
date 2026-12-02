import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ORDER_ITEM_LIGHT_SELECT, invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [orders, kirimRows] = await Promise.all([
    prisma.order.findMany({
      where: { isDeleted: false, tipeOrder: { not: 'Makloon' }, statusOrder: { not: 'Dibatalkan' } },
      include: { items: { select: ORDER_ITEM_LIGHT_SELECT }, sublim: true, qc: true, konveksiKirim: true },
      orderBy: [{ tanggalOrder: 'desc' }],
    }),
    prisma.konveksiKirim.findMany({
      include: { order: { include: { items: true } } },
      orderBy: [{ tanggal: 'desc' }, { noSuratJalan: 'desc' }],
    }),
  ]);

  // Hanya order yang sudah selesai QC (dan Online harus desain+sublim+qc siap)
  const readyOrders = orders.filter((o) => {
    const sent = o.konveksiKirim.reduce((s, k) => s + k.jmlKirim, 0);
    if (sent >= o.totalPcs) return false;
    const qcOk = (o.qc?.jmlSiapJahit || 0) >= o.totalPcs;
    const sublimOk = o.sublim?.status === 'Selesai';
    if (o.tipeOrder === 'Online') return o.desainSent && sublimOk && qcOk;
    return qcOk;
  });

  // Group KonveksiKirim by noSuratJalan
  const sjMap = new Map<
    string,
    {
      noSuratJalan: string;
      namaKonveksi: string;
      tanggal: string;
      petugas: string;
      catatan: string;
      totalPcs: number;
      lines: Array<{
        kirimId: string;
        orderId: string;
        nomorOrder: string;
        namaModel: string;
        material: string;
        lengan: string;
        ukuran: string;
        warnaAuto: string;
        jmlKirim: number;
      }>;
    }
  >();

  for (const k of kirimRows) {
    const cur = sjMap.get(k.noSuratJalan) || {
      noSuratJalan: k.noSuratJalan,
      namaKonveksi: k.namaKonveksi,
      tanggal: k.tanggal,
      petugas: k.petugas || '-',
      catatan: k.catatan || '-',
      totalPcs: 0,
      lines: [],
    };
    cur.totalPcs += k.jmlKirim;
    const firstItem = k.order?.items?.[0];
    cur.lines.push({
      kirimId: k.id,
      orderId: k.orderId,
      nomorOrder: k.order?.nomorOrder || k.orderId,
      namaModel: k.model || firstItem?.namaModel || '-',
      material: firstItem?.materialKain || '-',
      lengan: firstItem?.modelLengan || 'Lengan Pendek',
      ukuran: firstItem?.ukuran || '-',
      warnaAuto: firstItem?.warna || '-',
      jmlKirim: k.jmlKirim,
    });
    sjMap.set(k.noSuratJalan, cur);
  }

  return NextResponse.json({
    readyOrders,
    suratJalanList: Array.from(sjMap.values()),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const role = user?.role.toUpperCase() || '';
  if (!user || (role !== ROLES.OWNER && role !== ROLES.ADMIN && role !== ROLES.QC)) {
    return NextResponse.json({ error: 'Hanya Owner, Admin, atau QC yang dapat membuat Surat Jalan.' }, { status: 403 });
  }

  const body = await req.json();
  const namaKonveksi = String(body.namaKonveksi || '').trim();
  const tanggal = String(body.tanggal || new Date().toISOString().slice(0, 10));
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!namaKonveksi || lines.length === 0) {
    return NextResponse.json({ error: 'Nama konveksi dan minimal 1 order wajib diisi.' }, { status: 400 });
  }

  const compact = tanggal.replace(/-/g, '');
  const existingToday = await prisma.konveksiKirim.findMany({
    where: { noSuratJalan: { startsWith: `SJ-KNV-${compact}-` } },
    select: { noSuratJalan: true },
  });
  let maxSeq = existingToday.length > 0 ? new Set(existingToday.map((x) => x.noSuratJalan)).size : 0;
  for (const row of existingToday) {
    const m = String(row.noSuratJalan || '').match(/(?:KLOTER\s*|-?)(\d+)\s*$/i);
    if (m) {
      const n = parseInt(m[1], 10) || 0;
      if (n > maxSeq) maxSeq = n;
    }
  }
  const noSuratJalan = `SJ-KNV-${compact}-${String(maxSeq + 1).padStart(2, '0')}`;
  const jam = new Date().toTimeString().slice(0, 5);

  await prisma.konveksiKirim.createMany({
    data: lines.map((ln: Record<string, unknown>, idx: number) => ({
      id: `KNV-K-${compact}-${Math.floor(1000 + Math.random() * 9000)}-${idx + 1}`,
      noSuratJalan,
      orderId: String(ln.orderId),
      namaKonveksi,
      tanggal,
      jam,
      model: String(ln.model || '-'),
      jmlQc: parseInt(String(ln.jmlKirim || 1), 10) || 1,
      jmlKirim: parseInt(String(ln.jmlKirim || 1), 10) || 1,
      tarifPcs: parseFloat(String(ln.tarifPcs || 0)) || 0,
      totalEstimasi: (parseInt(String(ln.jmlKirim || 1), 10) || 1) * (parseFloat(String(ln.tarifPcs || 0)) || 0),
      petugas: user.namaLengkap,
      catatan: String(body.catatan || '-'),
    })),
  });

  invalidateServerMicroCache(['stage', 'order', 'finance', 'dashboard']);
  return NextResponse.json({ success: true, noSuratJalan, message: `Surat Jalan ${noSuratJalan} berhasil diterbitkan!` });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  const role = user?.role.toUpperCase() || '';
  if (!user || (role !== ROLES.OWNER && role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat menghapus Surat Jalan.' }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const noSJ = searchParams.get('noSJ');
  if (!noSJ) return NextResponse.json({ error: 'Nomor Surat Jalan wajib diisi.' }, { status: 400 });

  await prisma.konveksiKirim.deleteMany({ where: { noSuratJalan: noSJ } });
  invalidateServerMicroCache(['stage', 'order', 'finance', 'dashboard']);
  return NextResponse.json({ success: true, message: `Surat Jalan ${noSJ} berhasil dihapus.` });
}
