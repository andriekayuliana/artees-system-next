import { prisma } from '@/lib/prisma';

export type BrandDnaConfig = {
  retailBrandName: string;
  retailPositioning: string;
  retailHeroProducts: string;
  retailKeyMaterials: string;
  retailAudience: string;
  retailPriceRange: string;
  b2bBrandName: string;
  b2bServices: string;
  b2bKeyMaterials: string;
  b2bAudience: string;
  toneOfVoice: string;
  extraNotes: string;
  updatedAt?: string;
};

export type ChecklistTaskItem = {
  id: string;
  title: string;
  category: 'Shopee' | 'TikTok' | 'Konten' | 'B2B ARTEES' | 'Margin';
  done: boolean;
};

export const DEFAULT_BRAND_DNA: BrandDnaConfig = {
  retailBrandName: 'Riseon Sportswear (Riseon)',
  retailPositioning:
    'Brand retail activewear & sport performance di Shopee & TikTok (Running, Gym, Training, Padel) dengan tampilan modern, ringan, breathable, dan ramah pengguna aktif/hijab.',
  retailHeroProducts:
    'Riseon TurtleNeck Fullprint Cewe (best-seller #1 hijab-friendly lengan panjang), Riseon Oneck Fullprint Cewe, Riseon Men Oneck, seri motif Garuda Heritage, serta atasan lari/gym beraksen reflective.',
  retailKeyMaterials:
    'R-Flow (quick-dry, ringan, cepat kering menyerap keringat, adem tidak lengket), tinta sublim warna tajam tahan cuci.',
  retailAudience:
    'Pelari (runners), member gym/pilates/padel, perempuan berhijab yang butuh activewear adem menutup leher/lengan, dan pembeli streetwear sport pria.',
  retailPriceRange: 'Menyesuaikan katalog aktif Shopee & TikTok Riseon (cek Margin & BEP ROAS sebelum promo/diskon).',
  b2bBrandName: 'ARTEES',
  b2bServices:
    'Jasa Makloon Sublim Printing Full Order (sampai jadi setelan/atasan/celana), Makloon Print + Press, Print Saja, serta Pecah Pola / Aplikasi (panel aksesoris jersey).',
  b2bKeyMaterials:
    'Milano (termasuk Milano Dryfit Premium 160gsm), Active Air, Polymesh, Topo Embosh, dan PE Soft.',
  b2bAudience:
    'Brand owner apparel/jersey, konveksi partner makloon, reseller jersey, tim futsal/sepak bola/komunitas lari, dan event kantor.',
  toneOfVoice:
    'Untuk Riseon: energik, sporty, modern, relatable & fokus solusi nyaman berkeringat. Untuk ARTEES B2B: rapi, profesional, tepat deadline, dan mengerti teknis konveksi.',
  extraNotes:
    'Fokus utama saat ini: mendongkrak order Shopee & TikTok Riseon sekaligus menjaga arus order makloon & full order ARTEES tetap stabil.',
};

export const DEFAULT_WEEKLY_CHECKLIST: ChecklistTaskItem[] = [
  {
    id: 'chk-1',
    title: 'Upload 1 video pendek demo bahan R-Flow Riseon TurtleNeck Cewe (tes siram air / quick-dry + angle hijab-friendly) dengan hook 3 detik',
    category: 'TikTok',
    done: false,
  },
  {
    id: 'chk-2',
    title: 'Audit 3 produk Shopee Riseon dengan Views terendah: perbaiki judul SEO (kata kunci lari/gym/padel + quick-dry + hijab) & thumbnail utama',
    category: 'Shopee',
    done: false,
  },
  {
    id: 'chk-3',
    title: 'Jadwalkan sesi Live Selling minimal 60 menit dengan pin keranjang kuning produk hero + flash voucher terbatas',
    category: 'Konten',
    done: false,
  },
  {
    id: 'chk-4',
    title: 'Cek ulang harga net setelah diskon & biaya admin marketplace di Kalkulator ROAS sebelum naikkan budget iklan',
    category: 'Margin',
    done: false,
  },
  {
    id: 'chk-5',
    title: 'Follow-up minimal 5 pelanggan/konveksi lama untuk penawaran Makloon Sublim / Print+Press & Full Order ARTEES',
    category: 'B2B ARTEES',
    done: false,
  },
];

