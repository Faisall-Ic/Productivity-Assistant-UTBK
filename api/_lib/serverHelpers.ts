/**
 * Shared zero-bloat server helpers for Vercel Fluid Compute functions:
 * - Safe AI JSON parser & Gemini 2.5 Flash caller
 * - Lightweight Google Service Account JWT + Firestore REST API client
 * - Telegram Bot API + Apple/Web Push (VAPID) delivery
 * - Adaptive Accountability Nudge writer with deterministic No-AI fallback
 */
import crypto from 'node:crypto';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export const APP_PUBLIC_URL =
  process.env.APP_PUBLIC_URL || 'https://faisal-productivity-assistant.vercel.app';

export function safeParseAiJson(raw: string): unknown {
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
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Format respons AI tidak valid. Silakan coba sekali lagi.');
  }
}

export async function verifyOwnerToken(
  authHeader: string | null
): Promise<{ ok: boolean; error?: string }> {
  const allowedEmail = (process.env.ALLOWED_EMAIL || 'faisalworkwithai@gmail.com').toLowerCase();
  const firebaseWebApiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  const accessPin = process.env.APP_ACCESS_PIN;

  if (firebaseWebApiKey) {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return { ok: false, error: 'Silakan login dengan akun Google kamu terlebih dahulu.' };
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken) return { ok: false, error: 'Token login kosong.' };

    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!lookupRes.ok) {
      return { ok: false, error: 'Sesi login tidak valid atau kedaluwarsa. Muat ulang halaman.' };
    }
    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || !user.emailVerified || user.email?.toLowerCase() !== allowedEmail) {
      return { ok: false, error: 'Akses ditolak: khusus pemilik aplikasi.' };
    }
    return { ok: true };
  }

  if (accessPin) {
    return { ok: false, error: 'Aktifkan Firebase Auth untuk akses aman.' };
  }
  return { ok: true };
}

export async function callGeminiJson(
  parts: Array<Record<string, unknown>>,
  temperature = 0.35
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum disetel di Vercel Environment Variables.');
  }

  const runOnce = async (temp: number) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: temp,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Gemini API error (${res.status}): ${detail.slice(0, 180)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini mengembalikan respons kosong.');
    return safeParseAiJson(text);
  };

  try {
    return await runOnce(temperature);
  } catch (err) {
    // 1 automatic retry at lower temperature if JSON formatting glitched
    if (err instanceof Error && err.message.includes('Format respons AI')) {
      return runOnce(0.15);
    }
    throw err;
  }
}

export async function callGeminiText(
  parts: Array<Record<string, unknown>>,
  temperature = 0.4
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum disetel di Vercel Environment Variables.');
  }
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature },
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Gemini API error (${res.status}).`);
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return json.candidates?.[0]?.content?.parts?.[0]?.text || 'Maaf, AI tidak mengembalikan jawaban.';
}

/* ============================================================================
 * ZERO-DEPENDENCY FIRESTORE REST CLIENT (via FIREBASE_SERVICE_ACCOUNT_JSON)
 * ============================================================================ */

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getGoogleServiceToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = base64Url(signer.sign(sa.private_key));
  const assertion = `${header}.${claim}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Service account auth failed (${tokenRes.status})`);
  }
  const data = (await tokenRes.json()) as { access_token: string };
  return data.access_token;
}

// Decode Firestore REST typed fields back into plain JS objects
function decodeFirestoreValue(val: Record<string, unknown>): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> })?.values ?? [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields ?? {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export interface ServerFirestoreContext {
  projectId: string;
  token: string;
}

export async function initServerFirestore(): Promise<ServerFirestoreContext | null> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const sa = JSON.parse(raw) as ServiceAccount;
  const token = await getGoogleServiceToken(sa);
  return { projectId: sa.project_id, token };
}

export async function fsListCollection(
  ctx: ServerFirestoreContext,
  path: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const url = `https://firestore.googleapis.com/v1/projects/${ctx.projectId}/databases/(default)/documents/${path}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${ctx.token}` } });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    documents?: Array<{ name: string; fields?: Record<string, Record<string, unknown>> }>;
  };
  return (json.documents ?? []).map((doc) => {
    const id = doc.name.split('/').pop() || '';
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc.fields ?? {})) {
      data[k] = decodeFirestoreValue(v);
    }
    return { id, data };
  });
}

export async function fsGetDoc(
  ctx: ServerFirestoreContext,
  path: string
): Promise<Record<string, unknown> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${ctx.projectId}/databases/(default)/documents/${path}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${ctx.token}` } });
  if (res.status === 404 || !res.ok) return null;
  const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    data[k] = decodeFirestoreValue(v);
  }
  return data;
}

export async function fsPatchDoc(
  ctx: ServerFirestoreContext,
  path: string,
  fieldsObj: Record<string, unknown>
): Promise<void> {
  const keys = Object.keys(fieldsObj);
  if (keys.length === 0) return;
  const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${ctx.projectId}/databases/(default)/documents/${path}?${mask}`;
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    fields[k] = encodeFirestoreValue(v);
  }
  await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ctx.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
}

