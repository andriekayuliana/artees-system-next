import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const order = await prisma.order.findFirst({
    where: { OR: [{ id }, { nomorOrder: id }] },
    include: {
      items: true,
      namesets: true,
      payments: true,
      sublim: true,
      qc: true,
      konveksiKirim: true,
      konveksiKembali: true,
      packing: true,
    },
  });

  if (!order) return NextResponse.json({ error: 'Order tidak ditemukan.' }, { status: 404 });
  return NextResponse.json({ order });
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat mencatat pembayaran.' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const nominal = parseFloat(String(body.nominal || 0)) || 0;
  if (nominal <= 0) return NextResponse.json({ error: 'Nominal pembayaran harus > 0.' }, { status: 400 });

  const order = await prisma.order.findFirst({ where: { OR: [{ id }, { nomorOrder: id }] } });
  if (!order) return NextResponse.json({ error: 'Order tidak ditemukan.' }, { status: 404 });

  const today = new Date().toISOString().slice(0, 10);
  const compact = today.replace(/-/g, '');
  const newBayar = order.totalBayar + nominal;
  const newSisa = Math.max(0, order.totalTagihan - newBayar);
  const newStatus = newSisa <= 0 ? 'Lunas' : 'DP / Sebagian';
  const payId = `PAY-${compact}-${Math.floor(1000 + Math.random() * 9000)}`;

  await prisma.$transaction([
    prisma.orderPayment.create({
      data: {
        id: payId,
        noPayment: payId,
        orderId: order.id,
        tanggal: today,
        tahap: newSisa <= 0 ? 'Pelunasan' : 'DP / Cicilan',
        metode: String(body.metode || 'Transfer Bank'),
        nominal,
        catatan: String(body.catatan || '-'),
        createdBy: user.namaLengkap,
      },
    }),
    prisma.order.update({
      where: { id: order.id },
      data: { totalBayar: newBayar, sisaTagihan: newSisa, statusBayar: newStatus },
    }),
    prisma.financeBiaya.create({
      data: {
        id: `BIAYA-${compact}-${Math.floor(1000 + Math.random() * 9000)}`,
        noTransaksi: payId,
        tanggal: today,
        jenisArus: 'Pemasukan',
        kategori: 'Pemasukan Order Pelanggan',
        nominal,
        refId: order.id,
        keterangan: `Pembayaran ${order.nomorOrder} (${order.namaPelanggan})`,
        createdBy: user.namaLengkap,
      },
    }),
  ]);

  return NextResponse.json({ success: true, message: 'Pembayaran berhasil dicatat!', sisaTagihan: newSisa, statusBayar: newStatus });
}
