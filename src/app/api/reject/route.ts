import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const list = await prisma.rejectReport.findMany({
    where: { isDeleted: false },
    orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
  });

  const canManage = user.role === ROLES.OWNER || user.role === ROLES.ADMIN;
  return NextResponse.json({ list, canManage });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat mencatat Laporan Reject.' }, { status: 403 });
  }

  const body = await req.json();
  const jumlahLembar = Math.max(1, parseInt(String(body.jumlahLembar || 1), 10) || 1);
  const hargaPerLembar = parseFloat(String(body.hargaPerLembar || 0)) || 0;
  const totalKerugian = Math.round(jumlahLembar * hargaPerLembar);

  const data = {
    tanggal: String(body.tanggal || new Date().toISOString().slice(0, 10)),
    bagian: String(body.bagian || 'Printing / Sublim'),
    namaOperator: String(body.namaOperator || '-'),
    noOrder: String(body.noOrder || '-'),
    bahan: String(body.bahan || '-'),
    jumlahLembar,
    hargaPerLembar,
    totalKerugian,
    penyebab: String(body.penyebab || '-'),
    statusTindakan: String(body.statusTindakan || 'Dicatat'),
    dicatatOleh: user.namaLengkap,
  };

  if (body.id) {
    const updated = await prisma.rejectReport.update({ where: { id: String(body.id) }, data });
    return NextResponse.json({ success: true, item: updated });
  }
  const created = await prisma.rejectReport.create({
    data: { id: `REJ-${Date.now()}-${Math.floor(Math.random() * 1000)}`, ...data },
  });
  return NextResponse.json({ success: true, item: created });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'ID wajib diisi.' }, { status: 400 });

  await prisma.rejectReport.update({ where: { id }, data: { isDeleted: true } });
  return NextResponse.json({ success: true });
}
