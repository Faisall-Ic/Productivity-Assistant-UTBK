import type {
  QuizOption,
  QuizQuestion,
  RecommendedSource,
  ResourceSection,
  SubtesCode,
  WeeklyDayTarget,
} from '../types/models';

const LOCAL_GEMINI_KEY_STORAGE = 'fpa_local_gemini_key';

export function getLocalGeminiKey(): string {
  try {
    return localStorage.getItem(LOCAL_GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setLocalGeminiKey(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(LOCAL_GEMINI_KEY_STORAGE, key.trim());
    else localStorage.removeItem(LOCAL_GEMINI_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

export interface ParseCommandResponse {
  intent: 'free_generate' | 'ebook_phase1' | 'escalate_3level';
  subtes: SubtesCode | 'MIXED';
  count: number;
  hotsCount: number;
  topicHint?: string;
  resourceId?: string | null;
  sectionLabel?: string | null;
  sectionQuery?: string | null;
  targetNumbers?: number[];
  assistantReply?: string;
}

export interface RawGeneratedQuestion {
  sourceQuestionNumber?: number;
  escalationLevel?: 1 | 2 | 3;
  subtes: SubtesCode;
  topicName: string;
  variantTag: string;
  isHots: boolean;
  originalQuestionMd?: string;
  questionMarkdown: string;
  options: QuizOption[];
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  hint: string;
  explanationMarkdown: string;
}

export interface GenerateBatchResponse {
  questions: RawGeneratedQuestion[];
}

export interface VerifyKeyResponse {
  isKeyCorrect: boolean;
  verifiedOption: 'A' | 'B' | 'C' | 'D' | 'E';
  verdictNote: string;
  correctedExplanationMd: string;
}

export interface FollowUpResponse {
  answerMarkdown: string;
}

export interface DetectTocResponse {
  sections: Array<{ label: string; startPage: number; endPage: number }>;
}

export interface AnalyzeMistakeResponse {
  subtes: SubtesCode;
  topicName: string;
  questionMarkdown: string;
  coreConceptMd: string;
  correctAnswerNote: string;
}

export interface SundayStrategistResponse {
  diagnosisMd: string;
  strategyType: 'focused' | 'balanced';
  dailyTargets: WeeklyDayTarget[];
  recommendedSources: RecommendedSource[];
}

export function normalizeGeneratedQuestions(
  rawList: RawGeneratedQuestion[],
  startIndex = 1
): QuizQuestion[] {
  const validSubtes = new Set<SubtesCode>(['PM', 'PK', 'PU', 'PPU', 'PBM', 'LBI', 'LBE']);
  const validOpts = new Set<'A' | 'B' | 'C' | 'D' | 'E'>(['A', 'B', 'C', 'D', 'E']);

  return (rawList || []).map((q, idx) => {
    const sub = validSubtes.has(q.subtes) ? q.subtes : 'PU';
    const correct = validOpts.has(q.correctOption) ? q.correctOption : 'A';
    const opts: QuizOption[] =
      Array.isArray(q.options) && q.options.length >= 2
        ? q.options.slice(0, 5).map((o, oi) => ({
            label: (['A', 'B', 'C', 'D', 'E'][oi] as 'A' | 'B' | 'C' | 'D' | 'E'),
            text: String(o.text || '').trim() || '-',
          }))
        : (['A', 'B', 'C', 'D', 'E'] as const).map((l) => ({ label: l, text: '-' }));

    return {
      id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      index: startIndex + idx,
      subtes: sub,
      topicName: String(q.topicName || `Latihan ${sub}`).trim(),
      variantTag: String(q.variantTag || (q.isHots ? 'HOTS' : 'Standar')).trim(),
      escalationLevel: q.escalationLevel,
      isHots: Boolean(q.isHots),
      sourceQuestionNumber: q.sourceQuestionNumber,
      originalQuestionMd: q.originalQuestionMd,
      questionMarkdown: String(q.questionMarkdown || '').trim(),
      options: opts,
      correctOption: correct,
      hint: String(q.hint || 'Identifikasi informasi kunci dari soal lalu susun persamaannya pelan-pelan.').trim(),
      explanationMarkdown: String(q.explanationMarkdown || '').trim(),
    };
  });
}

export function normalizeTocSections(
  raw: Array<{ label: string; startPage: number; endPage: number }>,
  pageCount: number
): ResourceSection[] {
  return (raw || [])
    .filter((s) => s && s.label)
    .map((s, idx) => {
      const start = Math.max(1, Math.min(pageCount, Math.round(Number(s.startPage) || 1)));
      const end = Math.max(start, Math.min(pageCount, Math.round(Number(s.endPage) || start)));
      return {
        id: `sec_${Date.now()}_${idx}`,
        label: String(s.label).trim().slice(0, 60),
        startPage: start,
        endPage: end,
      };
    });
}

export async function checkAiConnection(idToken: string | null): Promise<{
  ok: boolean;
  source: 'vercel_env' | 'local_key' | 'none';
  message: string;
}> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'ping' }),
    });
    if (res.ok) {
      const data = (await res.json()) as { model?: string };
      return {
        ok: true,
        source: 'vercel_env',
        message: `Server AI Vercel aktif (${data.model || 'gemini-flash-latest'}) — siap dipakai di iPhone & laptop!`,
      };
    }
    if (res.status !== 404) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        source: 'none',
        message: err.error || `Server AI status ${res.status}.`,
      };
    }
  } catch {
    // local dev without serverless function
  }

  if (getLocalGeminiKey()) {
    return {
      ok: true,
      source: 'local_key',
      message: 'Gemini API Key lokal tersimpan untuk tes di laptop.',
    };
  }
  return {
    ok: false,
    source: 'none',
    message: 'Belum ada koneksi AI. Pastikan GEMINI_API_KEY aktif di Vercel atau isi key lokal di atas.',
  };
}

