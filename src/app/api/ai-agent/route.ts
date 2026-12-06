import { NextRequest, NextResponse } from 'next/server';
import { resolveAiSessionUser } from '@/lib/ai/aiAuth';
import { isAiAllowedV1, isAiOwnerRole, smartLookupForPrompt } from '@/lib/ai/agentTools';
import { buildMarketingPlaybookPrompt, getBrandDnaConfig } from '@/lib/ai/marketingPlaybook';
import { buildSystemGuideText } from '@/lib/ai/systemGuideKnowledge';
import { AiChatHistoryTurn, callAiProvider } from '@/lib/ai/aiClient';

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAiSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Sesi login tidak valid.' }, { status: 401 });
    }
    if (!isAiAllowedV1(user.role)) {
      return NextResponse.json(
        { error: 'Akses AI Copilot v1 saat ini khusus untuk Owner & Admin.' },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      message?: string;
      mode?: string;
      currentTab?: string;
      funnelMetrics?: {
        platform?: string;
        views?: number;
        clicks?: number;
        orders?: number;
        adSpend?: number;
        aov?: number;
      };
      history?: AiChatHistoryTurn[];
      imageBase64?: string;
      imageMime?: string;
    };

    const rawMsg = String(body.message || '').trim();
    const isOwner = isAiOwnerRole(user.role);
    const requestedMode = String(body.mode || (isOwner ? 'owner_consultant' : 'admin_cs'));

    // Strictly prevent non-owners from invoking Owner-only consultant/funnel audit modes
    const effectiveMode = isOwner
      ? requestedMode
      : requestedMode === 'content_studio' || requestedMode === 'sop_guide'
        ? requestedMode
        : 'admin_cs';

    if (!rawMsg && !body.imageBase64) {
      return NextResponse.json({ error: 'Pesan atau gambar wajib diisi.' }, { status: 400 });
    }

    let safeImageBase64: string | undefined;
    let safeImageMime: string | undefined;
    if (body.imageBase64 && typeof body.imageBase64 === 'string') {
      const cleaned = body.imageBase64.replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
      const mime = String(body.imageMime || 'image/jpeg').toLowerCase();
      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) {
        return NextResponse.json(
          { error: 'Format gambar harus JPG, PNG, atau WebP.' },
          { status: 400 }
        );
      }
      if (cleaned.length > 3_500_000) {
        return NextResponse.json(
          { error: 'Ukuran gambar terlalu besar (maksimal ~2.5 MB).' },
          { status: 400 }
        );
      }
      safeImageBase64 = cleaned;
      safeImageMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
    }

    const [dna, dbContext] = await Promise.all([
      getBrandDnaConfig(),
      smartLookupForPrompt(rawMsg, user.role, effectiveMode),
    ]);

    const sopContext = buildSystemGuideText(user.role, body.currentTab);
    const playbookContext =
      isOwner || effectiveMode === 'content_studio' ? buildMarketingPlaybookPrompt(dna) : '';

    let funnelText = '';
    if (isOwner && body.funnelMetrics) {
      const fm = body.funnelMetrics;
      const views = Number(fm.views || 0);
      const clicks = Number(fm.clicks || 0);
      const orders = Number(fm.orders || 0);
      const adSpend = Number(fm.adSpend || 0);
      const aov = Number(fm.aov || 0);
      const ctr = views > 0 ? ((clicks / views) * 100).toFixed(2) : '0';
      const cvr = clicks > 0 ? ((orders / clicks) * 100).toFixed(2) : '0';
      const estGmv = orders * aov;
      const roas = adSpend > 0 && estGmv > 0 ? (estGmv / adSpend).toFixed(2) : '-';
      funnelText =
        `\nINPUT ANGKA TOKO DARI OWNER (${fm.platform || 'Shopee/TikTok'}):\n` +
        `- Views/Impresi: ${views}\n- Klik: ${clicks} (CTR: ${ctr}%)\n- Order/Checkout: ${orders} (CVR dari Klik: ${cvr}%)\n- Biaya Iklan: Rp${adSpend.toLocaleString('id-ID')}\n- Rata-rata Nilai Order (AOV): Rp${aov.toLocaleString('id-ID')} | Est. Omzet: Rp${estGmv.toLocaleString('id-ID')} | ROAS Kotor: ${roas}x`;
    }

    const roleDirective = isOwner
      ? `Anda adalah "ARTEES AI Business Growth Mentor & CMO" khusus untuk OWNER (${user.namaLengkap}). Gunakan Bahasa Indonesia yang tajam, taktis, berbasis angka nyata di bawah, dan bantu tingkatkan penjualan Riseon (Shopee/TikTok Activewear) serta ARTEES (Makloon Sublim Full Order & Print+Press).`
      : `Anda adalah "ARTEES AI Copilot" untuk ${user.namaLengkap} (Role: ${user.role}). Tugas Anda: (1) Bantu cek status order dari data terlampir, (2) Bantu buat draf balasan WA/Chat Shopee/TikTok yang ramah, (3) Bantu baca screenshot list ukuran/bukti transfer bila diunggah (ingatkan tetap cek mutasi bank sebelum verifikasi), (4) Jelaskan SOP cara pakai sistem ARTEES sesuai Panduan Resmi, dan (5) Untuk tab Content Studio, buatkan hook/script/SEO konten Riseon & ARTEES tanpa membocorkan data omzet/HPP perusahaan.`;

    const systemPrompt = [
      roleDirective,
      playbookContext,
      sopContext,
      dbContext ? `KONTEKS DATA REALTIME POSTGRESQL:\n${dbContext}` : '',
      funnelText,
    ]
      .filter(Boolean)
      .join('\n\n====================\n\n');

    const aiRes = await callAiProvider({
      userId: user.userId,
      userRole: user.role,
      mode: effectiveMode,
      systemPrompt,
      userMessage: rawMsg || 'Tolong analisa gambar terlampir secara terstruktur dan praktis.',
      history: Array.isArray(body.history) ? body.history : [],
      imageBase64: safeImageBase64,
      imageMime: safeImageMime,
    });

    return NextResponse.json(aiRes, { status: aiRes.ok ? 200 : aiRes.needsApiKey ? 200 : 503 });
  } catch (err) {
    console.error('[ai-agent POST]', err);
    return NextResponse.json({ error: 'Terjadi kesalahan pada server AI.' }, { status: 500 });
  }
}
