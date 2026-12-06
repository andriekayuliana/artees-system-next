// Grounded ARTEES Web App System Guide & SOP Knowledge Base
// Strictly reflects actual ARTEES menus, role locks, and production flows.

export type GuideEntry = {
  tabId: string;
  title: string;
  ownerOnly?: boolean;
  summary: string;
  steps: string[];
  commonGotchas: string[];
};

const SYSTEM_GUIDES: GuideEntry[] = [
  {
    tabId: 'dashboard',
    title: 'Dashboard & Ringkasan Bisnis',
    summary: 'Pusat pantauan ringkas pesanan aktif, omzet/tagihan (khusus Owner/Admin), dan deadline terdekat.',
    steps: [
      'Gunakan filter periode/pencarian cepat di header atas (kotak "Cari No. Order / Pelanggan") lalu tekan Enter.',
      'Klik tombol "AI Copilot" di pojok kanan atas bila ingin menanyakan status order atau panduan menu aktif.',
    ],
    commonGotchas: [
      'Jika data belum terasa terbaru setelah tim lain menginput, tunggu sinkronisasi realtime atau klik Refresh halaman.',
    ],
  },
  {
    tabId: 'orderOnline',
    title: 'Order Online (Marketplace: Shopee / TikTok)',
    summary: 'Mencatat pesanan masuk dari Shopee, TikTok Shop, atau marketplace lain beserta potongan biaya admin marketplace.',
    steps: [
      'Klik "+ Input Order Baru", isi Tanggal Order, Platform (Shopee / TikTok Shop), Akun Toko, No. Pesanan Marketplace, dan Nama Pelanggan.',
      'Pilih Model Jersey, Bahan Kain, Ukuran, dan Qty. Jika barang diambil dari stok jadi, aktifkan pilihan "Stok Jersey Ready" dan pilih stok yang tersedia.',
      'Isi Biaya Admin Marketplace & Diskon agar tagihan bersih dan status bayar tercatat akurat.',
      'Klik Simpan — order otomatis masuk ke alur Produksi / Lembar Kerja.',
    ],
    commonGotchas: [
      'Jika order memakai "Stok Jersey Ready", sistem otomatis menandai tahap DESAIN, SUBLIM, dan QC sudah selesai (Ready Stock) sehingga di kartu produksi langsung siap ke tahap KIRIM/Packing.',
      'Jangan lupa isi Nomor Pesanan Marketplace agar mudah dicari CS & disinkronkan saat packing.',
    ],
  },
  {
    tabId: 'orderOffline',
    title: 'Order Offline / Direct / Reseller',
    summary: 'Mencatat PO tim, komunitas, pelanggan langsung, maupun reseller termasuk pembayaran DP dan pelunasan.',
    steps: [
      'Klik "+ Input Order Baru", pilih Sumber/Platform (Direct atau Reseller Direct), lalu isi Nama Pelanggan, Nomor WA, dan Target Deadline.',
      'Tambahkan rincian item (Model, Kain, Lengan, Kerah, Ukuran, Qty) dan daftar Nameset jika ada.',
      'Catat DP / Pembayaran melalui tombol Bayar pada daftar order jika pelanggan sudah transfer.',
    ],
    commonGotchas: [
      'Untuk order custom PO dengan nameset banyak, pastikan catatan size dan nama punggung diperiksa sebelum menekan simpan.',
      'Pelunasan sisa tagihan dicatat lewat aksi "Bayar / Riwayat Bayar" pada baris order, bukan membuat order baru.',
    ],
  },
  {
    tabId: 'orderMakloon',
    title: 'Order Makloon (Sublim: Print & Press) & Surat Jalan Makloon',
    summary: 'Mengelola order jasa makloon sublim (Print Saja / Print + Press) dari klien B2B maupun penerbitan Surat Jalan Makloon.',
    steps: [
      'Di tab Order Makloon, klik "+ Input Order Makloon" untuk mencatat PO klien, jenis item (Setelan / Atasan Saja / Celana Saja / Aplikasi (Pecah Pola)), bahan, ukuran, qty, dan komponen makloon.',
      'Untuk mengirim hasil print/press ke klien, buka sub-tab/tombol "Surat Jalan Makloon" → klik "+ Buat Surat Jalan Makloon".',
      'Pilih Order Makloon di kotak "Tarik Otomatis dari Order Makloon" atau isi manual Klien, Layanan (Print + Press / Print Saja), dan daftar item (termasuk opsi "Aplikasi (Pecah Pola)" untuk panel aksesoris jersey).',
      'Klik "Terbitkan Surat Jalan Makloon", lalu klik "Cetak SJ" untuk mencetak PDF.',
    ],
    commonGotchas: [
      'Surat Jalan Makloon TERPISAH dari Surat Jalan Konveksi — jangan tertukar saat mencetak bukti serah terima ke klien makloon.',
      'Jika opsi baru tidak muncul setelah sistem update, tekan Ctrl+Shift+R atau klik banner Update Sistem di atas layar.',
    ],
  },
  {
    tabId: 'worksheet',
    title: 'Lembar Kerja Produksi (Floor Cards)',
    summary: 'Papan pantau progres tiap tahap produksi: DESAIN OK, SUBLIM, CUTTING, QC, dan KIRIM.',
    steps: [
      'Gunakan filter status atau pencarian untuk menemukan No. Order atau Nama Pelanggan.',
      'Setiap kartu menampilkan gambar mockup, ukuran, deadline, catatan baju, dan tombol stage (DESAIN, SUBLIM, QC, KIRIM).',
    ],
    commonGotchas: [
      'ATURAN HAK AKSES TOMBOL: Akun ADMIN / ADMIN_ORDER hanya diizinkan menekan tombol "KIRIM". Tombol "DESAIN OK", "SUBLIM", "QC", dan "CUTTING" dikunci khusus untuk role produksi terkait (atau otomatis menyala jika item berasal dari Stok Jersey Ready). Ini memang aturan sistem agar progres workshop tidak salah tekan.',
    ],
  },
  {
    tabId: 'suratJalan',
    title: 'Surat Jalan Konveksi & Invoice Jahit',
    summary: 'Mengirim barang setengah jadi ke penjahit/konveksi, menerima kembali hasil jahit, dan membuat tagihan ongkos jahit.',
    steps: [
      'Pilih penjahit/konveksi tujuan lalu centang/masukkan item order yang dikirim.',
      'Simpan Surat Jalan Konveksi untuk mencetak katalog gambar & rincian ukuran.',
      'Saat jahitan kembali, catat melalui penerimaan/kembali konveksi agar status order lanjut ke packing.',
    ],
    commonGotchas: [
      'Untuk klien jasa sublim/press (Makloon), gunakan menu Surat Jalan Makloon di Order Makloon, bukan Surat Jalan Konveksi.',
    ],
  },
  {
    tabId: 'cutting',
    title: 'Cutting Bahan & Stok Kain (Kg)',
    summary: 'Mencatat pemakaian kain fisik (Kg) per order atau batch cutting.',
    steps: [
      'Pilih order dan jenis kain dari daftar inventory kain.',
      'Input berat kain keluar (Kg) lalu simpan agar stok gudang otomatis berkurang.',
    ],
    commonGotchas: [
      'Pastikan satuan yang diinput sesuai (Kg) dengan master stok kain agar perhitungan stok tidak minus.',
    ],
  },
  {
    tabId: 'inventory',
    title: 'Stok & Inventaris (Bahan Baku, Ready Stock & Retur)',
    summary: 'Mengelola stok kain, aksesoris, Stok Jersey Ready (siap kirim), dan Stok Retur untuk dijual ulang.',
    steps: [
      'Cek tab Stok Bahan untuk memantau jumlah tersisa dan stok menipis.',
      'Gunakan fitur Stok Jersey Ready / Retur untuk menambah stok jadi atau memproses barang retur menjadi layak jual kembali.',
    ],
    commonGotchas: [
      'Jika stok Ready Stock habis, opsi tidak bisa dipilih di form Order sampai stok ditambahkan lagi.',
    ],
  },
  {
    tabId: 'purchasing',
    title: 'Purchasing & PO Supplier',
    summary: 'Membuat PO pembelian bahan baku/tinta/kertas sublim ke supplier dan mencatat penerimaan barang.',
    steps: [
      'Pilih Supplier dan item yang dibeli beserta harga dan qty.',
      'Catat penerimaan barang dan status pembayaran PO ke supplier.',
    ],
    commonGotchas: [
      'Pastikan status penerimaan dikonfirmasi supaya stok di menu Stok & Inventaris bertambah.',
    ],
  },
  {
    tabId: 'customers',
    title: 'Data Pelanggan (CRM & Repeat Order)',
    summary: 'Daftar pelanggan direct/reseller beserta riwayat jumlah order untuk follow-up repeat order.',
    steps: [
      'Tambah atau cari pelanggan berdasarkan nama atau nomor WhatsApp.',
      'Pantau kolom Total Order untuk melihat pelanggan loyal yang cocok ditawari promo repeat order.',
    ],
    commonGotchas: [
      'Saat input Order Offline dengan nama baru, usahakan simpan ke data pelanggan agar riwayat ordernya tercatat rapi.',
    ],
  },
  {
    tabId: 'pricelist',
    title: 'Master Pricelist Harga Jual',
    summary: 'Referensi harga jual default online & offline berdasarkan model dan bahan.',
    steps: [
      'Gunakan sebagai acuan harga saat menginput order atau menjawab pertanyaan harga dari calon pembeli.',
    ],
    commonGotchas: [
      'Untuk harga khusus promo marketplace, perhatikan potongan biaya admin marketplace agar tidak rugi.',
    ],
  },
  {
    tabId: 'invoices',
    title: 'Pusat Invoice & Tagihan Terpadu',
    summary: 'Mencetak invoice order offline/PO maupun invoice tagihan Makloon dan memantau sisa tagihan.',
    steps: [
      'Cari order atau klien Makloon, lalu buka cetak invoice PDF untuk dikirim ke pelanggan.',
      'Cek status lunas / belum lunas sebelum barang dikirim.',
    ],
    commonGotchas: [
      'Jika pelanggan sudah DP namun status masih Belum Lunas, pastikan pembayaran sudah diinput di riwayat pembayaran order terkait.',
    ],
  },
  {
    tabId: 'finance',
    title: 'Keuangan, Arus Kas & Piutang',
    summary: 'Mencatat pemasukan, biaya operasional, dan memantau piutang yang belum terbayar.',
    steps: [
      'Catat pengeluaran operasional harian pada tab biaya/kas keluar dengan kategori yang tepat.',
      'Pantau daftar piutang agar admin segera menagih pelunasan order yang sudah siap kirim.',
    ],
    commonGotchas: [
      'Jangan mencatat ulang pembayaran order secara manual di kas jika sudah dicatat lewat tombol Bayar pada Order agar tidak dobel.',
    ],
  },
  {
    tabId: 'hpp',
    title: 'Konfigurasi HPP Rahasia Produk',
    ownerOnly: true,
    summary: 'Menu khusus Owner untuk mengatur modal HPP internal per model/bahan.',
    steps: ['Hanya dapat diakses oleh akun OWNER.'],
    commonGotchas: [],
  },
  {
    tabId: 'roasCalculator',
    title: 'Kalkulator ROAS Shopee & ROI TikTok (Owner)',
    ownerOnly: true,
    summary: 'Kalkulator khusus Owner untuk menghitung BEP ROAS, target profit, dan harga jual aman setelah admin marketplace & diskon.',
    steps: ['Hanya dapat diakses oleh akun OWNER.'],
    commonGotchas: [],
  },
  {
    tabId: 'aiConsultant',
    title: 'AI Konsultan Bisnis & Growth Mentor (Owner)',
    ownerOnly: true,
    summary: 'Dashboard khusus Owner untuk analisa omzet/platform, audit funnel Shopee/TikTok, Brand DNA, dan Content Studio.',
    steps: ['Hanya dapat diakses oleh akun OWNER.'],
    commonGotchas: [],
  },
  {
    tabId: 'rejectReport',
    title: 'Laporan Reject & Retur',
    summary: 'Mencatat produk gagal/reject di produksi agar terpantau penyebab dan perbaikannya.',
    steps: [
      'Input order terkait, bagian penyebab/tahap reject, jumlah pcs, dan keterangan perbaikan.',
    ],
    commonGotchas: [
      'Sertakan nomor order agar riwayat reject tertaut langsung pada kartu produksi order tersebut.',
    ],
  },
];