function safeParseLocalJson(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('Format respons AI tidak valid. Coba ulangi sekali lagi.');
  }
}

async function callDirectGeminiLocalDev(
  payload: Record<string, unknown>,
  apiKey: string
): Promise<unknown> {
  const isText = payload.action === 'follow_up';
  const parts: Array<Record<string, unknown>> = [];

  if (payload.imageBase64 && payload.imageMimeType) {
    parts.push({
      inlineData: { mimeType: payload.imageMimeType, data: payload.imageBase64 },
    });
  }
  if (Array.isArray(payload.pageImages)) {
    for (const img of (payload.pageImages as Array<{ base64: string; mimeType: string }>).slice(0, 5)) {
      parts.push({ inlineData: { mimeType: img.mimeType || 'image/jpeg', data: img.base64 } });
    }
  }

  parts.push({
    text: isText
      ? `Kamu adalah tutor UTBK-SNBT pribadi Faisal. Soal: ${payload.questionMarkdown}. Pembahasan: ${payload.explanationMarkdown}. Pertanyaan: ${payload.userQuestion}. Jawab jelas pakai LaTeX $...$ dalam Bahasa Indonesia.`
      : `Jalankan tugas AI UTBK V2 berikut dan kembalikan HANYA JSON valid sesuai skema yang dibutuhkan oleh action "${String(payload.action)}". Data input: ${JSON.stringify({ ...payload, imageBase64: undefined, pageImages: undefined })}. Pastikan setiap soal punya options A-E, correctOption, hint, explanationMarkdown dengan LaTeX $...$, dan untuk escalate_3_levels wajib 3 soal (Level 1 Ubah Angka, Level 2 Ubah Sedikit, Level 3 Ubah Banyak HOTS).`,
  });

  const candidates = [
    'gemini-flash-latest',
    'gemini-3-flash-preview',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
  ];
  let lastStatus = 0;

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.35,
          ...(isText ? {} : { responseMimeType: 'application/json' }),
        },
      }),
    });
    if (res.status === 404) {
      lastStatus = 404;
      continue;
    }
    if (!res.ok) throw new Error(`Gemini lokal error (${res.status}).`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const resParts = json?.candidates?.[0]?.content?.parts ?? [];
    const answerParts = resParts.filter((p) => typeof p.text === 'string' && !p.thought);
    const raw = (answerParts.length > 0 ? answerParts : resParts)
      .map((p) => p.text || '')
      .join('')
      .trim();
    return isText ? { answerMarkdown: raw } : safeParseLocalJson(raw);
  }
  throw new Error(`Gemini lokal error (${lastStatus || 404}): tidak ada model Flash yang tersedia.`);
}

export async function callAiV2<T>(
  payload: Record<string, unknown>,
  idToken: string | null
): Promise<T> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status !== 404) {
      const err = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as {
        error?: string;
      };
      throw new Error(err.error || `AI gagal (${res.status})`);
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch') && !err.message.includes('404')) {
      throw err;
    }
  }

  const localKey = getLocalGeminiKey();
  if (localKey) {
    return (await callDirectGeminiLocalDev(payload, localKey)) as T;
  }

  throw new Error(
    'Endpoint /api/ai tidak aktif di localhost. Pakai versi live Vercel atau tempel Gemini API Key lokal di menu Settings.'
  );
}

export async function sendTestNotification(
  payload: Record<string, unknown>,
  idToken: string | null
): Promise<{
  telegram: { attempted: boolean; ok: boolean; error?: string };
  webPush: { attempted: number; delivered: number; errors: string[] };
  preview: { pushTitle: string; pushBody: string };
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  const res = await fetch('/api/notify-test', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string };
    throw new Error(err.error || 'Gagal mengirim tes notifikasi.');
  }
  return res.json();
}