const KEY_BRAND_DNA = 'AI_BRAND_DNA';
const KEY_CHECKLIST = 'AI_WEEKLY_CHECKLIST';

export async function getBrandDnaConfig(): Promise<BrandDnaConfig> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY_BRAND_DNA } });
    if (!row?.value) return { ...DEFAULT_BRAND_DNA };
    const parsed = JSON.parse(row.value);
    return { ...DEFAULT_BRAND_DNA, ...parsed };
  } catch {
    return { ...DEFAULT_BRAND_DNA };
  }
}

export async function saveBrandDnaConfig(input: Partial<BrandDnaConfig>): Promise<BrandDnaConfig> {
  const current = await getBrandDnaConfig();
  const clean: BrandDnaConfig = {
    retailBrandName: String(input.retailBrandName ?? current.retailBrandName).slice(0, 200),
    retailPositioning: String(input.retailPositioning ?? current.retailPositioning).slice(0, 800),
    retailHeroProducts: String(input.retailHeroProducts ?? current.retailHeroProducts).slice(0, 800),
    retailKeyMaterials: String(input.retailKeyMaterials ?? current.retailKeyMaterials).slice(0, 600),
    retailAudience: String(input.retailAudience ?? current.retailAudience).slice(0, 600),
    retailPriceRange: String(input.retailPriceRange ?? current.retailPriceRange).slice(0, 400),
    b2bBrandName: String(input.b2bBrandName ?? current.b2bBrandName).slice(0, 200),
    b2bServices: String(input.b2bServices ?? current.b2bServices).slice(0, 800),
    b2bKeyMaterials: String(input.b2bKeyMaterials ?? current.b2bKeyMaterials).slice(0, 600),
    b2bAudience: String(input.b2bAudience ?? current.b2bAudience).slice(0, 600),
    toneOfVoice: String(input.toneOfVoice ?? current.toneOfVoice).slice(0, 500),
    extraNotes: String(input.extraNotes ?? current.extraNotes).slice(0, 800),
    updatedAt: new Date().toISOString(),
  };

  await prisma.appSetting.upsert({
    where: { key: KEY_BRAND_DNA },
    update: { value: JSON.stringify(clean) },
    create: { key: KEY_BRAND_DNA, value: JSON.stringify(clean) },
  });
  return clean;
}

export async function getWeeklyChecklist(): Promise<ChecklistTaskItem[]> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY_CHECKLIST } });
    if (!row?.value) return DEFAULT_WEEKLY_CHECKLIST.map((x) => ({ ...x }));
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_WEEKLY_CHECKLIST.map((x) => ({ ...x }));
    }
    return parsed.slice(0, 30);
  } catch {
    return DEFAULT_WEEKLY_CHECKLIST.map((x) => ({ ...x }));
  }
}

export async function saveWeeklyChecklist(items: ChecklistTaskItem[]): Promise<ChecklistTaskItem[]> {
  const safeList: ChecklistTaskItem[] = (Array.isArray(items) ? items : [])
    .slice(0, 30)
    .map((it, idx) => ({
      id: String(it.id || `chk-${Date.now()}-${idx}`).slice(0, 64),
      title: String(it.title || '').trim().slice(0, 320),
      category: (['Shopee', 'TikTok', 'Konten', 'B2B ARTEES', 'Margin'].includes(it.category)
        ? it.category
        : 'Konten') as ChecklistTaskItem['category'],
      done: Boolean(it.done),
    }))
    .filter((it) => it.title.length > 0);

  await prisma.appSetting.upsert({
    where: { key: KEY_CHECKLIST },
    update: { value: JSON.stringify(safeList) },
    create: { key: KEY_CHECKLIST, value: JSON.stringify(safeList) },
  });
  return safeList;
}

