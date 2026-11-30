import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [fabrics, activeOrders, logs] = await Promise.all([
    prisma.inventoryItem.findMany({ orderBy: [{ nama: 'asc' }] }),
    prisma.order.findMany({
      where: { isDeleted: false, statusOrder: { notIn: ['Dikirim', 'Selesai', 'Dibatalkan'] } },
      include: { items: true },
      orderBy: [{ deadline: 'asc' }],
      take: 150,
    }),
    prisma.inventoryMutasi.findMany({
      where: { jenis: 'Keluar' },
      orderBy: [{ tanggal: 'desc' }, { id: 'desc' }],
      take: 60,
    }),
  ]);

  return NextResponse.json({ fabrics, activeOrders, logs });
}
