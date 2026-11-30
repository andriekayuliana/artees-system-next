import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  const list = await prisma.customer.findMany({
    where: q
      ? {
          OR: [
            { namaPelanggan: { contains: q, mode: 'insensitive' } },
            { nomorWa: { contains: q, mode: 'insensitive' } },
            { akunToko: { contains: q, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: [{ totalOrder: 'desc' }, { namaPelanggan: 'asc' }],
  });

  return NextResponse.json({ items: list });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN)) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat mengelola CRM.' }, { status: 403 });
  }

  const body = await req.json();
  const namaPelanggan = String(body.namaPelanggan || '').trim();
  if (!namaPelanggan) {
    return NextResponse.json({ error: 'Nama pelanggan wajib diisi.' }, { status: 400 });
  }

  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  if (body.id) {
    const updated = await prisma.customer.update({
      where: { id: String(body.id) },
      data: {
        namaPelanggan,
        nomorWa: String(body.nomorWa || '-').trim(),
        platformUtama: String(body.platformUtama || 'Shopee').trim(),
        akunToko: String(body.akunToko || '-').trim(),
        alamat: String(body.alamat || '-').trim(),
        catatan: String(body.catatan || '-').trim(),
      },
    });
    return NextResponse.json({ success: true, customer: updated });
  }

  const id = `CUST-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const created = await prisma.customer.create({
    data: {
      id,
      namaPelanggan,
      nomorWa: String(body.nomorWa || '-').trim(),
      platformUtama: String(body.platformUtama || 'Shopee').trim(),
      akunToko: String(body.akunToko || '-').trim(),
      alamat: String(body.alamat || '-').trim(),
      catatan: String(body.catatan || '-').trim(),
      totalOrder: 0,
      createdAt: now,
      createdBy: user.namaLengkap,
    },
  });
  return NextResponse.json({ success: true, customer: created });
}
