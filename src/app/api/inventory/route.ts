import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isOwnerOrAdminRole } from '@/lib/gas-rpc/context';
import { invalidateServerMicroCache } from '@/lib/gas-rpc/mediaCache';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const canSeePrice = isOwnerOrAdminRole(user.role);

  const [rawItems, mutasi, rawPos] = await Promise.all([
    prisma.inventoryItem.findMany({ orderBy: [{ nama: 'asc' }] }),
    prisma.inventoryMutasi.findMany({ orderBy: [{ tanggal: 'desc' }, { id: 'desc' }], take: 100 }),
    prisma.purchasingPO.findMany({ orderBy: [{ tanggal: 'desc' }], take: 100 }),
  ]);

  const items = rawItems.map((r) => ({
    ...r,
    hargaBeli: canSeePrice ? r.hargaBeli : 0,
    nilaiPersediaan: canSeePrice ? r.nilaiPersediaan : 0,
    hidePrices: !canSeePrice,
  }));

  const pos = rawPos.map((po) => ({
    ...po,
    totalNilai: canSeePrice ? po.totalNilai : 0,
    metodeBayar: canSeePrice ? po.metodeBayar : '-',
    jatuhTempo: canSeePrice ? po.jatuhTempo : '-',
    statusBayar: canSeePrice
      ? po.statusBayar
      : po.totalNilai > 0
        ? 'Harga Diinput Admin'
        : 'Menunggu Harga Admin',
  }));

  return NextResponse.json({ items, mutasi, pos, canSeePrice });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN && user.role !== ROLES.CUTTING)) {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }

  const body = await req.json();

  if (body.action === 'mutasi') {
    const barangId = String(body.barangId || '');
    const jumlah = parseFloat(String(body.jumlah || 0)) || 0;
    const jenis = body.jenis === 'Masuk' ? 'Masuk' : 'Keluar';
    if (!barangId || jumlah <= 0) {
      return NextResponse.json({ error: 'Barang & jumlah (> 0) wajib diisi.' }, { status: 400 });
    }

    const inv = await prisma.inventoryItem.findUnique({ where: { id: barangId } });
    if (!inv) return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 });

    const newStok = jenis === 'Masuk' ? inv.stok + jumlah : Math.max(0, inv.stok - jumlah);
    const newStatus = newStok <= 5 ? 'Menipis' : 'Aman';
    const today = new Date().toISOString().slice(0, 10);

    await prisma.$transaction([
      prisma.inventoryItem.update({
        where: { id: inv.id },
        data: { stok: newStok, nilaiPersediaan: newStok * inv.hargaBeli, status: newStatus },
      }),
      prisma.inventoryMutasi.create({
        data: {
          tanggal: today,
          barangId: inv.id,
          jenis,
          jumlah,
          satuan: inv.satuan,
          refTransaksi: String(body.refTransaksi || '-'),
          operator: user.namaLengkap,
          catatan: String(body.catatan || '-'),
        },
      }),
    ]);

    invalidateServerMicroCache(['inventory', 'dashboard']);
    return NextResponse.json({ success: true, newStok });
  }

  if (user.role !== ROLES.OWNER && user.role !== ROLES.ADMIN) {
    return NextResponse.json({ error: 'Hanya Owner & Admin yang dapat menambah master barang.' }, { status: 403 });
  }

  const nama = String(body.nama || '').trim();
  if (!nama) return NextResponse.json({ error: 'Nama barang wajib diisi.' }, { status: 400 });
  const stok = parseFloat(String(body.stok || 0)) || 0;
  const hargaBeli = parseFloat(String(body.hargaBeli || 0)) || 0;

  const created = await prisma.inventoryItem.create({
    data: {
      id: `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      kode: String(body.kode || `BRG-${Math.floor(100 + Math.random() * 900)}`),
      nama,
      kategori: String(body.kategori || 'Bahan Kain'),
      satuan: String(body.satuan || 'Kg'),
      stok,
      hargaBeli,
      nilaiPersediaan: stok * hargaBeli,
      status: stok <= 5 ? 'Menipis' : 'Aman',
    },
  });

  invalidateServerMicroCache(['inventory', 'dashboard']);
  return NextResponse.json({ success: true, item: created });
}
