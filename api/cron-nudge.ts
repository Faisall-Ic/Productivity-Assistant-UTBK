/**
 * Private Vercel Schedules Hourly Accountability Checker (`0 6-23 * * *` Asia/Jakarta).
 * Checks Faisal's real-time Firestore progress every hour and fires a sharp, heartfelt
 * accountability nudge ONLY when genuinely idle (never during sleep, active drill, or Cooldown!).
 */
import { handleSchedule } from '@vercel/schedules';
import { metric } from '@vercel/functions';
import {
  APP_PUBLIC_URL,
  craftAccountabilityNudge,
  fsGetDoc,
  fsListCollection,
  fsPatchDoc,
  getWibServerNow,
  initServerFirestore,
  sendTelegramMessage,
  sendWebPushNotification,
  type PushSubInput,
} from './_lib/serverHelpers.js';

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  let outcome = 'skipped';

  try {
    // Skip stale backlog deliveries (> 40 min old) after any platform outage
    const lagMs = Date.now() - metadata.scheduledAt.getTime();
    if (lagMs > 40 * 60_000) {
      outcome = 'stale_skipped';
      return;
    }

    const fsCtx = await initServerFirestore();
    if (!fsCtx) {
      console.log('Skipping cron-nudge: FIREBASE_SERVICE_ACCOUNT_JSON not configured yet.');
      outcome = 'unconfigured';
      return;
    }

    const users = await fsListCollection(fsCtx, 'users');
    if (users.length === 0) {
      outcome = 'no_user';
      return;
    }

    const { logicalDate, wibHour, isSunday, daysToUtbk } = getWibServerNow();
    const allowedEmail = (process.env.ALLOWED_EMAIL || 'faisalworkwithai@gmail.com').toLowerCase();

    for (const userDoc of users) {
      const profile = userDoc.data;
      const uid = userDoc.id;
      const email = String(profile.email || '').toLowerCase();
      if (email && email !== allowedEmail) continue;

      // Idempotency guard per Vercel Schedules executionId
      if (profile.lastExecutionId === metadata.executionId) {
        outcome = 'duplicate_skipped';
        continue;
      }

      const activeStart = Number(profile.activeHourStart ?? 6);
      const activeEnd = Number(profile.activeHourEnd ?? 23);
      if (wibHour < activeStart || wibHour > activeEnd) {
        outcome = 'sleep_quiet';
        continue;
      }

      // Check active drill in the last 45 minutes -> DO NOT interrupt flow!
      const lastActiveMs = profile.lastActiveAt ? Date.parse(String(profile.lastActiveAt)) : 0;
      const minsSinceActive = lastActiveMs > 0 ? Math.floor((Date.now() - lastActiveMs) / 60_000) : 999;
      if (minsSinceActive < 45) {
        outcome = 'active_flow_quiet';
        continue;
      }

      // Check minimum 55-minute gap since last nudge to avoid double-firing
      const lastNudgeMs = profile.lastNudgeAt ? Date.parse(String(profile.lastNudgeAt)) : 0;
      if (lastNudgeMs > 0 && Date.now() - lastNudgeMs < 55 * 60_000) {
        outcome = 'recent_nudge_quiet';
        continue;
      }

      // Load today's real-time DailyProgress
      const todayDoc = await fsGetDoc(fsCtx, `users/${uid}/dailyProgress/${logicalDate}`);
      const defaultTarget = Number(profile.defaultDailyTarget ?? 50);
      const targetCount = isSunday ? 0 : Number(todayDoc?.targetSoal ?? defaultTarget);
      const todayCount = Number(todayDoc?.completedSoal ?? 0);
      const cooldownEndsAt = todayDoc?.cooldownEndsAt ? Number(todayDoc.cooldownEndsAt) : null;
      const cooldownBypassed = Boolean(todayDoc?.cooldownBypassed);

      // Guardrail 1: Respect Cooldown Countdown after hitting target!
      if (cooldownEndsAt && Date.now() < cooldownEndsAt && !cooldownBypassed) {
        outcome = 'cooldown_quiet';
        continue;
      }

      // Guardrail 2: Target 100% completed today -> no nagging!
      if (!isSunday && targetCount > 0 && todayCount >= targetCount) {
        outcome = 'target_done_quiet';
        continue;
      }

      // Guardrail 3: On Sunday, only send 3 gentle checkpoints (09:00, 15:00, 20:00 WIB)
      if (isSunday && ![9, 15, 20].includes(wibHour)) {
        outcome = 'sunday_off_hour';
        continue;
      }

      // Compute weakest subtes from todayDoc (or default PM/PK)
      let weakestSubtes = 'PM / PK';
      const subStats = (todayDoc?.subtesStats || {}) as Record<string, { total?: number; correct?: number }>;
      let lowestAcc = 101;
      for (const [code, st] of Object.entries(subStats)) {
        if ((st?.total ?? 0) > 0) {
          const acc = Math.round(((st.correct ?? 0) / (st.total ?? 1)) * 100);
          if (acc < lowestAcc) {
            lowestAcc = acc;
            weakestSubtes = `${code} (${acc}%)`;
          }
        }
      }

      const anchor = (profile.parentWhyAnchor || {}) as {
        headline?: string;
        reasons?: string[];
        tone?: string;
      };
      const recentSnippets = Array.isArray(profile.recentNudgeSnippets)
        ? (profile.recentNudgeSnippets as string[])
        : [];

      const hoursIdle = lastActiveMs > 0 ? Math.max(1, Math.min(18, Math.round(minsSinceActive / 60))) : Math.max(1, wibHour - activeStart);

      const nudge = await craftAccountabilityNudge({
        wibHour,
        isSunday,
        todayCount,
        targetCount,
        hoursIdle,
        daysToUtbk: daysToUtbk(String(profile.utbkDate || '2027-04-21')),
        weakestSubtes,
        anchorHeadline: anchor.headline || 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.',
        anchorReasons: Array.isArray(anchor.reasons) ? anchor.reasons : [],
        tone: anchor.tone || 'balanced',
        recentSnippets,
      });

      const ctaUrl = isSunday ? `${APP_PUBLIC_URL}/` : `${APP_PUBLIC_URL}/?quick=microstart`;
      const ctaLabel = isSunday ? '📊 Buka Ruang Evaluasi Minggu' : '⚡ Mulai 3 Soal Pemanasan Sekarang';

      // 1. Send to Telegram Bot
      const telegramChatId = String(profile.telegramChatId || process.env.TELEGRAM_CHAT_ID || '');
      if (telegramChatId) {
        await sendTelegramMessage(telegramChatId, nudge.telegramMessage, ctaLabel, ctaUrl);
      }

      // 2. Send to all active iPhone / Desktop Web Push subscriptions (auto-pruning 410 expired)
      const subs = Array.isArray(profile.webPushSubscriptions)
        ? (profile.webPushSubscriptions as Array<PushSubInput & { deviceLabel?: string; createdAt?: string }>)
        : [];
      const survivingSubs: typeof subs = [];
      for (const sub of subs) {
        const res = await sendWebPushNotification(sub, {
          title: nudge.pushTitle,
          body: nudge.pushBody,
          url: isSunday ? '/' : '/?quick=microstart',
        });
        if (!res.expired) survivingSubs.push(sub);
      }

      // Persist anti-repeat history + executionId
      const nextSnippets = [...recentSnippets, nudge.pushBody].slice(-8);
      await fsPatchDoc(fsCtx, `users/${uid}`, {
        lastNudgeAt: new Date().toISOString(),
        lastExecutionId: metadata.executionId,
        recentNudgeSnippets: nextSnippets,
        ...(subs.length !== survivingSubs.length ? { webPushSubscriptions: survivingSubs } : {}),
      });

      outcome = 'sent';
    }
  } catch (err) {
    console.error('Error in cron-nudge:', err);
    outcome = 'error';
    throw err;
  } finally {
    metric('nudge_cron.runs', 1, { outcome });
    metric('nudge_cron.duration_ms', Math.round(performance.now() - startedAt));
  }
});