export function buildSystemGuideText(role: string, currentTab?: string): string {
  const r = String(role || '').toUpperCase();
  const isOwner = r === 'OWNER' || r === 'SUPERADMIN';
  const visibleGuides = SYSTEM_GUIDES.filter((g) => isOwner || !g.ownerOnly);

  const activeGuide = currentTab
    ? visibleGuides.find((g) => g.tabId === currentTab)
    : undefined;

  const formatEntry = (g: GuideEntry) =>
    [
      `### [${g.tabId}] ${g.title}`,
      `Fungsi: ${g.summary}`,
      `Langkah: ${g.steps.map((s, i) => `${i + 1}) ${s}`).join(' ')}`,
      g.commonGotchas.length
        ? `Catatan Penting / FAQ: ${g.commonGotchas.join(' | ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

  const lines: string[] = [
    'PANDUAN RESMI WEB APP ARTEES (GUNAKAN SEBAGAI SUMBER TUNGGAL SOP):',
    'Aturan keras: Jangan mengarang nama tombol atau menu yang tidak tertulis di bawah. Jika pertanyaan user di luar panduan ini, katakan dengan jujur belum tercatat di panduan sistem dan sarankan konfirmasi ke Owner.',
  ];

  if (activeGuide) {
    lines.push(
      `\nHALAMAN YANG SEDANG DIBUKA USER SAAT INI:\n${formatEntry(activeGuide)}`
    );
  }

  lines.push('\nDAFTAR MENU LAINNYA YANG TERSEDIA UNTUK ROLE INI:');
  visibleGuides
    .filter((g) => g.tabId !== currentTab)
    .forEach((g) => lines.push(formatEntry(g)));

  if (!isOwner) {
    lines.push(
      '\nBATASAN ROLE: User ini BUKAN Owner. Jangan bahas atau jelaskan menu khusus Owner (HPP Rahasia, Kalkulator ROAS & ROI, AI Konsultan Bisnis) dan jangan tampilkan angka omzet global atau keuangan internal perusahaan.'
    );
  }

  return lines.join('\n\n');
}
