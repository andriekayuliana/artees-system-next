import { isAiOwnerRole } from './agentTools';

export type AiChatHistoryTurn = {
  role: 'user' | 'assistant';
  text: string;
};

export type AiProviderRequest = {
  userId: string;
  userRole: string;
  mode: string;
  systemPrompt: string;
  userMessage: string;
  history?: AiChatHistoryTurn[];
  imageBase64?: string;
  imageMime?: string;
};

export type AiProviderResponse = {
  ok: boolean;
  reply: string;
  provider: 'gemini' | 'groq' | 'none';
  model: string;
  needsApiKey?: boolean;
  errorCode?: string;
  quotaRemaining: number;
};

// Daily per-user quota tracker in memory (resets each Jakarta calendar day)
const quotaStore = new Map<string, { date: string; count: number }>();

function getJakartaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getEnvKeyStatus() {
  return {
    hasGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    hasGroqKey: Boolean((process.env.GROQ_API_KEY || '').trim()),
    primaryModel: (process.env.AI_PRIMARY_MODEL || 'gemini-3-flash-preview').trim(),
    fallbackModel: (process.env.AI_FALLBACK_MODEL || 'qwen/qwen3.8-27b').trim(),
  };
}

function getGroqCandidateModels(primaryGroqModel: string): string[] {
  const candidates = [
    primaryGroqModel,
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
  ];
  return Array.from(new Set(candidates.filter(Boolean)));
}

async function callGroqWithFallback(
  apiKey: string,
  primaryGroqModel: string,
  req: AiProviderRequest
): Promise<{ text: string; modelUsed: string } | { errorStatus: number; errorMsg: string }> {
  const models = getGroqCandidateModels(primaryGroqModel);
  let lastErr: { errorStatus: number; errorMsg: string } = {
    errorStatus: 500,
    errorMsg: 'Tidak ada model Groq yang merespons.',
  };
  for (const m of models) {
    const res = await callGroq(apiKey, m, req);
    if ('text' in res) {
      const cleaned = res.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (cleaned) {
        return { text: cleaned, modelUsed: m };
      }
    } else {
      lastErr = res;
      if (![404, 429, 500, 502, 503, 504].includes(res.errorStatus)) {
        break;
      }
    }
  }
  return lastErr;
}

function getGeminiCandidateModels(primaryModel: string): string[] {
  const candidates = [
    primaryModel,
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-flash-latest',
    'gemini-3.5-flash-lite',
  ];
  return Array.from(new Set(candidates.filter(Boolean)));
}

async function callGeminiWithFallback(
  apiKey: string,
  primaryModel: string,
  req: AiProviderRequest
): Promise<{ text: string; modelUsed: string } | { errorStatus: number; errorMsg: string }> {
  const models = getGeminiCandidateModels(primaryModel);
  let lastErr: { errorStatus: number; errorMsg: string } = {
    errorStatus: 500,
    errorMsg: 'Tidak ada model Gemini yang merespons.',
  };

  for (const m of models) {
    const res = await callGemini(apiKey, m, req);
    if ('text' in res) {
      return { text: res.text, modelUsed: m };
    }
    lastErr = res;
    // Try next active model on 404 (retired/unavailable) or 429 (per-model quota) or 503
    if (![404, 429, 500, 502, 503, 504].includes(res.errorStatus)) {
      break;
    }
  }
  return lastErr;
}

function checkAndConsumeQuota(userId: string, role: string, mode: string) {
  const isOwner = isAiOwnerRole(role);
  const dailyCap = isOwner ? 150 : mode === 'content_studio' ? 35 : 35;
  const today = getJakartaToday();
  const bucketKey = `${userId}:${isOwner ? 'owner' : mode === 'content_studio' ? 'content' : 'cs'}`;
  const cur = quotaStore.get(bucketKey);

  if (!cur || cur.date !== today) {
    quotaStore.set(bucketKey, { date: today, count: 1 });
    return { allowed: true, remaining: dailyCap - 1 };
  }
  if (cur.count >= dailyCap) {
    return { allowed: false, remaining: 0 };
  }
  cur.count += 1;
  return { allowed: true, remaining: dailyCap - cur.count };
}

