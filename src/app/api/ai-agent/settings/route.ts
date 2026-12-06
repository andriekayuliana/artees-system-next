import { NextRequest, NextResponse } from 'next/server';
import { resolveAiSessionUser } from '@/lib/ai/aiAuth';
import { isAiOwnerRole } from '@/lib/ai/agentTools';
import {
  BrandDnaConfig,
  ChecklistTaskItem,
  saveBrandDnaConfig,
  saveWeeklyChecklist,
} from '@/lib/ai/marketingPlaybook';

export async function POST(req: NextRequest) {
  try {
    const user = await resolveAiSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Sesi login tidak valid.' }, { status: 401 });
    }
    if (!isAiOwnerRole(user.role)) {
      return NextResponse.json(
        { error: 'Hanya Owner yang dapat mengubah Brand DNA & Checklist.' },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      type?: 'brandDna' | 'checklist';
      brandDna?: Partial<BrandDnaConfig>;
      checklist?: ChecklistTaskItem[];
    };

    if (body.type === 'brandDna' && body.brandDna) {
      const saved = await saveBrandDnaConfig(body.brandDna);
      return NextResponse.json({ ok: true, brandDna: saved });
    }
    if (body.type === 'checklist' && Array.isArray(body.checklist)) {
      const saved = await saveWeeklyChecklist(body.checklist);
      return NextResponse.json({ ok: true, checklist: saved });
    }

    return NextResponse.json({ error: 'Payload settings tidak valid.' }, { status: 400 });
  } catch (err) {
    console.error('[ai-agent/settings POST]', err);
    return NextResponse.json({ error: 'Gagal menyimpan pengaturan AI.' }, { status: 500 });
  }
}