/* ============================================================================
 * TELEGRAM BOT & WEB PUSH DELIVERY
 * ============================================================================ */

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  ctaLabel = '⚡ Mulai 3 Soal Pemanasan Sekarang',
  ctaUrl = `${APP_PUBLIC_URL}/?quick=microstart`
): Promise<{ ok: boolean; error?: string }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || !chatId) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN atau chatId belum disetel.' };
  }
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: ctaLabel, url: ctaUrl }]],
      },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { ok: false, error: `Telegram error (${res.status}): ${body.slice(0, 120)}` };
  }
  return { ok: true };
}

export interface PushSubInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function sendWebPushNotification(
  sub: PushSubInput,
  payload: { title: string; body: string; url?: string }
): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  const pub = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:faisalworkwithai@gmail.com';
  if (!pub || !priv) {
    return { ok: false, error: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY belum disetel di Vercel.' };
  }
  const wpMod = await import('web-push');
  const webpush = (wpMod.default ?? wpMod) as {
    setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
    sendNotification: (
      subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload?: string
    ) => Promise<unknown>;
  };
  webpush.setVapidDetails(subject, pub, priv);
  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url || '/?quick=microstart',
      })
    );
    return { ok: true };
  } catch (err) {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      return { ok: false, expired: true, error: 'Subscription expired' };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Web Push failed' };
  }
}

/* ============================================================================
 * ADAPTIVE ACCOUNTABILITY NUDGE CRAFTER (WITH DETERMINISTIC NO-AI FALLBACK)
 * ============================================================================ */

export interface NudgeContext {
  wibHour: number;
  isSunday: boolean;
  todayCount: number;
  targetCount: number;
  hoursIdle: number;
  daysToUtbk: number;
  weakestSubtes: string;
  anchorHeadline: string;
  anchorReasons: string[];
  tone: string;
  recentSnippets: string[];
  userMoodMessage?: string;
}