export function peekQuotaRemaining(userId: string, role: string, mode = 'default'): number {
  const isOwner = isAiOwnerRole(role);
  const dailyCap = isOwner ? 150 : 35;
  const today = getJakartaToday();
  const bucketKey = `${userId}:${isOwner ? 'owner' : mode === 'content_studio' ? 'content' : 'cs'}`;
  const cur = quotaStore.get(bucketKey);
  if (!cur || cur.date !== today) return dailyCap;
  return Math.max(0, dailyCap - cur.count);
}

async function callGemini(
  apiKey: string,
  model: string,
  req: AiProviderRequest
): Promise<{ text: string } | { errorStatus: number; errorMsg: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];
    const safeHist = Array.isArray(req.history) ? req.history.slice(-6) : [];
    for (const h of safeHist) {
      if (!h?.text) continue;
      contents.push({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(h.text).slice(0, 2500) }],
      });
    }

    const userParts: Array<Record<string, unknown>> = [{ text: req.userMessage.slice(0, 6000) }];
    if (req.imageBase64 && req.imageMime) {
      userParts.push({
        inlineData: {
          mimeType: req.imageMime,
          data: req.imageBase64,
        },
      });
    }
    contents.push({ role: 'user', parts: userParts });

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.systemPrompt }] },
        contents,
        generationConfig: {
          temperature: req.mode === 'content_studio' ? 0.75 : 0.35,
          maxOutputTokens: 2048,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { errorStatus: res.status, errorMsg: errText.slice(0, 250) };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const replyText =
      json?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!replyText) {
      return { errorStatus: 502, errorMsg: 'Gemini tidak mengembalikan teks.' };
    }
    return { text: replyText };
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError'
      ? 'Timeout 20 detik ke server Gemini'
      : 'Gagal menghubungi server Gemini';
    return { errorStatus: 504, errorMsg: msg };
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(
  apiKey: string,
  model: string,
  req: AiProviderRequest
): Promise<{ text: string } | { errorStatus: number; errorMsg: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const messages: Array<{ role: string; content: string }> = [
      { role: 'system', content: req.systemPrompt.slice(0, 12000) },
    ];
    const safeHist = Array.isArray(req.history) ? req.history.slice(-4) : [];
    for (const h of safeHist) {
      if (!h?.text) continue;
      messages.push({
        role: h.role === 'assistant' ? 'assistant' : 'user',
        content: String(h.text).slice(0, 2000),
      });
    }
    messages.push({ role: 'user', content: req.userMessage.slice(0, 5000) });

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages,
        temperature: req.mode === 'content_studio' ? 0.75 : 0.35,
        max_tokens: 1800,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { errorStatus: res.status, errorMsg: errText.slice(0, 250) };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const replyText = json?.choices?.[0]?.message?.content?.trim() || '';
    if (!replyText) {
      return { errorStatus: 502, errorMsg: 'Groq tidak mengembalikan teks.' };
    }
    return { text: replyText };
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError'
      ? 'Timeout 20 detik ke server Groq'
      : 'Gagal menghubungi server Groq';
    return { errorStatus: 504, errorMsg: msg };
  } finally {
    clearTimeout(timer);
  }
}