export function buildMarketingPlaybookPrompt(dna: BrandDnaConfig): string {
  return `
DUAL BRAND DNA (WAJIB DIPAKAI DALAM ANALISA & COPYWRITING):
1. BRAND RETAIL E-COMMERCE (${dna.retailBrandName}):
   - Positioning: ${dna.retailPositioning}
   - Produk Hero: ${dna.retailHeroProducts}
   - Material Signature: ${dna.retailKeyMaterials}
   - Target Pembeli: ${dna.retailAudience}
   - Catatan Harga: ${dna.retailPriceRange}
2. BRAND PABRIK & JASA B2B (${dna.b2bBrandName}):
   - Layanan Utama: ${dna.b2bServices}
   - Pilihan Kain: ${dna.b2bKeyMaterials}
   - Target Klien: ${dna.b2bAudience}
- Gaya Bahasa: ${dna.toneOfVoice}
- Fokus Saat Ini: ${dna.extraNotes}

FRAMEWORK MARKETING E-COMMERCE INDONESIA & KONVEKSI JERSEY:
1. DIAGNOSA 3 CORONG FUNNEL MARKETPLACE (Shopee & TikTok Shop):
   - Tahap 1 — Traffic/Views Turun -> Perbaiki Thumbnail (kontras, manfaat jelas, badge R-Flow/Hijab-Friendly/Quick-Dry), Hook 3 detik awal video, kata kunci Judul SEO Shopee, dan konsistensi jam Live.
   - Tahap 2 — Views Ada tapi Klik/CTR Rendah (<1.5%-2%) -> Foto utama kurang menggugah, judul tidak cocok intent pencarian, harga coret kurang menarik.
   - Tahap 3 — Klik Ramai tapi Checkout/CVR Rendah (<1.5%-2%) -> Perjelas Size Chart + tinggi/berat badan model, tampilkan video/foto pemakaian nyata, pasang Voucher Ikuti Toko / Gratis Ongkir / Bundling hemat 2 pcs, tambah review real.
   - Tahap 4 — Checkout Ada tapi Profit Tipis -> Cek rasio potongan biayaAdminMarketplace + diskon + iklan vs HPP; pakai strategi Product Ladder (produk entry penarik traffic vs bundling/setelan/custom untuk margin utama).
2. STRUKTUR KONTEN SHORT-VIDEO FYP (15-45 DETIK):
   - 0-3 Detik (Pattern Interrupt Hook): Masalah nyata audiens (misal "Olahraga pakai baju biasa lengket keringat & gerah?" / "Cari jersey olahraga cewek yang nutup leher & tetap adem buat lari/padel?").
   - 3-15 Detik (Visual Proof): Demo fisik bahan R-Flow (tarik elastis, tiup tembus angin, tes tetes air cepat menyebar/kering, tes pantulan cahaya reflective) atau hasil printing sublim tajam ARTEES.
   - 15-30 Detik (Desire + Social Proof): Fit di badan saat lari/gym/padel, pilihan motif/ukuran.
   - 30-45 Detik (CTA Jelas): Arahkan spesifik ke keranjang kuning / etalase / voucher Live.
3. STRUKTUR LIVE SELLING TIKTOK & SHOPEE:
   - Rotasi tiap 10-15 menit: Hook pemancing komen (tanya tinggi/berat badan untuk rekomendasi size) -> Demo dekat tekstur kain & jahitan -> Pin produk hero + dorong urgency voucher terbatas -> Closing arahkan checkout sekarang.
4. STRATEGI AFFILIATE & B2B REPEAT ORDER:
   - Shopee/TikTok Affiliate: Rekrut mikro-kreator niche lari, gym, padel, dan hijab-sport dengan komisi menarik di produk hero (TurtleNeck/Oneck R-Flow) + kirim sample terseleksi agar biaya promosi baru dibayar saat terjual.
   - B2B ARTEES: Bidik brand sportswear pemula & konveksi butuh Makloon Print+Press / Full Order dengan penawaran keunggulan konsistensi warna sublim & presisi pecah pola aplikasi.

ATURAN PENYAMPAIAN:
- Jawab langsung, taktis, terstruktur, pakai poin-poin aksi konkret yang bisa langsung dikerjakan hari ini.
- Jangan mengarang angka penjualan atau biaya iklan yang tidak ada di data database / input / screenshot user.
`.trim();
}
