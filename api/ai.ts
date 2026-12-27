import { metric } from '@vercel/functions';

const GEMINI_MODEL = 'gemini-2.5-flash';

interface AiPayload {
  action: 'ping' | 'analyze_and_start' | 'next_question' | 'follow_up';
  imageBase64?: string;
  imageMimeType?: string;
  questionText?: string;
  userNote?: string;
  hintSubtes?: string;
  subtes?: string;
  topicName?: string;
  originalQuestionMd?: string;
  coreConceptMd?: string;
  targetLevel?: 1 | 2 | 3 | 4;
  isRemedial?: boolean;
  previousQuestionMd?: string;
  previousMistakeReason?: string;
  questionMarkdown?: string;
  explanationMarkdown?: string;
  userQuestion?: string;
}

async function verifyOwnerToken(authHeader: string | null): Promise<{ ok: boolean; error?: string }> {
  const allowedEmail = (process.env.ALLOWED_EMAIL || 'faisalworkwithai@gmail.com').toLowerCase();
  const firebaseWebApiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  const accessPin = process.env.APP_ACCESS_PIN;

  // Mode 1: Full Cloud Auth — verify Firebase Google Sign-In ID token strictly against ALLOWED_EMAIL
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
      return { ok: false, error: 'Sesi login tidak valid atau kedaluwarsa. Coba muat ulang halaman.' };
    }

    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user || !user.emailVerified || user.email?.toLowerCase() !== allowedEmail) {
      return { ok: false, error: 'Akses ditolak: endpoint AI terkunci khusus pemilik aplikasi.' };
    }
    return { ok: true };
  }

  // Mode 2: Pre-Firebase Quick Deploy — allow if deployed personal app has no Firebase configured yet
  // (optionally guarded by APP_ACCESS_PIN if set in Vercel Environment Variables)
  if (accessPin) {
    return { ok: false, error: 'Masukkan PIN akses atau aktifkan Firebase Auth untuk memakai endpoint AI.' };
  }

  return { ok: true };
}

function buildGeminiBody(payload: AiPayload) {
  if (payload.action === 'follow_up') {
    const prompt = `Kamu adalah tutor UTBK-SNBT pribadi Faisal yang sabar, tajam, dan terstruktur.
Soal yang sedang dikerjakan:
${payload.questionMarkdown || ''}

Pembahasan sebelumnya:
${payload.explanationMarkdown || ''}

Pertanyaan lanjutan Faisal:
${payload.userQuestion || ''}

Jawab dalam Bahasa Indonesia yang santai namun presisi, jelaskan step-by-step bagian yang ditanyakan, dan gunakan LaTeX $...$ untuk rumus matematika.`;

    return {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.35 },
    };
  }

  if (payload.action === 'analyze_and_start') {
    const parts: Array<Record<string, unknown>> = [];
    if (payload.imageBase64 && payload.imageMimeType) {
      parts.push({
        inlineData: {
          mimeType: payload.imageMimeType,
          data: payload.imageBase64,
        },
      });
    }
    parts.push({
      text: `Kamu adalah tutor ahli UTBK-SNBT Indonesia. Tugasmu:
1. Baca dan analisis soal UTBK yang diberikan siswa (dari gambar dan/atau teks).
2. Identifikasi subtes SNBT, topik spesifik, dan konsep inti / trik cepatnya.
3. Buat soal LATIHAN LEVEL 1 (Clone A: struktur logika & rumus 100% identik dengan soal asli, HANYA ganti angka/objek supaya siswa menguasai mekanik dasarnya dulu).
${payload.questionText ? `Teks soal dari siswa:\n${payload.questionText}\n` : ''}${payload.userNote ? `Bagian yang bikin bingung: ${payload.userNote}\n` : ''}${payload.hintSubtes ? `Perkiraan subtes: ${payload.hintSubtes}\n` : ''}
ATURAN KETAT:
- Bahasa Indonesia (kecuali jika subtes LBE maka soal & opsi dalam Bahasa Inggris, pembahasan tetap Bahasa Indonesia).
- Semua rumus/pecahan/notasi matematika wajib memakai LaTeX $...$ atau $$...$$.
- Pastikan perhitungan 100% akurat dan kunci jawaban pasti ada di opsi A-E!
- Kembalikan HANYA JSON valid dengan skema persis berikut:
{
  "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE",
  "topicName": "Nama bab spesifik",
  "sourceSummary": "Ringkasan 1 kalimat tipe soal ini",
  "originalQuestionMd": "Transkrip bersih soal asli (dengan LaTeX)",
  "coreConceptMd": "Konsep kunci & rumus/strategi cepat (2-4 baris)",
  "question": {
    "level": 1,
    "levelLabel": "Level 1 • Clone A (Ganti Angka)",
    "isRemedial": false,
    "questionMarkdown": "Teks soal Level 1",
    "options": [
      {"label":"A","text":"..."},
      {"label":"B","text":"..."},
      {"label":"C","text":"..."},
      {"label":"D","text":"..."},
      {"label":"E","text":"..."}
    ],
    "correctOption": "A" | "B" | "C" | "D" | "E",
    "hint": "Petunjuk langkah pertama tanpa membocorkan jawaban",
    "explanationMarkdown": "Pembahasan step-by-step runtut & mudah dipahami",
    "conceptTag": "Tag konsep singkat"
  }
}`,
    });

    return {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    };
  }

  const targetLevel = payload.targetLevel ?? 2;
  const levelSpecs: Record<number, { label: string; rule: string }> = {
    1: {
      label: 'Level 1 • Clone A (Ganti Angka)',
      rule: 'Struktur & rumus 100% sama dengan soal asli, hanya ganti angka/nama objek.',
    },
    2: {
      label: 'Level 2 • Clone B (Konteks Baru)',
      rule: 'Rumus/konsep sama, ganti konteks cerita & angka agar siswa tidak sekadar menghafal pola posisi.',
    },
    3: {
      label: 'Level 3 • Twist (Modifikasi Ringan)',
      rule: 'Modifikasi soal secara ringan: tambah 1 syarat/kendala baru atau balik variabel yang ditanyakan.',
    },
    4: {
      label: 'Level 4 • HOTS UTBK',
      rule: 'Varian sulit berstandar UTBK HOTS: multi-langkah, menggabungkan syarat tambahan, dengan opsi pengecoh yang realistis.',
    },
  };
  const spec = levelSpecs[targetLevel] || levelSpecs[2];

  const prompt = `Kamu adalah tutor ahli UTBK-SNBT Indonesia. Buat 1 soal latihan lanjutan untuk Mastery Ladder siswa.
Subtes: ${payload.subtes || 'PM'} | Topik: ${payload.topicName || 'UTBK'}
Soal asli referensi:
${payload.originalQuestionMd || ''}

Konsep inti:
${payload.coreConceptMd || ''}

Target Level: ${spec.label}
Panduan tingkat kesulitan: ${spec.rule}
${
  payload.isRemedial
    ? `MODE REMEDIAL AKTIF! Siswa baru saja salah atau menandai 'masih ragu' pada soal berikut:
