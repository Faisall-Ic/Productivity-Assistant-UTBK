import { metric } from '@vercel/functions';
import {
  callGeminiJson,
  callGeminiText,
  pingGeminiModel,
  verifyOwnerToken,
} from './_lib/serverHelpers.js';

interface PageImageInput {
  pageNumber: number;
  base64: string;
  mimeType: string;
  text?: string;
}

interface AiV2Payload {
  action:
    | 'ping'
    | 'parse_command'
    | 'generate_batch'
    | 'escalate_3_levels'
    | 'verify_key'
    | 'follow_up'
    | 'detect_toc'
    | 'analyze_mistake'
    | 'sunday_strategist';
  // parse_command
  userPrompt?: string;
  availableResources?: Array<{
    id: string;
    title: string;
    subtes: string;
    sections: Array<{ label: string; startPage: number; endPage: number }>;
  }>;
  lastSessionSummary?: {
    questionNumbers: number[];
    wrongNumbers: number[];
    resourceTitle?: string;
    sectionLabel?: string;
  };
  // generate_batch
  subtes?: string;
  count?: number;
  hotsCount?: number;
  topicHint?: string;
  phase?: 'free' | 'v1_screening' | 'microstart';
  pageImages?: PageImageInput[];
  // escalate_3_levels
  originalQuestionMd?: string;
  sourceQuestionNumber?: number;
  userMistakeNote?: string;
  // verify_key & follow_up
  questionMarkdown?: string;
  options?: Array<{ label: string; text: string }>;
  claimedCorrectOption?: string;
  explanationMarkdown?: string;
  userQuestion?: string;
  // detect_toc
  tocSampleText?: string;
  pageCount?: number;
  // analyze_mistake
  imageBase64?: string;
  imageMimeType?: string;
  mistakeText?: string;
  hintSubtes?: string;
  // sunday_strategist
  weeklyStatsBySubtes?: Record<string, { total: number; correct: number }>;
  wrongTopics?: Array<{ subtes: string; topicName: string; sourceLabel: string }>;
  daysToUtbk?: number;
  upcomingWeekDays?: Array<{ dayName: string; dateIso: string }>;
  defaultDailyTarget?: number;
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let actionTag = 'unknown';

