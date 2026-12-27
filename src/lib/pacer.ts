import type { BookModule, DailyLog, DayMode, UserProfile } from '../types/models';
import { formatIsoDate, parseIsoDate } from './logicalDate';

export const DAY_MODE_META: Record<
  DayMode,
  { label: string; shortLabel: string; description: string; colorVar: string }
> = {
  pkl_bimbel: {
    label: 'PKL + Bimbel',
    shortLabel: 'PKL+Bimbel',
    description: 'Hari padat ALTO s.d. 20:00 — target fokus 40 soal.',
    colorVar: 'var(--purple)',
  },
  pkl_regular: {
    label: 'PKL 9-to-5',
    shortLabel: 'PKL 9–5',
    description: 'PKL sampai 17:00 — target solid 50 soal (pagi + malam).',
    colorVar: 'var(--accent)',
  },
  full_free: {
    label: 'Full Free / Libur',
    shortLabel: 'Libur',
    description: 'Waktu lega penuh — gas 60 soal + AI Mastery Ladder!',
    colorVar: 'var(--green)',
  },
  tryout_day: {
    label: 'Tryout Day',
    shortLabel: 'Tryout',
    description: 'Kuota drill harian libur (0 soal) — fokus simulasi Tryout & tangkap soal susah.',
    colorVar: 'var(--orange)',
  },
  sunday_eval: {
    label: 'Evaluasi Minggu',
    shortLabel: 'Evaluasi',
    description: 'Hari refleksi & bedah Mistake Bank — tanpa tekanan kuota drill baru.',
    colorVar: 'var(--teal)',
  },
  low_energy: {
    label: 'Low-Energy Mode',
    shortLabel: 'Low Energy',
    description: 'Mode jaga streak saat capek/kurang mood — cukup 25 soal minimal.',
    colorVar: 'var(--gray)',
  },
};

/**
 * Count effective drilling days between startIso (inclusive) and targetIso (inclusive),
 * excluding Sundays and any dates marked as Tryout Day.
 */
export function countEffectiveDrillDays(
  startIso: string,
  targetIso: string,
  tryoutDates: Set<string>
): number {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(targetIso);
  if (end < start) return 0;

  let count = 0;
  const cur = new Date(start.getTime());
  while (cur <= end) {
    const iso = formatIsoDate(cur);
    const dow = cur.getUTCDay();
    if (dow !== 0 && !tryoutDates.has(iso)) {
      count += 1;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return count;
}

export interface BookPaceInfo {
  remainingUnits: number;
  effectiveDaysLeft: number;
  dailyPace: number;
  percentComplete: number;
  isOnTrack: boolean;
}

/**
 * Dual-Track Auto-Rebalance calculation per book / e-module.
 */
export function calculateBookPace(
  book: BookModule,
  todayIso: string,
  tryoutDates: Set<string>
): BookPaceInfo {
  const remainingUnits = Math.max(0, book.totalUnits - book.completedUnits);
  const effectiveDaysLeft = countEffectiveDrillDays(todayIso, book.targetDate, tryoutDates);
  const dailyPace =
    remainingUnits === 0
      ? 0
      : effectiveDaysLeft === 0
        ? remainingUnits
        : Math.ceil(remainingUnits / effectiveDaysLeft);
  const percentComplete =
    book.totalUnits > 0 ? Math.min(100, Math.round((book.completedUnits / book.totalUnits) * 100)) : 0;

  return {
    remainingUnits,
    effectiveDaysLeft,
    dailyPace,
    percentComplete,
    isOnTrack: remainingUnits === 0 || effectiveDaysLeft > 0,
  };
}

/**
 * Compute progressive reading target pages (2 -> 4 -> 6 -> 8 -> 10 hal/hari).
 */
export function getProgressiveReadingTarget(logicalDate: string): number {
  if (logicalDate <= '2026-12-27') return 2;
  if (logicalDate <= '2027-01-10') return 4;
  if (logicalDate <= '2027-01-24') return 6;
  if (logicalDate <= '2027-02-14') return 8;
  return 10;
}

/**
 * Calculate live remaining entertainment seconds from DailyLog + current epoch ms.
 */
export function computeRemainingRewardSeconds(log: DailyLog, nowMs: number = Date.now()): {
  earnedSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
} {
  const earnedSeconds = Math.max(0, Math.round(log.earnedRewardMinutes * 60));
  let usedSeconds = Math.max(0, Math.round(log.usedRewardMinutes * 60));

  if (log.activeTimer.running && log.activeTimer.startedAt) {
    const elapsed = Math.max(0, Math.floor((nowMs - log.activeTimer.startedAt) / 1000));
    usedSeconds = log.activeTimer.baseUsedSeconds + elapsed;
  } else {
    usedSeconds = Math.max(usedSeconds, log.activeTimer.baseUsedSeconds);
  }

  return {
    earnedSeconds,
    usedSeconds,
    remainingSeconds: Math.max(0, earnedSeconds - usedSeconds),
  };
}

export function createDefaultProfile(email = 'faisalworkwithai@gmail.com', displayName = 'Faisal'): UserProfile {
  return {
    displayName,
    email,
    targetPtn: 'PTN Impian 2027',
    targetScore: 700,
    targetFinishDate: '2027-02-28',
    utbkDate: '2027-04-21',
    sleepCutoff: '00:30',
    rewardMinutesPerSoal: 3,
    milestoneSoal: 20,
    milestoneBonusMinutes: 30,
    ladderBonusMinutes: 15,
    workoutBonusMinutes: 20,
    readingBonusMinutes: 15,
    dayModeDefaults: {
      pkl_bimbel: 40,
      pkl_regular: 50,
      full_free: 60,
      tryout_day: 0,
      sunday_eval: 0,
      low_energy: 25,
    },
    syllabusSeeded: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyDailyLog(
  logicalDate: string,
  dayMode: DayMode,
  profile: UserProfile
): DailyLog {
  const targetSoal = profile.dayModeDefaults[dayMode];
  return {
    logicalDate,
    dayMode,
    targetSoal,
    completedSoal: 0,
    earnedRewardMinutes: 0,
    usedRewardMinutes: 0,
    milestoneAwarded: false,
    allClearUnlocked: false,
    activeTimer: {
      running: false,
      startedAt: null,
      baseUsedSeconds: 0,
    },
    workout: {
      done: false,
      type: 'Push-up & Plank',
      durationMinutes: 10,
    },
    reading: {
      done: false,
      pages: 0,
      targetPages: getProgressiveReadingTarget(logicalDate),
      bookTitle: '',
      note: '',
    },
    tryoutChecklist: {
      simulationDone: false,
      scoreLogged: false,
      mistakesCaptured: false,
    },
    evalChecklist: {
      mistakesReviewed: false,
      weakRedrilled: false,
      nextWeekPlanned: false,
    },
    updatedAt: new Date().toISOString(),
  };
}
