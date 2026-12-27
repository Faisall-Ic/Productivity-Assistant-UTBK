import type { LadderQuestion, SubtesCode } from '../types/models';

export interface AnalyzeLadderRequest {
  action: 'analyze_and_start';
  imageBase64?: string;
  imageMimeType?: string;
  questionText?: string;
  userNote?: string;
  hintSubtes?: SubtesCode;
}

export interface AnalyzeLadderResponse {
  subtes: SubtesCode;
  topicName: string;
  sourceSummary: string;
  originalQuestionMd: string;
  coreConceptMd: string;
  question: LadderQuestion;
}

export interface NextQuestionRequest {
  action: 'next_question';
  subtes: SubtesCode;
  topicName: string;
  originalQuestionMd: string;
  coreConceptMd: string;
  targetLevel: 1 | 2 | 3 | 4;
  isRemedial: boolean;
  previousQuestionMd?: string;
  previousMistakeReason?: string;
}

export interface NextQuestionResponse {
  question: LadderQuestion;
}

export interface FollowUpRequest {
  action: 'follow_up';
  questionMarkdown: string;
  explanationMarkdown: string;
  userQuestion: string;
}

export interface FollowUpResponse {
  answerMarkdown: string;
}

type AiRequest = AnalyzeLadderRequest | NextQuestionRequest | FollowUpRequest;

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
    // ignore storage quota errors
  }
}

async function callDirectGeminiDev(payload: AiRequest, apiKey: string): Promise<unknown> {
  const model = 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  if (payload.action === 'follow_up') {
    const prompt = `Kamu adalah tutor UTBK-SNBT pribadi Faisal yang ramah, jelas, dan to-the-point.
Soal: ${payload.questionMarkdown}
Pembahasan sebelumnya: ${payload.explanationMarkdown}
Pertanyaan lanjutan Faisal: ${payload.userQuestion}
Jawab dalam Bahasa Indonesia yang mudah dipahami, gunakan LaTeX $...$ untuk rumus matematika, fokus menjawab bagian yang bikin bingung secara bertahap.`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini API error (${res.status}). Pastikan API key valid.`);
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? 'Maaf, gagal memuat penjelasan.';
    return { answerMarkdown: text };
  }

  const parts: Array<Record<string, unknown>> = [];
  if (payload.action === 'analyze_and_start') {
    if (payload.imageBase64 && payload.imageMimeType) {
      parts.push({
        inlineData: { mimeType: payload.imageMimeType, data: payload.imageBase64 },
      });
    }
    parts.push({
      text: `Kamu adalah tutor ahli UTBK-SNBT Indonesia. Analisis soal yang diberikan siswa berikut ini lalu buat soal LATIHAN LEVEL 1 (Clone A: struktur & konsep 100% sama dengan soal asli, HANYA ganti angka/objek supaya siswa menguasai polanya dulu).
${payload.questionText ? `Teks soal: ${payload.questionText}\n` : ''}${payload.userNote ? `Catatan kesulitan siswa: ${payload.userNote}\n` : ''}${payload.hintSubtes ? `Perkiraan subtes: ${payload.hintSubtes}\n` : ''}
ATURAN WAJIB:
- Gunakan Bahasa Indonesia (kecuali jika subtes LBE maka soal dalam Bahasa Inggris, pembahasan tetap Bahasa Indonesia).
- Gunakan LaTeX $...$ untuk semua rumus/pecahan/notasi matematika.
- Kembalikan HANYA JSON valid dengan struktur persis ini:
{
  "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE",
  "topicName": "Nama bab/topik spesifik (misal: Permutasi & Kombinasi)",
  "sourceSummary": "Ringkasan 1 kalimat inti tipe soal",
  "originalQuestionMd": "Transkrip rapi soal asli (termasuk LaTeX)",
  "coreConceptMd": "Konsep kunci & rumus/trik cepat menjawab tipe soal ini (2-4 baris)",
  "question": {
    "level": 1,
    "levelLabel": "Level 1 • Clone A (Ganti Angka)",
    "isRemedial": false,
    "questionMarkdown": "Teks soal level 1 lengkap dengan LaTeX",
    "options": [
      {"label":"A","text":"..."},
      {"label":"B","text":"..."},
      {"label":"C","text":"..."},
      {"label":"D","text":"..."},
      {"label":"E","text":"..."}
    ],
    "correctOption": "A" | "B" | "C" | "D" | "E",
    "hint": "Petunjuk langkah pertama tanpa membocorkan jawaban akhir",
    "explanationMarkdown": "Pembahasan step-by-step yang sangat jelas & runtut",
    "conceptTag": "Tag konsep spesifik"
  }
}`,
    });
  } else {
    const levelGuides: Record<number, string> = {
      1: 'Level 1 • Clone A (Ganti Angka): struktur & rumus sama persis dengan soal asli, hanya ganti angka.',
      2: 'Level 2 • Clone B (Konteks Baru): rumus inti sama, ubah cerita/konteks & angka agar siswa tidak sekadar menghafal posisi angka.',
      3: 'Level 3 • Twist (Modifikasi Ringan): tambah 1 syarat/kendala baru atau balik besaran yang ditanyakan.',
      4: 'Level 4 • HOTS UTBK: varian kompleks multi-langkah berstandar soal sulit UTBK asli dengan pengecoh realistis.',
    };
    parts.push({
      text: `Kamu adalah tutor ahli UTBK-SNBT Indonesia. Buat 1 soal latihan lanjutan untuk siswa.
Subtes: ${payload.subtes} | Topik: ${payload.topicName}
Soal asli referensi: ${payload.originalQuestionMd}
Konsep inti: ${payload.coreConceptMd}
Target tingkat: ${levelGuides[payload.targetLevel]}
${payload.isRemedial ? `MODE REMEDIAL AKTIF! Siswa tadi salah atau masih ragu di soal: "${payload.previousQuestionMd ?? ''}". Alasan: "${payload.previousMistakeReason ?? 'belum mantap'}". Buat soal PENGUATAN BARU di Level ${payload.targetLevel} yang sedikit berbeda angkanya dan membidik celah kesalahannya!` : ''}
Pastikan perhitungan matematika 100% akurat dan kunci jawaban benar-benar cocok dengan salah satu opsi A-E!
Kembalikan HANYA JSON valid:
{
  "question": {
    "level": ${payload.targetLevel},
    "levelLabel": "${payload.isRemedial ? `Level ${payload.targetLevel} • Penguatan Remedial` : levelGuides[payload.targetLevel].split(':')[0]}",
    "isRemedial": ${payload.isRemedial ? 'true' : 'false'},
    "questionMarkdown": "...",
    "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."},{"label":"E","text":"..."}],
    "correctOption": "A" | "B" | "C" | "D" | "E",
    "hint": "...",
    "explanationMarkdown": "...",
    "conceptTag": "..."
  }
}`,
    });
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.45,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API gagal (${res.status}): ${errText.slice(0, 140)}`);
  }
  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Gemini tidak mengembalikan jawaban.');
  return safeParseAiJson(rawText);
}