  try {
    const authCheck = await verifyOwnerToken(request.headers.get('authorization'));
    if (!authCheck.ok) {
      metric('ai_v2.requests', 1, { outcome: 'unauthorized', action: actionTag });
      return Response.json({ error: authCheck.error }, { status: 401 });
    }

    if (!process.env.GEMINI_API_KEY) {
      metric('ai_v2.requests', 1, { outcome: 'misconfigured', action: actionTag });
      return Response.json(
        { error: 'GEMINI_API_KEY belum disetel di Vercel Environment Variables.' },
        { status: 500 }
      );
    }

    const payload = (await request.json()) as AiV2Payload;
    actionTag = payload.action || 'unknown';

    if (actionTag === 'ping') {
      const live = await pingGeminiModel();
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json({ ok: true, model: live.model, source: 'vercel_env' });
    }

    // -------------------------------------------------------------------------
    // 1. PARSE NATURAL LANGUAGE COMMAND BAR
    // -------------------------------------------------------------------------
    if (actionTag === 'parse_command') {
      const prompt = `Kamu adalah router perintah pintar untuk aplikasi UTBK-SNBT Indonesia milik Faisal.
Tafsirkan perintah bahasa natural berikut dan petakan ke intent terstruktur.

PERINTAH SISWA:
"${payload.userPrompt || ''}"

DAFTAR E-BOOK / BANK SOAL YANG TERSEDIA:
${JSON.stringify(payload.availableResources || [], null, 2)}

RINGKASAN SESI TERAKHIR (jika ada):
${JSON.stringify(payload.lastSessionSummary || null)}

ATURAN ROUTING:
1. Jika siswa meminta eskalasi / generate ulang nomor tertentu dari sesi sebelumnya (mis. "ulang nomor 3 dan 7 jadi 3 varian", "hajar yang salah jadi 3 level") -> intent = "escalate_3level", isi targetNumbers (contoh [3, 7]; jika "yang salah" pakai wrongNumbers dari sesi terakhir).
2. Jika siswa menyebut nama e-book/file/ALTO/modul yang ada di daftar E-BOOK -> intent = "ebook_phase1", cocokkan resourceId dan sectionLabel seakurat mungkin (case-insensitive, toleran typo seperti "pk 4" cocok dengan "PK 4"). Jika nama buku ketemu tapi nama bab/bagian tidak ada di daftar sections, tetap isi resourceId dan isi sectionQuery sesuai yang disebut user agar UI bisa menawarkan pilihan halaman.
3. Selain itu (mis. "cari soal latihan PU sebanyak 10 soal dan 5 diantaranya soal HOTS", "kasih 5 soal PM peluang") -> intent = "free_generate", isi subtes ("PM"|"PK"|"PU"|"PPU"|"PBM"|"LBI"|"LBE"|"MIXED"), count (1..15, default 5), hotsCount (0..count, default 0), topicHint.
4. Kembalikan HANYA JSON valid:
{
  "intent": "free_generate" | "ebook_phase1" | "escalate_3level",
  "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE" | "MIXED",
  "count": 5,
  "hotsCount": 0,
  "topicHint": "...",
  "resourceId": null,
  "sectionLabel": null,
  "sectionQuery": null,
  "targetNumbers": [],
  "assistantReply": "Kalimat singkat 1 baris ramah mengonfirmasi apa yang akan dibuat."
}`;

      const parsed = await callGeminiJson([{ text: prompt }], 0.15);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 2. GENERATE BATCH (FREE QUIZ / MICROSTART / E-BOOK PHASE 1 VARIAN 1)
    // -------------------------------------------------------------------------
    if (actionTag === 'generate_batch') {
      const count = Math.min(10, Math.max(1, Number(payload.count) || 5));
      const hotsCount = Math.min(count, Math.max(0, Number(payload.hotsCount) || 0));
      const subtes = payload.subtes || 'PU';
      const phase = payload.phase || 'free';
      const parts: Array<Record<string, unknown>> = [];

      if (payload.pageImages && payload.pageImages.length > 0) {
        for (const img of payload.pageImages.slice(0, 5)) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType || 'image/jpeg',
              data: img.base64,
            },
          });
        }
      }

      const extractedTexts = (payload.pageImages || [])
        .filter((p) => p.text)
        .map((p) => `[Halaman ${p.pageNumber}] ${p.text}`)
        .join('\n')
        .slice(0, 5000);

      const prompt =
        phase === 'v1_screening'
          ? `Kamu adalah tutor ahli UTBK-SNBT Indonesia.
TUGAS FASE 1 (SCREENING VARIAN 1):
1. Baca seluruh soal UTBK yang terlihat pada gambar/teks halaman E-Book terlampir (maksimal ${count} soal pertama yang jelas terbaca).
2. Untuk SETIAP soal asli yang ditemukan (nomor 1, 2, 3, ...), buat tepat 1 soal **Varian 1 (Ubah Angka Saja)**: struktur logika, konsep, & rumus 100% IDENTIK dengan soal asli, HANYA ganti angka / nama objek supaya siswa terlatih tanpa sekadar menghafal jawaban buku.
3. Simpan transkrip soal asli di field "originalQuestionMd" agar nanti siswa bisa memilih nomor tertentu untuk dieskalasi ke 3 level!
${extractedTexts ? `\nTeks bantu dari PDF:\n${extractedTexts}\n` : ''}
ATURAN KETAT:
- Bahasa Indonesia (kecuali jika subtes LBE maka soal & opsi Bahasa Inggris, pembahasan tetap Bahasa Indonesia).
- WAJIB gunakan LaTeX $...$ untuk semua rumus/pecahan/notasi matematika.
- WAJIB kerjakan hitungan step-by-step di field "scratchpadVerification" DULU sebelum menentukan opsi A-E dan "correctOption" agar 100% akurat!
- Kembalikan HANYA JSON valid:
{
  "questions": [
    {
      "sourceQuestionNumber": 1,
      "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE",
      "topicName": "Nama bab spesifik",
      "variantTag": "Varian 1 • Ubah Angka",
      "isHots": false,
      "originalQuestionMd": "Transkrip ringkas soal asli dari e-book",
      "scratchpadVerification": "Hitung ulang langkah demi langkah untuk memastikan kunci 100% benar",
      "questionMarkdown": "Teks soal Varian 1 lengkap dengan LaTeX",
      "options": [
        {"label":"A","text":"..."},
        {"label":"B","text":"..."},
        {"label":"C","text":"..."},
        {"label":"D","text":"..."},
        {"label":"E","text":"..."}
      ],
      "correctOption": "A" | "B" | "C" | "D" | "E",
      "hint": "Petunjuk langkah 1 tanpa membocorkan jawaban",
      "explanationMarkdown": "Pembahasan step-by-step jelas & runtut"
    }
  ]
}`
          : `Kamu adalah pembuat soal profesional UTBK-SNBT Indonesia (standar SNPMB 2027).
TUGAS: Buat tepat ${count} soal pilihan ganda berkualitas tinggi.
- Subtes: ${subtes === 'MIXED' ? 'Campuran 7 subtes (PM, PK, PU, PPU, PBM, LBI, LBE)' : subtes}
- Mode: ${phase === 'microstart' ? 'PEMANASAN CEPAT (mudah-sedang, ringkas, menyenangkan buat memecah mager!)' : 'LATIHAN DRILL'}
- Komposisi HOTS: Tepat **${hotsCount} soal** berlevel **HOTS** (beri isHots: true dan variantTag: "HOTS") dan **${count - hotsCount} soal** standar UTBK (beri isHots: false dan variantTag: "${phase === 'microstart' ? 'Pemanasan' : 'Standar'}").
${payload.topicHint ? `- Fokus topik / instruksi khusus: ${payload.topicHint}` : ''}

ATURAN KETAT:
- Bahasa Indonesia (khusus subtes LBE: teks soal & opsi dalam Bahasa Inggris, pembahasan Bahasa Indonesia).
- WAJIB gunakan LaTeX $...$ untuk semua rumus/pecahan/notasi matematika.
- WAJIB kerjakan hitungan & cek logika di "scratchpadVerification" DULU sebelum menentukan opsi A-E dan "correctOption" — pastikan tepat 1 jawaban benar & ada di opsi A-E!
- Kembalikan HANYA JSON valid:
{
  "questions": [
    {
      "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE",
      "topicName": "Nama topik spesifik",
      "variantTag": "Standar" | "HOTS" | "Pemanasan",
      "isHots": false,
      "scratchpadVerification": "Verifikasi jawaban secara matematis/logis",
      "questionMarkdown": "Teks soal lengkap",
      "options": [
        {"label":"A","text":"..."},
        {"label":"B","text":"..."},
        {"label":"C","text":"..."},
        {"label":"D","text":"..."},
        {"label":"E","text":"..."}
      ],
      "correctOption": "A" | "B" | "C" | "D" | "E",
      "hint": "Petunjuk langkah pertama tanpa membocorkan jawaban",
      "explanationMarkdown": "Pembahasan step-by-step jelas"
    }
  ]
}`;

      parts.push({ text: prompt });
      const parsed = await callGeminiJson(parts, 0.35);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 3. PHASE 2 — 3-LEVEL ESCALATION (TERTANAM PERMANEN DI GEMINI!)
    //    Level 1: Ubah Angka -> Level 2: Ubah Sedikit -> Level 3: Ubah Banyak (HOTS)
    // -------------------------------------------------------------------------
    if (actionTag === 'escalate_3_levels') {
      const prompt = `Kamu adalah tutor ahli UTBK-SNBT Indonesia.
TUGAS FASE 2 (ESKALASI 3 LEVEL BERTINGKAT — WAJIB 3 SOAL):
Berdasarkan soal referensi berikut, buatkan TEPAT 3 SOAL variasi bertingkat untuk membuat siswa benar-benar menguasai konsepnya:

SOAL REFERENSI (${payload.subtes || 'UTBK'}):
${payload.originalQuestionMd || ''}
${payload.userMistakeNote ? `Catatan kesalahan siswa: ${payload.userMistakeNote}` : ''}

ATURAN KETAT 3 LEVEL (WAJIB DIIKUTI):
1. **Level 1 (escalationLevel: 1, variantTag: "Level 1 • Ubah Angka", isHots: false)**:
   Struktur, rumus, dan langkah penyelesaian 100% SAMA PERSIS dengan soal referensi — HANYA ubah angka / nama objek.
2. **Level 2 (escalationLevel: 2, variantTag: "Level 2 • Ubah Sedikit", isHots: false)**:
   Konsep inti sama, tetapi ubah konteks cerita ATAU tambahkan/balikkan 1 syarat ringan sehingga siswa tidak sekadar menghafal posisi angka.
3. **Level 3 (escalationLevel: 3, variantTag: "Level 3 • Ubah Banyak (HOTS)", isHots: true)**:
   Modifikasi besar berstandar HOTS UTBK asli: multi-langkah, menggabungkan syarat tambahan/jebakan konseptual, dengan 5 opsi pengecoh yang realistis.

ATURAN AKURASI:
- Bahasa Indonesia (kecuali LBE -> soal & opsi Bahasa Inggris, pembahasan Bahasa Indonesia).
- WAJIB gunakan LaTeX $...$ untuk rumus matematika.
- WAJIB verifikasi perhitungan di "scratchpadVerification" DULU untuk tiap soal!
- Kembalikan HANYA JSON valid:
{
  "questions": [
    {
      "escalationLevel": 1,
      "subtes": "${payload.subtes || 'PM'}",
      "topicName": "Nama topik",
      "variantTag": "Level 1 • Ubah Angka",
      "isHots": false,
      "scratchpadVerification": "...",
      "questionMarkdown": "...",
      "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."},{"label":"E","text":"..."}],
      "correctOption": "A",
      "hint": "...",
      "explanationMarkdown": "..."
    },
    {
      "escalationLevel": 2,
      "subtes": "${payload.subtes || 'PM'}",
      "topicName": "Nama topik",
      "variantTag": "Level 2 • Ubah Sedikit",
      "isHots": false,
      "scratchpadVerification": "...",
      "questionMarkdown": "...",
      "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."},{"label":"E","text":"..."}],
      "correctOption": "B",
      "hint": "...",
      "explanationMarkdown": "..."
    },
    {
      "escalationLevel": 3,
      "subtes": "${payload.subtes || 'PM'}",
      "topicName": "Nama topik",
      "variantTag": "Level 3 • Ubah Banyak (HOTS)",
      "isHots": true,
      "scratchpadVerification": "...",
      "questionMarkdown": "...",
      "options": [{"label":"A","text":"..."},{"label":"B","text":"..."},{"label":"C","text":"..."},{"label":"D","text":"..."},{"label":"E","text":"..."}],
      "correctOption": "C",
      "hint": "...",
      "explanationMarkdown": "..."
    }
  ]
}`;

      const parsed = await callGeminiJson([{ text: prompt }], 0.35);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 4. INDEPENDENT KEY VERIFIER ("⚠️ Kunci Aneh? Cek Ulang")
    // -------------------------------------------------------------------------
    if (actionTag === 'verify_key') {
      const prompt = `Kamu adalah auditor soal UTBK independen. Selesaikan soal ini dari nol TANPA terpengaruh kunci sebelumnya, lalu cek apakah kunci sebelumnya benar atau keliru!

SOAL:
${payload.questionMarkdown || ''}

OPSI:
${(payload.options || []).map((o) => `${o.label}. ${o.text}`).join('\n')}

KUNCI YANG DIKLAIM SEBELUMNYA: ${payload.claimedCorrectOption || '?'}

Kembalikan HANYA JSON valid:
{
  "isKeyCorrect": true | false,
  "verifiedOption": "A" | "B" | "C" | "D" | "E",
  "verdictNote": "Penjelasan 1 kalimat apakah kunci sebelumnya benar atau sudah dikoreksi.",
  "correctedExplanationMd": "Pembahasan step-by-step yang sudah 100% terverifikasi dengan LaTeX $...$."
}`;

      const parsed = await callGeminiJson([{ text: prompt }], 0.15);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 5. FOLLOW-UP TUTOR QUESTION
    // -------------------------------------------------------------------------
    if (actionTag === 'follow_up') {
      const prompt = `Kamu adalah tutor UTBK-SNBT pribadi Faisal yang santai, sabar, tapi tajam.
SOAL:
${payload.questionMarkdown || ''}

PEMBAHASAN SEBELUMNYA:
${payload.explanationMarkdown || ''}

PERTANYAAN FAISAL:
${payload.userQuestion || ''}

Jawab dalam Bahasa Indonesia yang mudah dicerna, jelaskan langsung bagian yang bikin bingung langkah demi langkah, pakai LaTeX $...$ untuk rumus.`;

      const answerMarkdown = await callGeminiText([{ text: prompt }], 0.35);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json({ answerMarkdown });
    }

    // -------------------------------------------------------------------------
    // 6. SMART TOC / CHAPTER DETECTOR FOR LARGE PDFs
    // -------------------------------------------------------------------------
    if (actionTag === 'detect_toc') {
      const prompt = `Ekstrak daftar bab / paket / bagian (misal "PK 1", "PK 4", "Bab 2 Peluang") beserta perkiraan halaman mulai & akhirnya dari potongan teks halaman awal e-book PDF (${payload.pageCount || '?'} total halaman).
TEKS AWAL PDF:
${(payload.tocSampleText || '').slice(0, 6000)}

Jika tidak ada daftar isi yang jelas, buat 1-3 pembagian masuk akal atau kembalikan array kosong.
Kembalikan HANYA JSON valid:
{
  "sections": [
    { "label": "PK 1 - Aljabar", "startPage": 1, "endPage": 10 }
  ]
}`;
      const parsed = await callGeminiJson([{ text: prompt }], 0.15);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 7. ANALYZE EXTERNAL MISTAKE (PHOTO / SCREENSHOT / TEXT FROM TRYOUT/BOOK)
    // -------------------------------------------------------------------------
    if (actionTag === 'analyze_mistake') {
      const parts: Array<Record<string, unknown>> = [];
      if (payload.imageBase64 && payload.imageMimeType) {
        parts.push({
          inlineData: { mimeType: payload.imageMimeType, data: payload.imageBase64 },
        });
      }
      parts.push({
        text: `Kamu adalah tutor UTBK-SNBT. Analisis soal salah yang dimasukkan siswa dari luar web (Tryout/ALTO/buku cetak).
${payload.mistakeText ? `Teks soal:\n${payload.mistakeText}\n` : ''}${payload.hintSubtes ? `Perkiraan subtes: ${payload.hintSubtes}\n` : ''}
Kembalikan HANYA JSON valid:
{
  "subtes": "PM" | "PK" | "PU" | "PPU" | "PBM" | "LBI" | "LBE",
  "topicName": "Nama bab/topik spesifik",
  "questionMarkdown": "Transkrip bersih soal (dengan LaTeX $...$)",
  "coreConceptMd": "Konsep inti & alasan jebakan yang sering bikin salah (2-3 kalimat)",
  "correctAnswerNote": "Jawaban benar & kunci langkah cepatnya"
}`,
      });
      const parsed = await callGeminiJson(parts, 0.25);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    // -------------------------------------------------------------------------
    // 8. SUNDAY WEEKLY STRATEGIST (EVALUASI MINGGU -> RENCANA SENIN-SABTU)
    // -------------------------------------------------------------------------
    if (actionTag === 'sunday_strategist') {
      const prompt = `Kamu adalah coach strategis UTBK-SNBT pribadi Faisal. Sekarang HARI MINGGU (Evaluasi Mingguan).
Analisis performa minggu ini secara JUJUR & TAJAM, lalu susun rencana 6 hari ke depan (Senin–Sabtu) dan rekomendasi sumber soal yang perlu dicari hari ini!

DATA MINGGU INI:
- Sisa waktu ke UTBK: ${payload.daysToUtbk ?? 100} hari
- Target soal harian standar: ${payload.defaultDailyTarget ?? 50} soal/hari
- Statistik 7 Subtes minggu ini: ${JSON.stringify(payload.weeklyStatsBySubtes || {})}
- Daftar topik soal salah minggu ini: ${JSON.stringify((payload.wrongTopics || []).slice(0, 25))}
- Tanggal Senin–Sabtu depan: ${JSON.stringify(payload.upcomingWeekDays || [])}

ATURAN:
- WAJIB sebut angka nyata subtes yang lemah/kosong vs yang sudah kuat di "diagnosisMd" (2-4 kalimat tajam, tidak generik!).
- Tentukan "strategyType": "focused" (jika ada 2-3 subtes yang tertinggal/akurasi <65%, rekomendasikan fokus berat sebelah 60:40) atau "balanced" (jika relatif merata).
- Susun "dailyTargets" persis 6 entri sesuai upcomingWeekDays (masing-masing 1-2 focusSubtes, targetSoal 40-60, dan focusNote konkret).
- Susun 3-5 "recommendedSources" berisi topik spesifik & kata kunci pencarian e-book/latihan yang bagus dicari Faisal hari Minggu ini!
- Kembalikan HANYA JSON valid:
{
  "diagnosisMd": "...",
  "strategyType": "focused" | "balanced",
  "dailyTargets": [
    {
      "dayName": "Senin",
      "dateIso": "2027-01-04",
      "focusSubtes": ["PK", "PM"],
      "targetSoal": 50,
      "focusNote": "Hajar aljabar & peluang + eskalasi 3 level"
    }
  ],
  "recommendedSources": [
    {
      "subtes": "PK",
      "topic": "Fungsi & Persamaan Kuadrat",
      "searchTip": "Cari paket 'Bank Soal PK HOTS SNBT 2026-2027' atau modul ALTO PK bagian fungsi"
    }
  ]
}`;

      const parsed = await callGeminiJson([{ text: prompt }], 0.4);
      metric('ai_v2.requests', 1, { outcome: 'success', action: actionTag });
      return Response.json(parsed);
    }

    metric('ai_v2.requests', 1, { outcome: 'bad_request', action: actionTag });
    return Response.json({ error: `Action "${actionTag}" tidak dikenal.` }, { status: 400 });
  } catch (err) {
    console.error('Error in /api/ai:', err);
    metric('ai_v2.requests', 1, { outcome: 'error', action: actionTag });
    return Response.json(
      { error: err instanceof Error ? err.message : 'Terjadi kesalahan pada server AI.' },
      { status: 500 }
    );
  } finally {
    metric('ai_v2.duration_ms', Math.round(performance.now() - startedAt), {
      action: actionTag,
    });
  }
}
