/**
 * Interactive Telegram Bot Webhook (`POST /api/telegram`).
 * Commands:
 * - /start  -> shows Faisal's exact Chat ID to paste into Settings
 * - /status -> shows today's live Firestore progress & H-xx UTBK
 * - /kosong, /tampar, /gas, or ANY venting message -> instant heartfelt accountability reply + 1-tap 3-Soal Micro-Start button!
 */
import { metric } from '@vercel/functions';
import {
  APP_PUBLIC_URL,
  craftAccountabilityNudge,
  fsGetDoc,
  fsListCollection,
  getWibServerNow,
  initServerFirestore,
  sendTelegramMessage,
} from './_lib/serverHelpers.js';

interface TelegramUpdate {
  message?: {
    chat?: { id: number };
    text?: string;
    from?: { first_name?: string };
  };
}

export async function POST(request: Request): Promise<Response> {
  let commandTag = 'message';
  try {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      metric('telegram_webhook.requests', 1, { outcome: 'unauthorized', command: commandTag });
      return new Response('Unauthorized', { status: 401 });
    }

    const update = (await request.json()) as TelegramUpdate;
    const chatId = update.message?.chat?.id ? String(update.message.chat.id) : '';
    const text = (update.message?.text || '').trim();
    if (!chatId || !text) {
      return Response.json({ ok: true });
    }

    // Security: if TELEGRAM_CHAT_ID is locked, only respond to owner (except /start to discover ID)
    const ownerChatId = process.env.TELEGRAM_CHAT_ID;
    const lower = text.toLowerCase();

    if (lower.startsWith('/start')) {
      commandTag = 'start';
      await sendTelegramMessage(
        chatId,
        `<b>Halo Faisal! 👋</b>\n\nBot Partner UTBK kamu sudah aktif.\n\n<b>Chat ID kamu:</b> <code>${chatId}</code>\nTempel angka ini ke menu <b>Settings → Telegram Bot</b> di web app (atau env <code>TELEGRAM_CHAT_ID</code> di Vercel).\n\n<b>Perintah cepat kapan pun kamu butuh:</b>\n• <code>/kosong</code> — Lagi mager / abis lihat reels, minta teguran + 3 soal cepat\n• <code>/status</code> — Cek progres soal hari ini\n• Atau curhat bebas aja langsung di sini!`,
        '🚀 Buka Faisal UTBK Assistant',
        APP_PUBLIC_URL
      );
      metric('telegram_webhook.requests', 1, { outcome: 'success', command: commandTag });
      return Response.json({ ok: true });
    }

    if (ownerChatId && chatId !== ownerChatId) {
      metric('telegram_webhook.requests', 1, { outcome: 'forbidden_chat', command: commandTag });
      return Response.json({ ok: true });
    }

    // Load live stats from Firestore if configured
    const { logicalDate, wibHour, isSunday, daysToUtbk } = getWibServerNow();
    let todayCount = 0;
    let targetCount = 50;
    let utbkDate = '2027-04-21';
    let anchorHeadline = 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.';
    let anchorReasons: string[] = [];
    let tone = 'balanced';

    const fsCtx = await initServerFirestore();
    if (fsCtx) {
      const users = await fsListCollection(fsCtx, 'users');
      const owner = users[0];
      if (owner) {
        const p = owner.data;
        targetCount = Number(p.defaultDailyTarget ?? 50);
        utbkDate = String(p.utbkDate || '2027-04-21');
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

    if (lower.startsWith('/status')) {
      commandTag = 'status';
      const pct = targetCount > 0 ? Math.min(100, Math.round((todayCount / targetCount) * 100)) : 0;
      await sendTelegramMessage(
        chatId,
        `<b>📊 Status Hari Ini (${logicalDate})</b>\n\n• Progres Drill: <b>${todayCount} / ${targetCount} soal (${pct}%)</b>\n• Hitung Mundur: <b>H-${dLeft} menuju UTBK</b>\n• Tujuan Utama: <i>${anchorHeadline}</i>\n\n${todayCount >= targetCount && targetCount > 0 ? '🔥 Target lunas! Mau santai cooldown atau gas Overdrive?' : 'Jangan tunggu mood — gas 3 soal pemanasan dulu!'}`,
        todayCount >= targetCount && targetCount > 0 ? '🔥 Lanjut Gas (Overdrive)' : '⚡ Mulai 3 Soal Pemanasan',
        `${APP_PUBLIC_URL}/?quick=microstart`
      );
      metric('telegram_webhook.requests', 1, { outcome: 'success', command: commandTag });
      return Response.json({ ok: true });
    }

    // /kosong, /tampar, /gas, or any free-text venting!
    commandTag = lower.startsWith('/kosong') || lower.startsWith('/tampar') ? 'kosong' : 'vent';
    const moodText = lower.startsWith('/kosong') || lower.startsWith('/tampar') || lower.startsWith('/gas')
      ? 'Lagi ngerasa kosong / mager banget setelah scroll HP, takut hari ini nggak produktif sama sekali.'
      : text;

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
      userMoodMessage: moodText,
    });

    await sendTelegramMessage(
      chatId,
      nudge.telegramMessage,
      '⚡ Pecah Kosong: 3 Soal Pemanasan (3 Menit)',
      `${APP_PUBLIC_URL}/?quick=microstart`
    );

    metric('telegram_webhook.requests', 1, { outcome: 'success', command: commandTag });
    return Response.json({ ok: true });
  } catch (err) {
    console.error('Error in /api/telegram:', err);
    metric('telegram_webhook.requests', 1, { outcome: 'error', command: commandTag });
    return Response.json({ ok: false }, { status: 500 });
  }
}