function safeParseAiJson(raw: string): unknown {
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
    throw new Error('Format respons AI kurang rapi. Coba klik lagi ya.');
  }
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
        message: `Server AI Vercel aktif (${data.model || 'gemini-2.5-flash'}) — siap dipakai di iPhone & laptop!`,
      };
    }
    if (res.status !== 404) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        source: 'none',
        message: err.error || `Server AI mengembalikan status ${res.status}.`,
      };
    }
  } catch {
    // local dev without serverless function
  }

  const localKey = getLocalGeminiKey();
  if (localKey) {
    return {
      ok: true,
      source: 'local_key',
      message: 'Gemini API Key lokal tersimpan & siap dipakai untuk tes lokal.',
    };
  }
  return {
    ok: false,
    source: 'none',
    message: 'Belum ada koneksi AI. Tempel Gemini API Key di kolom atas (lokal) atau set GEMINI_API_KEY di Vercel.',
  };
}

export async function callAiApi<T>(payload: AiRequest, idToken: string | null): Promise<T> {
  // 1. Try production Vercel Serverless Function `/api/ai` first
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;

    const res = await fetch('/api/ai', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      return (await res.json()) as T;
    }

    // If running local `vite dev` without `vercel dev`, `/api/ai` returns 404
    if (res.status !== 404) {
      const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(errData.error || `AI request failed (${res.status})`);
    }
  } catch (err) {
    // Only fall through to direct dev key on network/404 local dev
    if (err instanceof Error && !err.message.includes('Failed to fetch') && !err.message.includes('404')) {
      throw err;
    }
  }

  // 2. Fallback for local dev preview: use optional Gemini API key saved in Settings
  const localKey = getLocalGeminiKey();
  if (localKey) {
    return (await callDirectGeminiDev(payload, localKey)) as T;
  }

  throw new Error(
    'Endpoint /api/ai belum aktif di lokal. Deploy ke Vercel (set GEMINI_API_KEY) atau masukkan Gemini API Key gratis di menu Settings -> Gemini API Key untuk tes lokal!'
  );
}
