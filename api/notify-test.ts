/**
 * Owner-triggered instant test notification endpoint (`POST /api/notify-test`).
 * Lets Faisal verify both iPhone Web Push and Telegram Bot directly from Settings in 1 tap!
 */
import { metric } from '@vercel/functions';
import {
  APP_PUBLIC_URL,
  craftAccountabilityNudge,
  getWibServerNow,
  sendTelegramMessage,
  sendWebPushNotification,
  verifyOwnerToken,
  type PushSubInput,
} from './_lib/serverHelpers.js';

interface TestNotifyBody {
  telegramChatId?: string;
  webPushSubscriptions?: PushSubInput[];
  todayCount?: number;
  targetCount?: number;
  utbkDate?: string;
  anchorHeadline?: string;
  anchorReasons?: string[];
  tone?: string;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const authCheck = await verifyOwnerToken(request.headers.get('authorization'));
    if (!authCheck.ok) {
      metric('notify_test.requests', 1, { outcome: 'unauthorized' });
      return Response.json({ error: authCheck.error }, { status: 401 });
    }

    const body = (await request.json()) as TestNotifyBody;
    const { wibHour, isSunday, daysToUtbk } = getWibServerNow();

    const nudge = await craftAccountabilityNudge({
      wibHour,
      isSunday,
      todayCount: body.todayCount ?? 0,
      targetCount: body.targetCount ?? 50,
      hoursIdle: 2,
      daysToUtbk: daysToUtbk(body.utbkDate || '2027-04-21'),
      weakestSubtes: 'PM / PK',
      anchorHeadline: body.anchorHeadline || 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.',
      anchorReasons: body.anchorReasons || [],
      tone: body.tone || 'balanced',
      recentSnippets: [],
    });

    const results: {
      telegram: { attempted: boolean; ok: boolean; error?: string };
      webPush: { attempted: number; delivered: number; errors: string[] };
      preview: { pushTitle: string; pushBody: string };
    } = {
      telegram: { attempted: false, ok: false },
      webPush: { attempted: 0, delivered: 0, errors: [] },
      preview: { pushTitle: nudge.pushTitle, pushBody: nudge.pushBody },
    };

    const chatId = body.telegramChatId || process.env.TELEGRAM_CHAT_ID || '';
    if (chatId) {
      results.telegram.attempted = true;
      const tg = await sendTelegramMessage(
        chatId,
        nudge.telegramMessage,
        '⚡ Mulai 3 Soal Pemanasan Sekarang',
        `${APP_PUBLIC_URL}/?quick=microstart`
      );
      results.telegram.ok = tg.ok;
      results.telegram.error = tg.error;
    }

    const subs = Array.isArray(body.webPushSubscriptions) ? body.webPushSubscriptions : [];
    for (const sub of subs) {
      results.webPush.attempted += 1;
      const res = await sendWebPushNotification(sub, {
        title: nudge.pushTitle,
        body: nudge.pushBody,
        url: '/?quick=microstart',
      });
      if (res.ok) results.webPush.delivered += 1;
      else if (res.error) results.webPush.errors.push(res.error);
    }

    metric('notify_test.requests', 1, { outcome: 'success' });
    return Response.json(results);
  } catch (err) {
    console.error('Error in /api/notify-test:', err);
    metric('notify_test.requests', 1, { outcome: 'error' });
    return Response.json(
      { error: err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.' },
      { status: 500 }
    );
  }
}
