import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const DEFAULT_GAS_EXEC_URL =
  'https://script.google.com/macros/s/AKfycbyY6zGxLWJHTsZjAijvvzXWZiiCSQXZd-5_EuD5XKlj0OqTIAIwMqZyPMzl1DPFW6ALIA/exec';

const toNum = (v: unknown, def = 0): number => {
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : def;
};
const toInt = (v: unknown, def = 0): number => {
  const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : def;
};
const str = (v: unknown, def = ''): string => {
  if (v === null || v === undefined) return def;
  return String(v).trim();
};

export async function POST(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me || me.role.toUpperCase() !== ROLES.OWNER) {
      return NextResponse.json({ error: 'Hanya Owner yang dapat menjalankan migrasi.' }, { status: 403 });
    }

    const body = await req.json();
    let snapshot = body.snapshot;

    if (!snapshot) {
      const gasUrl = str(body.gasUrl) || process.env.GAS_EXEC_URL || DEFAULT_GAS_EXEC_URL;
      const username = str(body.username);
      const password = str(body.password);
      if (!username || !password) {
        return NextResponse.json({ error: 'Username & Password Owner GAS wajib diisi.' }, { status: 400 });
      }

      const resp = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export_migration', username, password }),
        redirect: 'follow',
      });
      const text = await resp.text();
      try {
        snapshot = JSON.parse(text);
      } catch {
        return NextResponse.json(
          { error: 'Respons GAS bukan JSON valid. Pastikan deploy GAS terbaru (@166) sudah aktif.', preview: text.slice(0, 200) },
          { status: 502 }
        );
      }
      if (!snapshot?.success) {
        return NextResponse.json({ error: snapshot?.error || 'Gagal menarik data dari GAS.' }, { status: 400 });
      }
    }

    const sh = snapshot.sheets || {};
    const flags = snapshot.flags || {};
    const desainMap: Record<string, boolean> = flags.desain || {};
    const cuttingMap: Record<string, boolean> = flags.cutting || {};
    const makloonPartsMap: Record<string, unknown> = flags.makloonParts || {};
    const userPassMap: Record<string, string> = flags.userPassMap || {};

    const stats: Record<string, number> = {};

    // 1. Users
    const usersData = (sh.users || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => {
        const uname = str(r[1]).toLowerCase();
        return {
          id: str(r[0]),
          username: uname,
          passwordHash: str(r[2]),
          loginPwdRef: userPassMap[uname] || null,
          namaLengkap: str(r[3], uname),
          nomorHp: str(r[4], '-'),
          departemen: str(r[5], 'Operasional'),
          role: str(r[6], 'ADMIN').toUpperCase(),
          status: str(r[7], 'Aktif'),
          createdAt: str(r[8]),
          lastLogin: str(r[9], '-'),
        };
      });
    for (const u of usersData) {
      await prisma.user.upsert({
        where: { username: u.username },
        create: u,
        update: {
          passwordHash: u.passwordHash,
          loginPwdRef: u.loginPwdRef ?? undefined,
          namaLengkap: u.namaLengkap,
          nomorHp: u.nomorHp,
          departemen: u.departemen,
          role: u.role,
          status: u.status,
        },
      });
    }
    stats.users = usersData.length;

    // 2. Customers
    const custData = (sh.customers || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        namaPelanggan: str(r[1]),
        nomorWa: str(r[2], '-'),
        platformUtama: str(r[3], 'Shopee'),
        akunToko: str(r[4], '-'),
        alamat: str(r[5], '-'),
        catatan: str(r[6], '-'),
        totalOrder: toInt(r[7], 0),
        createdAt: str(r[8]),
        createdBy: str(r[9]),
      }));
    if (custData.length) {
      await prisma.customer.createMany({ data: custData, skipDuplicates: true });
    }
    stats.customers = custData.length;

    // 3. Orders
    const validOrderIds = new Set<string>();
    const orderNoToId = new Map<string, string>();
    const ordersData = (sh.orders || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => {
        const oid = str(r[0]);
        const noOrd = str(r[1]);
        validOrderIds.add(oid);
        orderNoToId.set(noOrd, oid);
        return {
          id: oid,
          nomorOrder: noOrd,
          tipeOrder: str(r[2], 'Online'),
          tanggalOrder: str(r[3]),
          namaPelanggan: str(r[4], 'Umum'),
          nomorWa: str(r[5], '-'),
          platform: str(r[6], 'Shopee'),
          akunToko: str(r[7], '-'),
          nomorMarketplace: str(r[8], '-'),
          sumberPesanan: str(r[9], '-'),
          jenisPesanan: str(r[10], 'Full Order'),
          totalPcs: toInt(r[11], 1),
          hargaKotor: toNum(r[12], 0),
          diskon: toNum(r[13], 0),
          biayaTambahan: toNum(r[14], 0),
          biayaAdminMarketplace: toNum(r[15], 0),
          totalTagihan: toNum(r[16], 0),
          totalBayar: toNum(r[17], 0),
          sisaTagihan: toNum(r[18], 0),
          statusBayar: str(r[19], 'Belum Bayar'),
          statusOrder: str(r[20], 'Siap Produksi'),
          deadline: str(r[21], '-'),
          catatan: str(r[22], '-'),
          desainSent: !!desainMap[oid],
          cuttingDone: !!cuttingMap[oid],
          makloonPartsJson: makloonPartsMap[oid] ? JSON.stringify(makloonPartsMap[oid]) : null,
          createdAt: str(r[23]),
          createdBy: str(r[24]),
          isDeleted: str(r[25]).toUpperCase() === 'TRUE',
        };
      });
    if (ordersData.length) {
      await prisma.order.createMany({ data: ordersData, skipDuplicates: true });
    }
    stats.orders = ordersData.length;

    const resolveOrderId = (ref: unknown) => {
      const raw = str(ref);
      if (validOrderIds.has(raw)) return raw;
      return orderNoToId.get(raw) || '';
    };

    // 4. OrderItems
    const itemsData = (sh.orderItems || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        orderId: resolveOrderId(r[1]),
        namaModel: str(r[2], 'Jersey Custom'),
        jenisProduk: str(r[3], 'Setelan'),
        bawahanType: str(r[4], 'Celana Pendek'),
        materialKain: str(r[5], '-'),
        modelLengan: str(r[6], 'Pendek'),
        modelKerah: str(r[7], 'V-Neck Kerah Belah'),
        modelBawah: str(r[8], 'Standar'),
        warna: str(r[9], 'Custom'),
        ukuran: str(r[10], 'L (Dewasa)'),
        totalPcs: toInt(r[11], 1),
        hargaSatuan: toNum(r[12], 0),
        subtotal: toNum(r[13], 0),
        fotoDepan: str(r[14]),
        fotoBelakang: str(r[15]),
        fotoKerah: str(r[16]),
        fotoBawah: str(r[17]),
        stageProgress: str(r[18]),
        catatanItem: str(r[19]),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (itemsData.length) {
      await prisma.orderItem.createMany({ data: itemsData, skipDuplicates: true });
    }
    stats.orderItems = itemsData.length;

    // 5. OrderNamesets
    const nsData = (sh.orderNamesets || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        orderId: resolveOrderId(r[1]),
        itemId: str(r[2], '-'),
        namaPemain: str(r[3], '-'),
        nomorPunggung: str(r[4], '-'),
        ukuran: str(r[5], 'L (Dewasa)'),
        keterangan: str(r[6], '-'),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (nsData.length) {
      await prisma.orderNameset.createMany({ data: nsData, skipDuplicates: true });
    }
    stats.orderNamesets = nsData.length;

    // 6. OrderPayments
    const payData = (sh.orderPayments || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        noPayment: str(r[1]),
        orderId: resolveOrderId(r[2]),
        tanggal: str(r[3]),
        tahap: str(r[4], 'DP'),
        metode: str(r[5], 'Transfer'),
        nominal: toNum(r[6], 0),
        buktiUrl: str(r[7], '-'),
        catatan: str(r[8], '-'),
        createdBy: str(r[9]),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (payData.length) {
      await prisma.orderPayment.createMany({ data: payData, skipDuplicates: true });
    }
    stats.orderPayments = payData.length;

    // 7. Sublim, QC, Konveksi, Packing
    const sublimData = (sh.sublim || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        orderId: resolveOrderId(r[1]),
        itemId: str(r[2], '-'),
        status: str(r[3], 'Belum Mulai'),
        operator: str(r[4], '-'),
        mulai: str(r[5], '-'),
        selesai: str(r[6], '-'),
        kendala: str(r[7], '-'),
        updatedAt: str(r[8]),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (sublimData.length) {
      await prisma.productionSublim.createMany({ data: sublimData, skipDuplicates: true });
    }
    stats.sublim = sublimData.length;

    const qcData = (sh.qc || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        orderId: resolveOrderId(r[1]),
        itemId: str(r[2], '-'),
        jmlPeriksa: toInt(r[3], 0),
        jmlReject: toInt(r[4], 0),
        alasanReject: str(r[5], '-'),
        jmlSiapJahit: toInt(r[6], 0),
        petugas: str(r[7], '-'),
        tanggal: str(r[8]),
        catatan: str(r[9], '-'),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (qcData.length) {
      await prisma.productionQC.createMany({ data: qcData, skipDuplicates: true });
    }
    stats.qc = qcData.length;

    const kirimData = (sh.konveksiKirim || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        noSuratJalan: str(r[1]),
        orderId: resolveOrderId(r[2]),
        namaKonveksi: str(r[3]),
        tanggal: str(r[4]),
        jam: str(r[5], '-'),
        model: str(r[6], '-'),
        jmlQc: toInt(r[7], 0),
        jmlKirim: toInt(r[8], 0),
        tarifPcs: toNum(r[9], 0),
        totalEstimasi: toNum(r[10], 0),
        petugas: str(r[11], '-'),
        catatan: str(r[12], '-'),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (kirimData.length) {
      await prisma.konveksiKirim.createMany({ data: kirimData, skipDuplicates: true });
    }
    stats.konveksiKirim = kirimData.length;

    const kembaliData = (sh.konveksiKembali || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        kirimId: str(r[1]),
        orderId: resolveOrderId(r[2]),
        tanggal: str(r[3]),
        jam: str(r[4], '-'),
        jmlKembali: toInt(r[5], 0),
        biayaAktual: toNum(r[6], 0),
        sisaBelum: toInt(r[7], 0),
        penerima: str(r[8], '-'),
        catatan: str(r[9], '-'),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (kembaliData.length) {
      await prisma.konveksiKembali.createMany({ data: kembaliData, skipDuplicates: true });
    }
    stats.konveksiKembali = kembaliData.length;

    const packData = (sh.packing || [])
      .map((r: string[]) => ({
        id: str(r[0]),
        orderId: resolveOrderId(r[1]),
        tglPacking: str(r[2]),
        petugas: str(r[3]),
        namaPenerima: str(r[4]),
        alamat: str(r[5]),
        kurir: str(r[6]),
        noResi: str(r[7]),
        tglKirimCust: str(r[8]),
        status: str(r[9], 'Dikirim'),
        catatan: str(r[10], '-'),
      }))
      .filter((x: { id: string; orderId: string }) => x.id && x.orderId);
    if (packData.length) {
      await prisma.packingPengiriman.createMany({ data: packData, skipDuplicates: true });
    }
    stats.packing = packData.length;

    // 8. Makloon Invoices & Surat Jalan
    const mklInvData = (sh.makloonInvoices || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        noInvoice: str(r[1]),
        tanggal: str(r[2]),
        klien: str(r[3]),
        noWa: str(r[4], '-'),
        layanan: str(r[5], 'Print + Press'),
        itemsJson: str(r[6], '[]'),
        totalMeter: toNum(r[7], 0),
        totalTagihan: toNum(r[8], 0),
        totalBayar: toNum(r[9], 0),
        sisaTagihan: toNum(r[10], 0),
        statusBayar: str(r[11], 'Belum Lunas'),
        metodeBayar: str(r[12], 'Transfer'),
        catatan: str(r[13], '-'),
        createdBy: str(r[14]),
        isDeleted: str(r[15]).toUpperCase() === 'TRUE',
        namaPo: str(r[16], '-'),
      }));
    if (mklInvData.length) {
      await prisma.makloonInvoice.createMany({ data: mklInvData, skipDuplicates: true });
    }
    stats.makloonInvoices = mklInvData.length;

    const mklSjData = (sh.makloonSuratJalan || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        noSuratJalan: str(r[1]),
        tanggal: str(r[2]),
        klien: str(r[3]),
        namaPo: str(r[4], '-'),
        layanan: str(r[5], 'Print + Press'),
        itemsJson: str(r[6], '[]'),
        totalQty: toInt(r[7], 0),
        keterangan: str(r[8], '-'),
        createdBy: str(r[9]),
        isDeleted: str(r[10]).toUpperCase() === 'TRUE',
      }));
    if (mklSjData.length) {
      await prisma.makloonSuratJalan.createMany({ data: mklSjData, skipDuplicates: true });
    }
    stats.makloonSuratJalan = mklSjData.length;

    // 9. Inventory, Suppliers, PO, Finance, Reject, MasterModel, Pricelist
    const invData = (sh.inventory || [])
      .filter((r: string[]) => str(r[0]) && str(r[2]))
      .map((r: string[]) => ({
        id: str(r[0]),
        kode: str(r[1]),
        nama: str(r[2]),
        kategori: str(r[3], 'Bahan'),
        satuan: str(r[4], 'Kg'),
        stok: toNum(r[5], 0),
        hargaBeli: toNum(r[6], 0),
        nilaiPersediaan: toNum(r[7], 0),
        status: str(r[8], 'Aman'),
      }));
    if (invData.length) {
      await prisma.inventoryItem.createMany({ data: invData, skipDuplicates: true });
    }
    stats.inventory = invData.length;

    const biayaData = (sh.biaya || [])
      .filter((r: string[]) => str(r[0]))
      .map((r: string[]) => ({
        id: str(r[0]),
        noTransaksi: str(r[1]),
        tanggal: str(r[2]),
        jenisArus: str(r[3], 'Pengeluaran'),
        kategori: str(r[4], 'Operasional'),
        nominal: toNum(r[5], 0),
        refId: str(r[6], '-'),
        keterangan: str(r[7], '-'),
        createdBy: str(r[8]),
      }));
    if (biayaData.length) {
      await prisma.financeBiaya.createMany({ data: biayaData, skipDuplicates: true });
    }
    stats.biaya = biayaData.length;

    const rejData = (sh.rejectReports || [])
      .filter((r: string[]) => str(r[0]))
      .map((r: string[]) => ({
        id: str(r[0]),
        tanggal: str(r[1]),
        bagian: str(r[2]),
        namaOperator: str(r[3]),
        noOrder: str(r[4], '-'),
        bahan: str(r[5], '-'),
        jumlahLembar: toInt(r[6], 0),
        hargaPerLembar: toNum(r[7], 0),
        totalKerugian: toNum(r[8], 0),
        penyebab: str(r[9], '-'),
        statusTindakan: str(r[10], 'Dicatat'),
        dicatatOleh: str(r[11]),
        isDeleted: str(r[12]).toUpperCase() === 'TRUE',
      }));
    if (rejData.length) {
      await prisma.rejectReport.createMany({ data: rejData, skipDuplicates: true });
    }
    stats.rejectReports = rejData.length;

    const prcData = (sh.pricelist || [])
      .filter((r: string[]) => str(r[0]) && str(r[2]))
      .map((r: string[]) => ({
        id: str(r[0]),
        tipeOrder: str(r[1], 'Online'),
        namaModel: str(r[2]),
        bahan: str(r[3], '-'),
        ukuran: str(r[4], 'Semua'),
        harga: toNum(r[5], 0),
        catatan: str(r[6], '-'),
      }));
    if (prcData.length) {
      await prisma.pricelistRule.createMany({ data: prcData, skipDuplicates: true });
    }
    stats.pricelist = prcData.length;

    const mdlData = (sh.masterModels || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        namaModel: str(r[1]),
        kategori: str(r[3], 'Jersey'),
        isActive: str(r[4], 'Aktif') !== 'Nonaktif',
      }));
    if (mdlData.length) {
      await prisma.masterModel.createMany({ data: mdlData, skipDuplicates: true });
    }
    stats.masterModels = mdlData.length;

    return NextResponse.json({ success: true, exportedAt: snapshot.exportedAt, stats });
  } catch (err) {
    console.error('Migration error:', err);
    return NextResponse.json({ error: (err as Error).message || 'Gagal menjalankan migrasi.' }, { status: 500 });
  }
}
