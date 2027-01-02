/**
 * Interactive Telegram Bot Webhook (`POST /api/telegram`) — Powered by Gemini Flash AI!
 * Capabilities:
 * - /start            -> shows Faisal's Chat ID & command guide
 * - /status           -> shows live Firestore drill progress & H-xx UTBK
 * - /kosong, /tampar  -> instant accountability slap (respects Brutal/Strict/Balanced/Heartfelt tone) + 1-tap 3-Soal Micro-Start
 * - /reset            -> clears multi-turn Gemini chat memory on Telegram
 * - ANY text or photo -> full Gemini Flash AI Tutor & Accountability Chat with persistent memory + Vision!
 */
import { metric } from '@vercel/functions';
import {
  APP_PUBLIC_URL,
  callGeminiChat,
  craftAccountabilityNudge,
  downloadTelegramPhotoBase64,
  formatMarkdownForTelegramHtml,
  fsGetDoc,
  fsListCollection,
  fsPatchDoc,
  getWibServerNow,
  initServerFirestore,
  sendTelegramChatAction,
  sendTelegramMessage,
  type GeminiContentTurn,
} from './_lib/serverHelpers.js';

interface TelegramPhotoSize {
  file_id: string;
  width?: number;
  height?: number;
  file_size?: number;
}

interface TelegramUpdate {
  message?: {
    chat?: { id: number };
    text?: string;
    caption?: string;
    photo?: TelegramPhotoSize[];
    from?: { first_name?: string };
  };
}

interface StoredChatEntry {
  role: 'user' | 'model';
  text: string;
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  let commandTag = 'ai_chat';
  let outcome = 'success';
  let chatId = '';

  try {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      outcome = 'unauthorized';
      return new Response('Unauthorized', { status: 401 });
    }

    const update = (await request.json()) as TelegramUpdate;
    const msg = update.message;
    chatId = msg?.chat?.id ? String(msg.chat.id) : '';
    const text = (msg?.text || msg?.caption || '').trim();
    const photos = Array.isArray(msg?.photo) ? msg.photo : [];
    const hasPhoto = photos.length > 0;

    if (!chatId || (!text && !hasPhoto)) {
      return Response.json({ ok: true });
    }

    // Security: if TELEGRAM_CHAT_ID is set, only respond to owner (except /start to discover ID)
    const ownerChatId = process.env.TELEGRAM_CHAT_ID;
    const lower = text.toLowerCase();

    if (lower.startsWith('/start')) {
      commandTag = 'start';
      await sendTelegramMessage(
        chatId,
        `<b>Halo Faisal!</b>\n\nBot AI UTBK &amp; Partner Akuntabilitas kamu (Gemini AI) sudah aktif.\n\n<b>Chat ID kamu:</b> <code>${chatId}</code>\n\n<b>Yang bisa kamu lakukan di sini:</b>\n• <b>Chat bebas &amp; kirim foto soal</b> — langsung dibalas Gemini AI (ingat konteks obrolan!)\n• <code>/tampar</code> atau <code>/kosong</code> — minta tamparan langsung + tombol 3 soal pemanasan\n• <code>/status</code> — cek progres soal hari ini\n• <code>/reset</code> — bersihkan memori obrolan AI`,
        '🚀 Buka Faisal UTBK Assistant',
        APP_PUBLIC_URL
      );
      return Response.json({ ok: true });
    }

    if (ownerChatId && chatId !== ownerChatId) {
      outcome = 'forbidden_chat';
      return Response.json({ ok: true });
    }

    // Load live stats + owner UID from Firestore
    const { logicalDate, wibHour, isSunday, daysToUtbk } = getWibServerNow();
    let ownerUid = '';
    let todayCount = 0;
    let targetCount = 50;
    let utbkDate = '2027-04-21';
    let targetPtn = 'PTN Impian 2027';
    let anchorHeadline = 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.';
    let anchorReasons: string[] = [];
    let tone = 'balanced';