"${payload.previousQuestionMd || ''}"
Catatan: ${payload.previousMistakeReason || 'belum mantap'}.
Buat soal PENGUATAN BARU di Level ${targetLevel} yang menargetkan kelemahan tersebut dengan angka/konteks baru agar siswa benar-benar paham sebelum naik level!`
    : ''
}

ATURAN KETAT:
- Cek ulang perhitungan matematika dua kali — jawaban akhir WAJIB 100% benar dan sesuai tepat satu opsi A-E!
- Gunakan LaTeX $...$ untuk semua rumus matematika.
- Kembalikan HANYA JSON valid:
{
  "question": {
    "level": ${targetLevel},
    "levelLabel": "${payload.isRemedial ? `Level ${targetLevel} • Penguatan Remedial` : spec.label}",
    "isRemedial": ${payload.isRemedial ? 'true' : 'false'},
    "questionMarkdown": "...",
    "options": [
      {"label":"A","text":"..."},
      {"label":"B","text":"..."},
      {"label":"C","text":"..."},
      {"label":"D","text":"..."},
      {"label":"E","text":"..."}
    ],
    "correctOption": "A" | "B" | "C" | "D" | "E",
    "hint": "Petunjuk langkah pertama tanpa membocorkan jawaban",
    "explanationMarkdown": "Pembahasan step-by-step lengkap",
    "conceptTag": "Tag konsep singkat"
  }
}`;

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.45,
      responseMimeType: 'application/json',
    },
  };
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
    throw new Error('Format respons AI kurang rapi. Silakan klik coba lagi ya.');
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let actionTag = 'unknown';

  try {
    const authCheck = await verifyOwnerToken(request.headers.get('authorization'));
    if (!authCheck.ok) {
      metric('ai_ladder.requests', 1, { outcome: 'unauthorized', action: actionTag });
      return Response.json({ error: authCheck.error }, { status: 401 });
    }

    const geminiApiKey = process.env.GEMINI_API_KEY;
    if (!geminiApiKey) {
      metric('ai_ladder.requests', 1, { outcome: 'misconfigured', action: actionTag });
      return Response.json(
        { error: 'GEMINI_API_KEY belum disetel di Vercel Environment Variables.' },
        { status: 500 }
      );
    }

    const payload = (await request.json()) as AiPayload;
    actionTag = payload.action || 'unknown';

    if (actionTag === 'ping') {
      metric('ai_ladder.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json({ ok: true, model: GEMINI_MODEL, source: 'vercel_env' });
    }

    if (!['analyze_and_start', 'next_question', 'follow_up'].includes(actionTag)) {
      metric('ai_ladder.requests', 1, { outcome: 'bad_request', action: actionTag });
      return Response.json({ error: 'Action tidak dikenal.' }, { status: 400 });
    }

    const body = buildGeminiBody(payload);
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );

    if (!geminiRes.ok) {
      const errDetail = await geminiRes.text().catch(() => '');
      console.error('Gemini API failure:', geminiRes.status, errDetail.slice(0, 300));
      metric('ai_ladder.requests', 1, { outcome: 'upstream_error', action: actionTag });
      return Response.json(
        { error: `Gemini API gagal (${geminiRes.status}). Coba lagi sebentar lagi.` },
        { status: 502 }
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      metric('ai_ladder.requests', 1, { outcome: 'empty_response', action: actionTag });
      return Response.json({ error: 'AI tidak mengembalikan hasil. Coba lagi.' }, { status: 502 });
    }

    if (payload.action === 'follow_up') {
      metric('ai_ladder.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json({ answerMarkdown: rawText });
    }

    const parsed = safeParseAiJson(rawText);
    metric('ai_ladder.requests', 1, { outcome: 'success', action: actionTag });
    return Response.json(parsed);
  } catch (err) {
    console.error('Error in /api/ai:', err);
    metric('ai_ladder.requests', 1, { outcome: 'error', action: actionTag });
    return Response.json(
      { error: err instanceof Error ? err.message : 'Terjadi kesalahan pada server AI.' },
      { status: 500 }
    );
  } finally {
    metric('ai_ladder.duration_ms', Math.round(performance.now() - startedAt), {
      action: actionTag,
    });
  }
}