export async function craftAccountabilityNudge(ctx: NudgeContext): Promise<{
  pushTitle: string;
  pushBody: string;
  telegramMessage: string;
}> {
  const toneLevel =
    ctx.userMoodMessage
      ? 3
      : ctx.todayCount === 0 && ctx.wibHour >= 19
        ? 3
        : ctx.hoursIdle >= 3 || (ctx.todayCount === 0 && ctx.wibHour >= 14)
          ? 2
          : 1;

  // Deterministic No-AI Fallback (always ready if Gemini is down/rate-limited)
  const fallback = (() => {
    if (ctx.isSunday) {
      return {
        pushTitle: `Evaluasi Minggu · H-${ctx.daysToUtbk} UTBK`,
        pushBody: `Sal, hari ini jadwal bedah kelemahan (${ctx.weakestSubtes}) & kunci rencana minggu depan. 10 menit aja sekarang.`,
        telegramMessage: `<b>Evaluasi Minggu · H-${ctx.daysToUtbk} UTBK</b>\n\nSal, jangan biarin minggu ini lewat gitu aja. Subtes paling rawan kamu: <b>${ctx.weakestSubtes}</b>.\n\nIngat: <i>${ctx.anchorHeadline}</i>\nBuka Ruang Evaluasi sekarang, bedah yang salah, lalu kunci rencana Senin–Sabtu depan.`,
      };
    }
    if (toneLevel === 3) {
      return {
        pushTitle: `Sal, masih ${ctx.todayCount}/${ctx.targetCount} soal (H-${ctx.daysToUtbk})`,
        pushBody: `Nonton reels doang nggak bikin ortu senyum pas pengumuman. Tap sini → 3 soal pemanasan sekarang (3 menit).`,
        telegramMessage: `<b>Sal, bangun sebentar.</b>\n\nJam ${String(ctx.wibHour).padStart(2, '0')}:00 WIB · Progres hari ini: <b>${ctx.todayCount}/${ctx.targetCount} soal</b> · Sisa <b>${ctx.daysToUtbk} hari</b> ke UTBK.\n\n<i>"${ctx.anchorHeadline}"</i>\n\nRasa kosong nggak bakal hilang kalau lu tunggu mood. Jangan mikir 50 soal dulu — tap tombol di bawah, hajar <b>3 soal pemanasan</b> sekarang juga.`,
      };
    }
    if (toneLevel === 2) {
      return {
        pushTitle: `${ctx.hoursIdle} jam kosong · ${ctx.todayCount}/${ctx.targetCount} soal`,
        pushBody: `H-${ctx.daysToUtbk} UTBK! Subtes ${ctx.weakestSubtes} masih nunggu. Tap buat pecah mager dengan 3 soal cepat.`,
        telegramMessage: `<b>Cek Realita · H-${ctx.daysToUtbk} UTBK</b>\n\nUdah ${ctx.hoursIdle} jam nggak gerak dan progres baru <b>${ctx.todayCount}/${ctx.targetCount} soal</b>. ${ctx.anchorReasons[0] || ctx.anchorHeadline}\n\nTap tombol di bawah — kerjain 3 soal dulu biar mesin jalan!`,
      };
    }
    return {
      pushTitle: `Gas 3 Soal Dulu · ${ctx.todayCount}/${ctx.targetCount}`,
      pushBody: `H-${ctx.daysToUtbk} UTBK. Jangan tunggu mood datang — mulai 3 soal pemanasan sekarang!`,
      telegramMessage: `<b>Check-in H-${ctx.daysToUtbk} UTBK</b>\n\nProgres hari ini: <b>${ctx.todayCount}/${ctx.targetCount} soal</b>. Inget tujuanmu: <i>${ctx.anchorHeadline}</i>.\n\nGas 3 soal pemanasan dulu sekarang!`,
    };
  })();

  if (!process.env.GEMINI_API_KEY) return fallback;

  try {
    const prompt = `Kamu adalah partner akuntabilitas pribadi Faisal yang jujur, tegas, hangat, dan menyentuh hati (BUKAN robot motivasi klise!).
Konteks REAL-TIME Faisal sekarang:
- Jam sekarang: ${ctx.wibHour}:00 WIB (${ctx.isSunday ? 'HARI MINGGU - Fokus Evaluasi & Susun Rencana' : 'Hari Drill'})
- Progres hari ini: ${ctx.todayCount} / ${ctx.targetCount} soal
- Lama idle/tidak gerak: ${ctx.hoursIdle} jam
- Sisa waktu ke UTBK: ${ctx.daysToUtbk} hari
- Subtes paling lemah: ${ctx.weakestSubtes}
- Jangkar Hati (Tujuan Orang Tua & PTN milik Faisal sendiri):
  Headline: "${ctx.anchorHeadline}"
  Alasan pribadi: ${ctx.anchorReasons.map((r, i) => `${i + 1}. ${r}`).join(' | ')}
- Preferensi gaya: ${ctx.tone} | Tingkat ketegasan saat ini: Level ${toneLevel}/3 (1=tegas singkat, 2=tegur realita tajam, 3=tamparan halus menyentuh hati soal membanggakan orang tua & memecah rasa kosong)
${ctx.userMoodMessage ? `- Faisal BARU SAJA curhat di Telegram: "${ctx.userMoodMessage}" -> Balas langsung perasaan dia dengan empati tajam, sadarkan soal orang tuanya, lalu arahkan ke 3 soal pemanasan 3 menit!` : ''}
- Hindari mengulang kalimat dari pesan terakhir ini: ${ctx.recentSnippets.slice(-5).join(' || ') || 'belum ada'}

ATURAN KETAT:
- Bahasa Indonesia santai ("Sal", "lu/kamu" natural kayak kakak/mentor deket yang peduli banget).
- JANGAN toxic/menghina, tapi TEGAS menyadarkan fakta + menyentuh hati soal membanggakan orang tua, dan SELALU tutup dengan ajakan super ringan (cukup klik mulai 3 soal pemanasan sekarang).
- pushTitle <= 55 karakter, pushBody <= 125 karakter.
- telegramMessage pakai HTML sederhana (<b>, <i>) maksimal 4-5 kalimat pendek yang nampol.
- Kembalikan HANYA JSON valid:
{
  "pushTitle": "...",
  "pushBody": "...",
  "telegramMessage": "..."
}`;

    const parsed = (await callGeminiJson([{ text: prompt }], 0.7)) as {
      pushTitle?: string;
      pushBody?: string;
      telegramMessage?: string;
    };
    if (parsed.pushTitle && parsed.pushBody && parsed.telegramMessage) {
      return {
        pushTitle: parsed.pushTitle.slice(0, 70),
        pushBody: parsed.pushBody.slice(0, 160),
        telegramMessage: parsed.telegramMessage,
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function getWibServerNow(): {
  logicalDate: string;
  wibHour: number;
  isSunday: boolean;
  daysToUtbk: (utbkDate: string) => number;
} {
  const nowMs = Date.now();
  const wib = new Date(nowMs + 7 * 60 * 60 * 1000);
  const shifted = new Date(nowMs + 3 * 60 * 60 * 1000); // 04:00 WIB logical boundary
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const logicalDate = `${y}-${m}-${d}`;
  const isSunday = shifted.getUTCDay() === 0;

  return {
    logicalDate,
    wibHour: wib.getUTCHours(),
    isSunday,
    daysToUtbk: (utbkDate: string) => {
      const [uy, um, ud] = (utbkDate || '2027-04-21').split('-').map(Number);
      const targetMs = Date.UTC(uy, (um || 4) - 1, ud || 21);
      const curMs = Date.UTC(y, shifted.getUTCMonth(), shifted.getUTCDate());
      return Math.max(0, Math.round((targetMs - curMs) / (24 * 60 * 60 * 1000)));
    },
  };
}