export async function callAiProvider(req: AiProviderRequest): Promise<AiProviderResponse> {
  const keys = getEnvKeyStatus();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || '').trim();

  if (!geminiKey && !groqKey) {
    return {
      ok: false,
      needsApiKey: true,
      errorCode: 'NO_API_KEY',
      provider: 'none',
      model: 'none',
      quotaRemaining: peekQuotaRemaining(req.userId, req.userRole, req.mode),
      reply:
        'API Key AI belum dipasang di server (.env). Silakan buat API Key gratis di Google AI Studio (aistudio.google.com/apikey) lalu pasang GEMINI_API_KEY (dan opsional GROQ_API_KEY) di .env VPS.',
    };
  }

  const hasImage = Boolean(req.imageBase64 && req.imageMime);
  if (hasImage && !geminiKey) {
    return {
      ok: false,
      needsApiKey: true,
      errorCode: 'GEMINI_REQUIRED_FOR_IMAGE',
      provider: 'none',
      model: 'none',
      quotaRemaining: peekQuotaRemaining(req.userId, req.userRole, req.mode),
      reply:
        'Pembacaan gambar/screenshot membutuhkan GEMINI_API_KEY di .env server (saat ini baru ada Groq yang hanya mendukung teks).',
    };
  }

  const quota = checkAndConsumeQuota(req.userId, req.userRole, req.mode);
  if (!quota.allowed) {
    return {
      ok: false,
      errorCode: 'USER_QUOTA_REACHED',
      provider: 'none',
      model: 'none',
      quotaRemaining: 0,
      reply:
        'Batas pemakaian AI harian untuk akun Anda hari ini sudah tercapai agar kuota gratis tetap aman. Silakan coba lagi besok.',
    };
  }

  // Opsi B Routing: Creative text-only Content Studio prefers Groq when available so Gemini daily quota stays fresh for Owner & Screenshots
  const preferGroqFirst = req.mode === 'content_studio' && !hasImage && Boolean(groqKey);

  if (preferGroqFirst) {
    const groqRes = await callGroqWithFallback(groqKey, keys.fallbackModel, req);
    if ('text' in groqRes) {
      return {
        ok: true,
        reply: groqRes.text,
        provider: 'groq',
        model: groqRes.modelUsed,
        quotaRemaining: quota.remaining,
      };
    }
    if (geminiKey) {
      const gemFallback = await callGeminiWithFallback(geminiKey, keys.primaryModel, req);
      if ('text' in gemFallback) {
        return {
          ok: true,
          reply: gemFallback.text,
          provider: 'gemini',
          model: gemFallback.modelUsed,
          quotaRemaining: quota.remaining,
        };
      }
    }
    return {
      ok: false,
      errorCode: `GROQ_${groqRes.errorStatus}`,
      provider: 'groq',
      model: keys.fallbackModel,
      quotaRemaining: quota.remaining,
      reply: `Server AI sedang sibuk/limit (${groqRes.errorStatus}). Coba beberapa detik lagi.`,
    };
  }

  // Default: Gemini first -> fallback to Groq (for text-only)
  if (geminiKey) {
    const gemRes = await callGeminiWithFallback(geminiKey, keys.primaryModel, req);
    if ('text' in gemRes) {
      return {
        ok: true,
        reply: gemRes.text,
        provider: 'gemini',
        model: gemRes.modelUsed,
        quotaRemaining: quota.remaining,
      };
    }
    if (!hasImage && groqKey) {
      const groqFb = await callGroqWithFallback(groqKey, keys.fallbackModel, req);
      if ('text' in groqFb) {
        return {
          ok: true,
          reply: groqFb.text,
          provider: 'groq',
          model: groqFb.modelUsed,
          quotaRemaining: quota.remaining,
        };
      }
    }
    return {
      ok: false,
      errorCode: `GEMINI_${gemRes.errorStatus}`,
      provider: 'gemini',
      model: keys.primaryModel,
      quotaRemaining: quota.remaining,
      reply: `Permintaan AI gagal atau terkena batas sementara (${gemRes.errorStatus}). Silakan ulangi sebentar lagi.`,
    };
  }

  // Only Groq key present & no image
  const groqOnly = await callGroqWithFallback(groqKey, keys.fallbackModel, req);
  if ('text' in groqOnly) {
    return {
      ok: true,
      reply: groqOnly.text,
      provider: 'groq',
      model: groqOnly.modelUsed,
      quotaRemaining: quota.remaining,
    };
  }
  return {
    ok: false,
    errorCode: `GROQ_${groqOnly.errorStatus}`,
    provider: 'groq',
    model: keys.fallbackModel,
    quotaRemaining: quota.remaining,
    reply: `Server AI sedang sibuk/limit (${groqOnly.errorStatus}). Coba beberapa detik lagi.`,
  };
}
