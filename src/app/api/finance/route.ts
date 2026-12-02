import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';

export async function GET() {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Keuangan hanya untuk Owner & Admin.' }, { status: 403 });
  }

  const list = await prisma.financeBiaya.findMany({
    orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
    take: 500,
  });

  return NextResponse.json({ items: list });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const body = await req.json();
  const nominal = parseFloat(String(body.nominal || 0)) || 0;
  if (nominal <= 0) return NextResponse.json({ error: 'Nominal harus > 0.' }, { status: 400 });

  const tanggal = String(body.tanggal || new Date().toISOString().slice(0, 10));
  const compact = tanggal.replace(/-/g, '');
  const id = `BIAYA-${compact}-${Math.floor(1000 + Math.random() * 9000)}`;
  const noTransaksi = `TRX-${compact}-${Math.floor(100 + Math.random() * 900)}`;

  const created = await prisma.financeBiaya.create({
    data: {
      id,
      noTransaksi,
      tanggal,
      jenisArus: body.jenisArus === 'Pemasukan' ? 'Pemasukan' : 'Pengeluaran',
      kategori: String(body.kategori || 'Operasional'),
      nominal,
      refId: '-',
      keterangan: String(body.keterangan || '-'),
      createdBy: user.namaLengkap,
    },
  });

  invalidateServerMicroCache(['finance', 'dashboard']);
  return NextResponse.json({ success: true, item: created });
}