    const fsCtx = await initServerFirestore();
    if (fsCtx) {
      const users = await fsListCollection(fsCtx, 'users');
      const allowedEmail = (process.env.ALLOWED_EMAIL || 'faisalworkwithai@gmail.com').toLowerCase();
      const owner =
        users.find((u) => String(u.data.email || '').toLowerCase() === allowedEmail) || users[0];

      if (owner) {
        ownerUid = owner.id;
        const p = owner.data;
        // Also lock to owner's saved telegramChatId if env TELEGRAM_CHAT_ID wasn't explicitly set
        const savedChatId = String(p.telegramChatId || '').trim();
        if (!ownerChatId && savedChatId && savedChatId !== chatId) {
          outcome = 'forbidden_chat';
          return Response.json({ ok: true });
        }

        targetCount = Number(p.defaultDailyTarget ?? 50);
        utbkDate = String(p.utbkDate || '2027-04-21');
        if (p.targetPtn) targetPtn = String(p.targetPtn);
        const anchor = (p.parentWhyAnchor || {}) as {
          headline?: string;
          reasons?: string[];
          tone?: string;
        };
        if (anchor.headline) anchorHeadline = anchor.headline;
        if (Array.isArray(anchor.reasons)) anchorReasons = anchor.reasons;
        if (anchor.tone) tone = anchor.tone;

        const todayDoc = await fsGetDoc(fsCtx, `users/${owner.id}/dailyProgress/${logicalDate}`);
        if (todayDoc) {
          todayCount = Number(todayDoc.completedSoal ?? 0);
          if (todayDoc.targetSoal) targetCount = Number(todayDoc.targetSoal);
        }
      }
    }

    const dLeft = daysToUtbk(utbkDate);

    // Command: /status
    if (lower.startsWith('/status')) {
      commandTag = 'status';
      const pct = targetCount > 0 ? Math.min(100, Math.round((todayCount / targetCount) * 100)) : 0;
      await sendTelegramMessage(
        chatId,
        `<b>Status Hari Ini (${logicalDate})</b>\n\n• Progres Drill: <b>${todayCount} / ${targetCount} soal (${pct}%)</b>\n• Hitung Mundur: <b>H-${dLeft} menuju UTBK</b>\n• Target: <b>${targetPtn}</b>\n• Gaya Teguran: <code>${tone}</code>\n• Tujuan Utama: <i>${anchorHeadline}</i>\n\n${todayCount >= targetCount && targetCount > 0 ? 'Target hari ini lunas! Mau lanjut gas Overdrive?' : 'Jangan tunggu mood — gas 3 soal pemanasan dulu!'}`,
        todayCount >= targetCount && targetCount > 0 ? '🔥 Lanjut Gas (Overdrive)' : '⚡ Mulai 3 Soal Pemanasan',
        `${APP_PUBLIC_URL}/?quick=microstart`
      );
      return Response.json({ ok: true });
    }

    // Command: /reset (clear multi-turn chat history)
    if (lower.startsWith('/reset')) {
      commandTag = 'reset';
      if (fsCtx && ownerUid) {
        await fsPatchDoc(fsCtx, `users/${ownerUid}/botMemory/telegram`, {
          history: [],
          updatedAt: new Date().toISOString(),
        });
      }
      await sendTelegramMessage(
        chatId,
        'Memori obrolan Telegram sudah dibersihkan. Silakan mulai topik baru atau kirim soal UTBK yang mau dibahas.'
      );
      return Response.json({ ok: true });
    }

