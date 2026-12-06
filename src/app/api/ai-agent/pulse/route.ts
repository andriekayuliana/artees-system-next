import { NextRequest, NextResponse } from 'next/server';
import { resolveAiSessionUser } from '@/lib/ai/aiAuth';
import { getOwnerBusinessPulse, isAiOwnerRole } from '@/lib/ai/agentTools';
import { getBrandDnaConfig, getWeeklyChecklist } from '@/lib/ai/marketingPlaybook';
import { getEnvKeyStatus, peekQuotaRemaining } from '@/lib/ai/aiClient';

export async function GET(req: NextRequest) {
  try {
    const user = await resolveAiSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Sesi login tidak valid.' }, { status: 401 });
    }
    if (!isAiOwnerRole(user.role)) {
      return NextResponse.json(
        { error: 'Hanya Owner yang dapat mengakses ringkasan bisnis AI.' },
        { status: 403 }
      );
    }

    const forceFresh = req.nextUrl.searchParams.get('fresh') === '1';
    const [pulse, brandDna, checklist] = await Promise.all([
      getOwnerBusinessPulse(forceFresh),
      getBrandDnaConfig(),
      getWeeklyChecklist(),
    ]);

    return NextResponse.json({
      pulse,
      brandDna,
      checklist,
      engine: {
        ...getEnvKeyStatus(),
        quotaRemaining: peekQuotaRemaining(user.userId, user.role, 'owner_consultant'),
      },
    });
  } catch (err) {
    console.error('[ai-agent/pulse GET]', err);
    return NextResponse.json({ error: 'Gagal memuat Business Pulse.' }, { status: 500 });
  }
}
