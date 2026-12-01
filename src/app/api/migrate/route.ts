import { NextResponse } from 'next/server';
import { getCurrentUser, ROLES } from '@/lib/auth';
import { verifyGasToken, bumpSyncDomains } from '@/lib/gas-rpc/context';
import { prisma } from '@/lib/prisma';

export const maxDuration = 60;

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
    const authHeader = req.headers.get('authorization') || '';
    const bearerTok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const me = (await getCurrentUser()) || (bearerTok ? await verifyGasToken(bearerTok) : null);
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

    const LEGACY_DELETED_PRC_IDS = new Set(['PRC-001', 'PRC-002', 'PRC-003', 'PRC-004', 'PRC-005', 'PRC-006']);
    const existingPrcDeleted = await prisma.pricelistRule.findMany({
      where: { id: { in: Array.from(LEGACY_DELETED_PRC_IDS) }, catatan: 'Dihapus' },
      select: { id: true },
    });
    const skipPrcIds = new Set(existingPrcDeleted.map((x) => x.id));

    const prcData = (sh.pricelist || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]) && !skipPrcIds.has(str(r[0])))
      .map((r: string[]) => ({
        id: str(r[0]),
        tipeOrder: 'Online',
        namaModel: str(r[1]),
        bahan: str(r[2], 'Semua Bahan'),
        ukuran: str(r[3], 'Semua Standar (XS-L)'),
        harga: toNum(r[4], 0),
        catatan: str(r[5], 'Aktif'),
      }));
    if (prcData.length) {
      for (const pr of prcData) {
        await prisma.pricelistRule.upsert({
          where: { id: pr.id },
          create: pr,
          update: {
            namaModel: pr.namaModel,
            bahan: pr.bahan,
            ukuran: pr.ukuran,
            harga: pr.harga,
            catatan: pr.catatan,
          },
        });
      }
    }
    stats.pricelist = prcData.length;

    const LEGACY_DELETED_MDL_IDS = new Set(['MDL-001', 'MDL-002', 'MDL-003', 'MDL-004', 'MDL-005']);
    const existingMdlDeleted = await prisma.masterModel.findMany({
      where: { id: { in: Array.from(LEGACY_DELETED_MDL_IDS) }, isActive: false },
      select: { id: true },
    });
    const skipMdlIds = new Set(existingMdlDeleted.map((x) => x.id));

    const mdlData = (sh.masterModels || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]) && !skipMdlIds.has(str(r[0])))
      .map((r: string[]) => {
        const st = str(r[4], 'Aktif');
        return {
          id: str(r[0]),
          namaModel: str(r[1]),
          tarifJahit: toNum(r[2], 0),
          catatan: str(r[3], '-'),
          kategori: 'Jersey',
          isActive: st !== 'Nonaktif' && st !== 'Dihapus',
        };
      });
    if (mdlData.length) {
      for (const md of mdlData) {
        await prisma.masterModel.upsert({
          where: { id: md.id },
          create: md,
          update: {
            namaModel: md.namaModel,
            tarifJahit: md.tarifJahit,
            catatan: md.catatan,
            isActive: md.isActive,
          },
        });
      }
    }
    stats.masterModels = mdlData.length;

    // 10. Inventory Mutasi, Suppliers, Purchasing PO & Items, HPP
    const mutData = (sh.inventoryMutasi || [])
      .filter((r: string[]) => str(r[0]) && str(r[2]))
      .map((r: string[]) => ({
        id: str(r[0]),
        tanggal: str(r[1]),
        barangId: str(r[2]),
        jenis: str(r[3], 'Keluar'),
        jumlah: toNum(r[4], 0),
        satuan: str(r[5], 'Kg'),
        refTransaksi: str(r[6], '-'),
        operator: str(r[7], '-'),
        catatan: str(r[8], '-'),
      }));
    if (mutData.length) {
      await prisma.inventoryMutasi.createMany({ data: mutData, skipDuplicates: true });
    }
    stats.inventoryMutasi = mutData.length;

    const supData = (sh.suppliers || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        namaToko: str(r[1]),
        kontak: str(r[2], '-'),
        noWa: str(r[3], '-'),
        alamat: str(r[4], '-'),
        jenisBarang: str(r[5], '-'),
        catatan: str(r[6], '-'),
        status: str(r[7], 'Aktif'),
      }));
    if (supData.length) {
      await prisma.supplier.createMany({ data: supData, skipDuplicates: true });
    }
    stats.suppliers = supData.length;

    const poData = (sh.purchasingPo || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        noPo: str(r[1]),
        tanggal: str(r[2]),
        supplierId: str(r[3], 'Supplier'),
        totalNilai: toNum(r[4], 0),
        metodeBayar: str(r[5], 'Transfer'),
        jatuhTempo: str(r[6], '-'),
        statusBayar: str(r[7], 'Belum Lunas'),
        statusTerima: str(r[8], 'Menunggu'),
        tglTerima: str(r[9], '-'),
        penerima: str(r[10], '-'),
        catatan: str(r[11], '-'),
      }));
    if (poData.length) {
      await prisma.purchasingPO.createMany({ data: poData, skipDuplicates: true });
    }
    stats.purchasingPo = poData.length;

    const poItemsData = (sh.purchasingItems || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        poId: str(r[1]),
        barangId: str(r[2]),
        jumlah: toNum(r[3], 0),
        satuan: str(r[4], 'Pcs'),
        hargaSatuan: toNum(r[5], 0),
        subtotal: toNum(r[6], 0),
      }));
    if (poItemsData.length) {
      await prisma.purchasingItem.createMany({ data: poItemsData, skipDuplicates: true });
    }
    stats.purchasingItems = poItemsData.length;

    const hppData = (sh.hpp || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        namaModel: str(r[1]),
        nilaiHpp: toNum(r[2], 0),
        tglBerlaku: str(r[3]),
        diaturOleh: str(r[4], 'Owner'),
        catatan: str(r[5], '-'),
      }));
    if (hppData.length) {
      await prisma.financeHPP.createMany({ data: hppData, skipDuplicates: true });
    }
    stats.hpp = hppData.length;

    // 11. HRD: Karyawan (DataKaryawan & KaryawanMaster), Absensi, Lembur, Kasbon, SlipGaji, Cicilan, ReturStock
    const kryMasterData = (sh.karyawan || [])
      .filter((r: string[]) => str(r[0]) && str(r[2] || r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        userIdRef: str(r[1], '-'),
        nama: str(r[2] || r[1]),
        noHp: str(r[3], '-'),
        jabatan: str(r[4], '-'),
        departemen: str(r[5], '-'),
        tglMasuk: str(r[6]),
        jenis: str(r[7], 'Tetap'),
        periodeGaji: str(r[8], 'Bulanan'),
        gajiPokok: toNum(r[9], 0),
        tarifLembur: toNum(r[10], 0),
        status: str(r[11], 'Aktif'),
        isDeleted: false,
      }));
    if (kryMasterData.length) {
      await prisma.karyawan.createMany({ data: kryMasterData, skipDuplicates: true });
    }

    const krySheetData = (sh.karyawanData || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        nama: str(r[1]),
        departemen: str(r[2], '-'),
        jabatan: str(r[2], '-'),
        jenisKelamin: str(r[3], 'Laki-laki'),
        jenis: str(r[4], 'Tetap'),
        noHp: str(r[5], '-'),
        periodeGaji: str(r[6], 'Bulanan'),
        gajiPokok: toNum(r[7], 0),
        uangMakan: toNum(r[8], 0),
        status: str(r[9], 'Aktif'),
        isDeleted: str(r[10]).toUpperCase() === 'TRUE',
      }));
    for (const k of krySheetData) {
      await prisma.karyawan.upsert({
        where: { id: k.id },
        create: k,
        update: k,
      });
    }
    stats.karyawan = krySheetData.length || kryMasterData.length;

    const slipData = (sh.slipGaji || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        noSlip: str(r[1]),
        karyawanId: str(r[2]),
        namaKaryawan: str(r[3]),
        bagian: str(r[4], '-'),
        jenisKelamin: str(r[5], 'L'),
        statusKaryawan: str(r[6], 'Tetap'),
        siklusGaji: str(r[7], 'Mingguan'),
        tglMulai: str(r[8]),
        tglSelesai: str(r[9]),
        hariKerja: toNum(r[10], 0),
        gajiPokok: toNum(r[11], 0),
        jamLembur: toNum(r[12], 0),
        nominalLembur: toNum(r[13], 0),
        bonus: toNum(r[14], 0),
        hariIzin: toNum(r[15], 0),
        potIzin: toNum(r[16], 0),
        potKasbon: toNum(r[17], 0),
        potCicilan: toNum(r[18], 0),
        potLain: toNum(r[19], 0),
        totalDiterima: toNum(r[20], 0),
        uangMakan: toNum(r[21], 0),
        totalPendapatan: toNum(r[22], 0),
        statusBayar: str(r[23], 'Draft'),
        catatan: str(r[24], '-'),
        createdBy: str(r[25], '-'),
        isDeleted: str(r[26]).toUpperCase() === 'TRUE',
      }));
    if (slipData.length) {
      await prisma.slipGaji.createMany({ data: slipData, skipDuplicates: true });
    }
    stats.slipGaji = slipData.length;

    const cicData = (sh.cicilan || [])
      .filter((r: string[]) => str(r[0]) && str(r[2]))
      .map((r: string[]) => ({
        id: str(r[0]),
        tanggal: str(r[1]),
        karyawanId: str(r[2]),
        namaKaryawan: str(r[3]),
        namaBarang: str(r[4]),
        hargaTotal: toNum(r[5], 0),
        dpAwal: toNum(r[6], 0),
        tenor: toInt(r[7], 1),
        cicilanPerGajian: toNum(r[8], 0),
        terbayarKali: toInt(r[9], 0),
        sisaHutang: toNum(r[10], 0),
        status: str(r[11], 'Berjalan'),
        catatan: str(r[12], '-'),
        isDeleted: str(r[13]).toUpperCase() === 'TRUE',
      }));
    if (cicData.length) {
      await prisma.cicilanKaryawan.createMany({ data: cicData, skipDuplicates: true });
    }
    stats.cicilan = cicData.length;

    const retData = (sh.returStock || [])
      .filter((r: string[]) => str(r[0]) && str(r[2]))
      .map((r: string[]) => ({
        id: str(r[0]),
        tanggalRetur: str(r[1]),
        orderId: resolveOrderId(r[2]) || str(r[2]),
        noOrder: str(r[3]),
        pelanggan: str(r[4]),
        namaModel: str(r[5]),
        bahan: str(r[6], '-'),
        ukuran: str(r[7], '-'),
        qtyAwal: toInt(r[8], 1),
        qtySisa: toInt(r[9], 1),
        hargaEst: toNum(r[10], 0),
        alasanRetur: str(r[11], '-'),
        status: str(r[12], 'Siap Jual'),
        hargaJualUlang: toNum(r[13], 0),
        tglTerjual: str(r[14], '-'),
        catatan: str(r[15], '-'),
        isDeleted: str(r[16]).toUpperCase() === 'TRUE',
        fotoDepan: str(r[17], ''),
      }));
    if (retData.length) {
      await prisma.returStock.createMany({ data: retData, skipDuplicates: true });
    }
    stats.returStock = retData.length;

    const absData = (sh.absensi || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        karyawanId: str(r[1]),
        tanggal: str(r[2]),
        jamMasuk: str(r[3], '-'),
        jamPulang: str(r[4], '-'),
        status: str(r[5], 'Hadir'),
        menitTelat: toInt(r[6], 0),
        keterangan: str(r[7], '-'),
        dikoreksiOleh: str(r[8], '-'),
        alasanKoreksi: str(r[9], '-'),
      }));
    if (absData.length) {
      await prisma.absensi.createMany({ data: absData, skipDuplicates: true });
    }
    stats.absensi = absData.length;

    const lemData = (sh.lembur || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        karyawanId: str(r[1]),
        tanggal: str(r[2]),
        jmlJam: toNum(r[3], 0),
        tarifSnap: toNum(r[4], 0),
        totalNominal: toNum(r[5], 0),
        instruksi: str(r[6], '-'),
        statusBayar: str(r[7], 'Belum Dibayar'),
      }));
    if (lemData.length) {
      await prisma.lembur.createMany({ data: lemData, skipDuplicates: true });
    }
    stats.lembur = lemData.length;

    const kasData = (sh.kasbon || [])
      .filter((r: string[]) => str(r[0]) && str(r[1]))
      .map((r: string[]) => ({
        id: str(r[0]),
        karyawanId: str(r[1]),
        tanggal: str(r[2]),
        nominal: toNum(r[3], 0),
        alasan: str(r[4], '-'),
        persetujuan: str(r[5], 'Menunggu'),
        statusLunas: str(r[6], 'Belum Lunas'),
        sisa: toNum(r[7], 0),
      }));
    if (kasData.length) {
      await prisma.kasbon.createMany({ data: kasData, skipDuplicates: true });
    }
    stats.kasbon = kasData.length;

    const logData = (sh.activityLogs || [])
      .filter((r: string[]) => str(r[0]) && str(r[4]))
      .map((r: string[]) => ({
        id: str(r[0]),
        waktu: str(r[1]),
        userId: str(r[2], '-'),
        username: str(r[3], '-'),
        aktivitas: str(r[4]),
        modul: str(r[5], '-'),
        refId: str(r[6], '-'),
        nilaiSebelum: str(r[7], '-'),
        nilaiSesudah: str(r[8], '-'),
        alasan: str(r[9], '-'),
      }));
    if (logData.length) {
      await prisma.activityLog.createMany({ data: logData, skipDuplicates: true });
    }
    stats.activityLogs = logData.length;

    // 12. Branding Logo & Worksheet Flags into AppSetting
    if (flags.appLogoUrl) {
      await prisma.appSetting.upsert({
        where: { key: 'APP_LOGO_URL' },
        create: { key: 'APP_LOGO_URL', value: str(flags.appLogoUrl) },
        update: { value: str(flags.appLogoUrl) },
      });
    }
    if (flags.brandLogoDataUri && str(flags.brandLogoDataUri).startsWith('data:image/')) {
      await prisma.appSetting.upsert({
        where: { key: 'BRAND_LOGO_DATA_URI' },
        create: { key: 'BRAND_LOGO_DATA_URI', value: str(flags.brandLogoDataUri) },
        update: { value: str(flags.brandLogoDataUri) },
      });
    }
    await prisma.appSetting.upsert({
      where: { key: 'WORKSHEET_DESAIN_FLAGS_JSON' },
      create: { key: 'WORKSHEET_DESAIN_FLAGS_JSON', value: JSON.stringify(desainMap) },
      update: { value: JSON.stringify(desainMap) },
    });
    await prisma.appSetting.upsert({
      where: { key: 'WORKSHEET_CUTTING_FLAGS_JSON' },
      create: { key: 'WORKSHEET_CUTTING_FLAGS_JSON', value: JSON.stringify(cuttingMap) },
      update: { value: JSON.stringify(cuttingMap) },
    });
    await prisma.appSetting.upsert({
      where: { key: 'WORKSHEET_MAKLOON_PARTS_JSON' },
      create: { key: 'WORKSHEET_MAKLOON_PARTS_JSON', value: JSON.stringify(makloonPartsMap) },
      update: { value: JSON.stringify(makloonPartsMap) },
    });

    await bumpSyncDomains(['stage', 'order', 'finance', 'inventory', 'hrd', 'master', 'dashboard', 'customers']);
    return NextResponse.json({ success: true, exportedAt: snapshot.exportedAt, stats });
  } catch (err) {
    console.error('Migration error:', err);
    return NextResponse.json({ error: (err as Error).message || 'Gagal menjalankan migrasi.' }, { status: 500 });
  }
}