    // Command: /kosong, /tampar, /gas -> Instant Accountability Slap + 3-Soal Micro-Start CTA
    if (lower.startsWith('/kosong') || lower.startsWith('/tampar') || lower.startsWith('/gas')) {
      commandTag = 'tampar';
      await sendTelegramChatAction(chatId, 'typing');
      const customNote = text.replace(/^\/\S+\s*/, '').trim();
      const nudge = await craftAccountabilityNudge({
        wibHour,
        isSunday,
        todayCount,
        targetCount,
        hoursIdle: 2,
        daysToUtbk: dLeft,
        weakestSubtes: 'Subtes terlemah minggu ini',
        anchorHeadline,
        anchorReasons,
        tone,
        recentSnippets: [],
        userMoodMessage:
          customNote ||
          'Lagi ngerasa kosong / mager banget dan butuh ditampar biar langsung latihan soal sekarang.',
      });

      await sendTelegramMessage(
        chatId,
        nudge.telegramMessage,
        '⚡ Pecah Kosong: 3 Soal Pemanasan (3 Menit)',
        `${APP_PUBLIC_URL}/?quick=microstart`
      );
      return Response.json({ ok: true });
    }

    // FULL INTERACTIVE GEMINI FLASH AI CHAT (TEXT + PHOTO VISION + MEMORY!)
    commandTag = hasPhoto ? 'ai_photo' : 'ai_chat';
    await sendTelegramChatAction(chatId, 'typing');

