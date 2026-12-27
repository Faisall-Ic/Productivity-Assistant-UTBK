import type { DayMode } from '../types/models';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

/**
 * Get current date/time shifted into Asia/Jakarta (UTC+7) components.
 */
export function getWibParts(now: Date = new Date()) {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  return {
    year: wib.getUTCFullYear(),
    month: wib.getUTCMonth() + 1,
    day: wib.getUTCDate(),
    hour: wib.getUTCHours(),
    minute: wib.getUTCMinutes(),
    dayOfWeek: wib.getUTCDay(), // 0=Sun..6=Sat
  };
}

/**
 * Logical study date using 04:00 WIB boundary!
 * Studying between 00:00 and 03:59 WIB counts toward the PREVIOUS calendar day's quest,
 * so night-owl sessions (23:00 - 01:00) never lose progress at midnight.
 */
export function getLogicalDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS - 4 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatIsoDate(dateObj: Date): string {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso).getTime();
  const b = parseIsoDate(toIso).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

export function formatIndonesianDate(iso: string): string {
  const d = parseIsoDate(iso);
  const dow = DAY_NAMES_ID[d.getUTCDay()];
  const day = d.getUTCDate();
  const mon = MONTH_NAMES_ID[d.getUTCMonth()];
  const yr = d.getUTCFullYear();
  return `${dow}, ${day} ${mon} ${yr}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = parseIsoDate(iso);
  return `${d.getUTCDate()} ${MONTH_NAMES_ID[d.getUTCMonth()]}`;
}

/**
 * Pick default DayMode for a given logical date based on Faisal's schedule:
 * - Sunday -> sunday_eval (0 new drill quota, focus evaluation)
 * - Dec 25..Jan 3 or Mar 1+ -> full_free (Nataru break / post-PKL)
 * - Saturday -> full_free (or Tryout Day if marked!)
 * - Mon / Wed (Jan-Feb PKL) -> pkl_bimbel (40 soal)
 * - Tue / Thu / Fri (Jan-Feb PKL) -> pkl_regular (50 soal)
 */
export function getDefaultDayMode(logicalDate: string, tryoutDates: Set<string>): DayMode {
  if (tryoutDates.has(logicalDate)) return 'tryout_day';
  const d = parseIsoDate(logicalDate);
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon...6=Sat
  if (dow === 0) return 'sunday_eval';
  if (dow === 6) return 'full_free';
  if (logicalDate >= '2026-12-25' && logicalDate <= '2027-01-03') return 'full_free';
  if (logicalDate >= '2027-03-01') return 'full_free';
  if (dow === 1 || dow === 3) return 'pkl_bimbel';
  return 'pkl_regular';
}

/**
 * Check if current WIB time has reached or passed the user's soft sleep cut-off
 * (e.g. cutoff "00:30" triggers between 00:30 and 03:59; cutoff "23:30" triggers 23:30..03:59).
 */
export function isPastSleepCutoff(cutoffHm: string, now: Date = new Date()): boolean {
  const { hour, minute } = getWibParts(now);
  const [ch, cm] = cutoffHm.split(':').map(Number);
  if (Number.isNaN(ch) || Number.isNaN(cm)) return false;

  // Convert into "minutes since 04:00 WIB logical day start"
  const toLogicalMins = (h: number, m: number) => ((h - 4 + 24) % 24) * 60 + m;
  return toLogicalMins(hour, minute) >= toLogicalMins(ch, cm);
}

export function getActiveEnergyBlock(now: Date = new Date()): 'morning' | 'afternoon' | 'night' {
  const { hour } = getWibParts(now);
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'afternoon';
  return 'night';
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
