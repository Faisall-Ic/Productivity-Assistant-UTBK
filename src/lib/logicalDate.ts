import type { AutoDayType } from '../types/models';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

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
 * Logical study date using 04:00 WIB boundary so night-owl sessions (23:00-01:00)
 * stay on the same study day and never reset at midnight.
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

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return formatIsoDate(d);
}

/**
 * Week ID = ISO date of Monday for the Mon..Sun week containing `logicalDate`.
 * Example: Sunday 2027-01-03 -> weekId is Monday 2026-12-28 (groups Mon..Sun together!).
 */
export function getWeekId(logicalDate: string): string {
  const d = parseIsoDate(logicalDate);
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + offsetToMonday);
  return formatIsoDate(d);
}

/**
 * Next week's Monday ISO (used on Sunday Evaluation when planning Mon..Sat ahead).
 */
export function getNextWeekId(logicalDate: string): string {
  const currentMonday = getWeekId(logicalDate);
  return addDaysIso(currentMonday, 7);
}

export function getUpcomingWeekDays(weekMondayIso: string): Array<{ dayName: string; dateIso: string }> {
  const names = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return names.map((dayName, i) => ({
    dayName,
    dateIso: addDaysIso(weekMondayIso, i),
  }));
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
 * Auto-detect today's primary view without any manual Day Mode switcher!
 * - Tryout date -> 'tryout'
 * - Sunday -> 'sunday_eval'
 * - Monday..Saturday -> 'drill'
 */
export function detectAutoDayType(logicalDate: string, tryoutDates: Set<string>): AutoDayType {
  if (tryoutDates.has(logicalDate)) return 'tryout';
  const dow = parseIsoDate(logicalDate).getUTCDay();
  if (dow === 0) return 'sunday_eval';
  return 'drill';
}

export function getGreetingWib(now: Date = new Date()): string {
  const { hour } = getWibParts(now);
  if (hour >= 4 && hour < 11) return '☀️ Semangat Pagi';
  if (hour >= 11 && hour < 18) return '🌤️ Gas Produktif';
  return '✨ Fokus Malam';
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