    // Load last 12 chat turns from Firestore so Gemini remembers prior context
    let history: StoredChatEntry[] = [];
    if (fsCtx && ownerUid) {
      const memDoc = await fsGetDoc(fsCtx, `users/${ownerUid}/botMemory/telegram`);
      if (memDoc && Array.isArray(memDoc.history)) {
        history = (memDoc.history as Array<{ role?: string; text?: string }>)
          .filter((h) => (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text)
          .slice(-12)
          .map((h) => ({ role: h.role as 'user' | 'model', text: String(h.text) }));
      }
    }

    // Download highest-res Telegram photo if sent
    let photoData: { base64: string; mimeType: string } | null = null;
    if (hasPhoto) {
      const bestPhoto = photos[photos.length - 1];
      photoData = await downloadTelegramPhotoBase64(bestPhoto.file_id);
    }

    const userPromptText =
      text ||
      'Tolong baca foto soal UTBK ini, tuliskan langkah penyelesaian yang jelas, rumus intinya, dan jawaban akhirnya.';

    const toneInstruction =
      tone === 'brutal'
        ? `Gaya akuntabilitas aktif Faisal: MODE BRUTAL / TAMPAR KASAR. Kalau dia lagi curhat mager/kosong/nunda belajar/minta dimarahin, pakai bahasa kasar tongkrongan Indonesia yang menampar rasa malasnya ("woi anjing", "bangsat", "ngarep apa lu", "jangan omdo doang") tapi tetap bertujuan baik (mengingatkan orang tua & PTN lalu memaksa dia langsung latihan). Kalau dia sedang serius bertanya materi/soal/konsep, jawab serius, cerdas, jelas, dan langsung ke inti.`
        : tone === 'strict'
          ? `Gaya akuntabilitas aktif Faisal: STRICT. Tegas dan blak-blakan kalau dia mulai menunda, tapi cerdas dan jelas saat mengajar soal.`
          : `Gaya akuntabilitas aktif Faisal: ${tone}. Jujur, tegas tapi peduli, menyentuh hati soal orang tua saat dia mulai goyah, dan jelas saat mengajar soal.`;

    const systemInstruction = `Kamu adalah Asisten AI Pribadi Faisal di Telegram (ditenagai Gemini AI) sekaligus Tutor UTBK-SNBT 2027 dan Partner Akuntabilitasnya.

Konteks REAL-TIME Faisal hari ini:
- Jam sekarang: ${String(wibHour).padStart(2, '0')}:00 WIB (${isSunday ? 'Hari Minggu - Evaluasi' : 'Hari Drill'})
- Progres latihan hari ini: ${todayCount}/${targetCount} soal
- Sisa waktu ke UTBK: H-${dLeft} (Target: ${targetPtn})
- Jangkar Hati (Orang Tua): "${anchorHeadline}" ${anchorReasons.length > 0 ? `| Alasan: ${anchorReasons.join('; ')}` : ''}
- ${toneInstruction}

ATURAN JAWABAN DI TELEGRAM:
1. Kamu bisa menjawab APA SAJA: bahas soal & foto soal 7 subtes UTBK (PM, PK, PU, PPU, PBM, LBI, LBE), ajarkan rumus cepat, kasih contoh latihan soal + pembahasan, bantu strategi belajar, brainstorming, atau mengobrol/menampar saat dia mager.
2. Telegram TIDAK merender LaTeX ($...$), jadi tulis rumus matematika dengan simbol Unicode bersih yang enak dibaca di HP (contoh: x², √(a+b), ½, ≤, ≥, ≠, ×, ÷, π, Δ, ∑) dan jangan pakai tanda dolar LaTeX.
3. Pakai format rapi dengan **tebal** seperlunya dan poin-poin singkat agar enak dibaca di layar iPhone.
4. Jawab dalam Bahasa Indonesia natural ("Sal", "lu/kamu"), langsung ke inti tanpa basa-basi panjang.`;

    const contents: GeminiContentTurn[] = history.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    }));

    const currentParts: Array<Record<string, unknown>> = [];
    if (photoData) {
      currentParts.push({
        inlineData: { mimeType: photoData.mimeType, data: photoData.base64 },
      });
    }
    currentParts.push({ text: userPromptText });
    contents.push({ role: 'user', parts: currentParts });

    const replyMd = await callGeminiChat(systemInstruction, contents, 0.55);
    const replyHtml = formatMarkdownForTelegramHtml(replyMd);

    // Save updated rolling chat memory (last 12 messages)
    if (fsCtx && ownerUid) {
      const nextHistory: StoredChatEntry[] = (
        [
          ...history,
          { role: 'user' as const, text: `${hasPhoto ? '[Mengirim foto soal] ' : ''}${userPromptText}`.slice(0, 1200) },
          { role: 'model' as const, text: replyMd.slice(0, 1800) },
        ] satisfies StoredChatEntry[]
      ).slice(-12);
      await fsPatchDoc(fsCtx, `users/${ownerUid}/botMemory/telegram`, {
        history: nextHistory,
        updatedAt: new Date().toISOString(),
      });
    }

    // Attach 1-tap Drill CTA button automatically when user mentions mager/kosong/malas/latihan/drill
    const wantsActionBtn = /\b(mager|kosong|malas|males|nunda|tampar|marahin|drill|latihan|soal)\b/i.test(text);
    await sendTelegramMessage(
      chatId,
      replyHtml,
      wantsActionBtn ? '⚡ Mulai 3 Soal Pemanasan Sekarang' : undefined,
      wantsActionBtn ? `${APP_PUBLIC_URL}/?quick=microstart` : undefined
    );

    return Response.json({ ok: true });
  } catch (err) {
    console.error('Error in /api/telegram:', err);
    outcome = 'error';
    if (chatId) {
      const reason = err instanceof Error ? err.message.slice(0, 140) : 'Error server AI';
      try {
        await sendTelegramMessage(
          chatId,
          `Maaf Sal, balasan Gemini AI gagal diproses sementara.\n\n<i>Detail:</i> <code>${reason.replace(/[<>&]/g, '')}</code>\n\nCoba kirim ulang pesanmu sebentar lagi.`
        );
      } catch {
        // ignore secondary send error
      }
    }
    // Always return HTTP 200 to Telegram for parsed updates so Telegram never loops retries on transient errors
    return Response.json({ ok: true, handledError: true });
  } finally {
    metric('telegram_webhook.requests', 1, { outcome, command: commandTag });
    metric('telegram_webhook.duration_ms', Math.round(performance.now() - startedAt));
  }
}
