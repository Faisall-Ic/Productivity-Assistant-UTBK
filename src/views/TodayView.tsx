import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Dumbbell,
  Gamepad2,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunset,
  Timer,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  daysBetween,
  formatCountdown,
  formatIndonesianDate,
  getActiveEnergyBlock,
  isPastSleepCutoff,
} from '../lib/logicalDate';
import {
  calculateBookPace,
  computeRemainingRewardSeconds,
  DAY_MODE_META,
} from '../lib/pacer';
import { WORKOUT_PRESETS } from '../data/syllabusSeed';
import type { DayMode, NavTab } from '../types/models';
import { ProgressRing } from '../components/ProgressRing';
import { AppleSheet } from '../components/AppleSheet';
import { QuickDrillSheet } from '../components/QuickDrillSheet';

interface TodayViewProps {
  onNavigate: (tab: NavTab) => void;
}

type FocusPreset = 'pomodoro50' | 'pomodoro25' | 'break10';
const FOCUS_DURATIONS: Record<FocusPreset, number> = {
  pomodoro50: 50 * 60,
  pomodoro25: 25 * 60,
  break10: 10 * 60,
};

export const TodayView: React.FC<TodayViewProps> = ({ onNavigate }) => {
  const {
    logicalToday,
    profile,
    todayLog,
    books,
    tasks,
    tryoutDateSet,
    setDayMode,
    startRewardTimer,
    pauseRewardTimer,
    toggleWorkout,
    saveReading,
    toggleTask,
    toggleTryoutChecklist,
    toggleEvalChecklist,
  } = useApp();

  // Live tick for Reward Countdown + Sleep Cut-Off awareness
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Sheets
  const [drillSheetOpen, setDrillSheetOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [readingSheetOpen, setReadingSheetOpen] = useState(false);
  const [workoutSheetOpen, setWorkoutSheetOpen] = useState(false);

  // Reading form local state
  const [readPages, setReadPages] = useState(todayLog.reading.pages || todayLog.reading.targetPages);
  const [readBook, setReadBook] = useState(todayLog.reading.bookTitle);
  const [readNote, setReadNote] = useState(todayLog.reading.note);

  // Built-in Focus Pomodoro Timer (client-side focus flow)
  const [focusPreset, setFocusPreset] = useState<FocusPreset>('pomodoro50');
  const [focusSecondsLeft, setFocusSecondsLeft] = useState<number>(FOCUS_DURATIONS.pomodoro50);
  const [focusRunning, setFocusRunning] = useState<boolean>(false);

  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSecondsLeft((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  const handleSelectFocusPreset = (preset: FocusPreset) => {
    setFocusRunning(false);
    setFocusPreset(preset);
    setFocusSecondsLeft(FOCUS_DURATIONS[preset]);
  };

  // Derived metrics
  const daysToFinishFeb = Math.max(0, daysBetween(logicalToday, profile.targetFinishDate));
  const daysToUtbk = Math.max(0, daysBetween(logicalToday, profile.utbkDate));
  const pastSleepCutoff = isPastSleepCutoff(profile.sleepCutoff, new Date(nowMs));
  const activeBlock = getActiveEnergyBlock(new Date(nowMs));

  const drillPct =
    todayLog.targetSoal > 0
      ? Math.min(100, Math.round((todayLog.completedSoal / todayLog.targetSoal) * 100))
      : todayLog.allClearUnlocked
        ? 100
        : 0;

  const rewardStats = computeRemainingRewardSeconds(todayLog, nowMs);
  const modeMeta = DAY_MODE_META[todayLog.dayMode];

  // Auto-pause reward timer visually if remaining hits 0 while not all-clear
  useEffect(() => {
    if (todayLog.activeTimer.running && !todayLog.allClearUnlocked && rewardStats.remainingSeconds === 0) {
      pauseRewardTimer();
    }
  }, [todayLog.activeTimer.running, todayLog.allClearUnlocked, rewardStats.remainingSeconds, pauseRewardTimer]);

  const activeBookPaces = useMemo(
    () =>
      books
        .filter((b) => b.status === 'active')
        .slice(0, 2)
        .map((b) => ({ book: b, pace: calculateBookPace(b, logicalToday, tryoutDateSet) })),
    [books, logicalToday, tryoutDateSet]
  );

  const pendingTodayTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.done)
        .sort((a, b) => a.priority.localeCompare(b.priority))
        .slice(0, 4),
    [tasks]
  );

  const openReadingModal = () => {
    setReadPages(todayLog.reading.pages || todayLog.reading.targetPages);
    setReadBook(todayLog.reading.bookTitle);
    setReadNote(todayLog.reading.note);
    setReadingSheetOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[0.8125rem] font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--accent-text)' }}>
            {activeBlock === 'morning'
              ? '☀️ Semangat Pagi'
              : activeBlock === 'afternoon'
                ? '🌤️ Gas Produktif Siang Ini'
                : '✨ Mode Fokus Malam'}{' '}
            · {formatIndonesianDate(logicalToday)}
          </p>
          <h1 className="text-[1.75rem] sm:text-[2.125rem] font-bold tracking-tight leading-tight m-0 mt-0.5">
            Faisal&apos;s Assistant
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-[0.8125rem]">
            <span
              className="px-2.5 py-0.5 rounded-full font-semibold"
              style={{ background: '#e8f1ff', color: 'var(--accent-text)' }}
            >
              H-{daysToFinishFeb} Tamat Feb
            </span>
            <span
              className="px-2.5 py-0.5 rounded-full font-semibold"
              style={{ background: '#fff4e5', color: 'var(--orange-text)' }}
            >
              H-{daysToUtbk} UTBK April
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModeSheetOpen(true)}
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-full cursor-pointer text-[0.875rem] font-semibold"
          style={{
            background: '#ffffff',
            color: 'var(--label)',
            border: '1px solid rgba(15, 23, 42, 0.08)',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
          }}
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ background: modeMeta.colorVar }}
          />
          <span>{modeMeta.shortLabel}</span>
          <SlidersHorizontal size={14} style={{ color: 'var(--label-2)' }} />
        </button>
      </header>

      {/* Soft Sleep Cut-Off Banner (appears gently when WIB >= sleepCutoff, e.g. 00:30) */}
      {pastSleepCutoff ? (
        <div
          className="apple-card flex items-center gap-3"
          style={{ border: '1px solid var(--indigo)' }}
        >
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ background: 'var(--fill-2)', color: 'var(--indigo-text)' }}
          >
            <Moon size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[0.9375rem] font-semibold">
              Sudah lewat batas begadang ({profile.sleepCutoff} WIB)
            </div>
            <p className="text-[0.8125rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
              Tutup sesi, baca buku sebentar, dan tidur biar pola soal yang barusan kamu drill terkunci di memori jangka panjang.
            </p>
          </div>
        </div>
      ) : null}

      {/* Hero Progress & Dual-Track Card */}
      <section className="apple-card space-y-4" aria-label="Ringkasan target hari ini">
        <div className="flex items-center gap-4">
          <ProgressRing
            percent={drillPct}
            color={todayLog.allClearUnlocked ? 'var(--green)' : 'var(--accent)'}
            centerTop={
              todayLog.targetSoal > 0
                ? `${todayLog.completedSoal}/${todayLog.targetSoal}`
                : todayLog.dayMode === 'tryout_day'
                  ? 'TO'
                  : 'Eval'
            }
            centerBottom={
              todayLog.targetSoal > 0
                ? `${drillPct}%`
                : todayLog.allClearUnlocked
                  ? 'Clear'
                  : 'Mode Khusus'
            }
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-[1.0625rem] font-semibold leading-snug">
              {todayLog.allClearUnlocked
                ? 'Target Hari Ini Tuntas!'
                : todayLog.targetSoal > 0
                  ? `Sisa ${Math.max(0, todayLog.targetSoal - todayLog.completedSoal)} soal lagi menuju All Clear`
                  : modeMeta.label}
            </div>
            <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
              {modeMeta.description}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <span
                className="inline-flex items-center gap-1 text-[0.75rem] font-medium px-2.5 py-1 rounded-full"
                style={{
                  background: todayLog.workout.done ? 'rgba(52,199,89,0.16)' : 'var(--fill-2)',
                  color: todayLog.workout.done ? 'var(--green-text)' : 'var(--label-2)',
                }}
              >
                <Dumbbell size={12} />
                {todayLog.workout.done ? 'Workout Selesai' : 'Workout Pagi'}
              </span>
              <span
                className="inline-flex items-center gap-1 text-[0.75rem] font-medium px-2.5 py-1 rounded-full"
                style={{
                  background: todayLog.reading.done ? 'rgba(52,199,89,0.16)' : 'var(--fill-2)',
                  color: todayLog.reading.done ? 'var(--green-text)' : 'var(--label-2)',
                }}
              >
                <BookOpen size={12} />
                Baca {todayLog.reading.pages}/{todayLog.reading.targetPages} hal
              </span>
            </div>
          </div>
        </div>

        {/* Dual-Track Book Pace Strip */}
        {activeBookPaces.length > 0 ? (
          <div
            className="rounded-[14px] p-3 space-y-2"
            style={{ background: 'var(--fill-2)' }}
          >
            <div className="flex items-center justify-between gap-2 text-[0.75rem] font-semibold uppercase tracking-wide" style={{ color: 'var(--label-2)' }}>
              <span className="truncate">Auto-Pace Buku (Target 28 Feb)</span>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="border-0 bg-transparent p-0 font-semibold cursor-pointer text-[0.75rem] whitespace-nowrap shrink-0"
                style={{ color: 'var(--accent-text)' }}
              >
                Lihat Semua
              </button>
            </div>
            {activeBookPaces.map(({ book, pace }) => {
              const unitShort = book.unitType === 'halaman' ? 'hal' : book.unitType;
              return (
                <div key={book.id} className="flex items-center justify-between gap-2 text-[0.875rem]">
                  <span className="truncate font-medium">{book.title}</span>
                  <span className="shrink-0 font-semibold" style={{ color: 'var(--accent-text)' }}>
                    {pace.dailyPace} {unitShort}/hari · {pace.percentComplete}%
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="w-full rounded-[14px] p-3 border-0 cursor-pointer flex items-center justify-between gap-2 text-left"
            style={{ background: 'var(--fill-2)' }}
          >
            <span className="text-[0.8125rem] font-medium" style={{ color: 'var(--label-2)' }}>
              Belum ada buku/e-modul PDF — tambah di Library agar Auto-Pace aktif
            </span>
            <span className="text-[0.8125rem] font-semibold whitespace-nowrap shrink-0" style={{ color: 'var(--accent-text)' }}>
              + Tambah
            </span>
          </button>
        )}

        {/* Primary Action Row (Max 2 buttons per Apple HIG!) */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setDrillSheetOpen(true)}
            className="apple-btn apple-btn--prominent w-full !px-3 whitespace-nowrap text-[0.875rem] sm:text-[0.9375rem]"
          >
            <Plus size={17} strokeWidth={2.4} className="shrink-0" />
            <span>Catat Drill</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('drill')}
            className="apple-btn apple-btn--tinted w-full !px-3 whitespace-nowrap text-[0.875rem] sm:text-[0.9375rem]"
          >
            <Sparkles size={16} strokeWidth={2.2} className="shrink-0" />
            <span>AI Bedah Soal</span>
          </button>
        </div>
      </section>

      {/* Special Checklist for Tryout Day or Sunday Evaluation */}
      {todayLog.dayMode === 'tryout_day' ? (
        <section>
          <div className="apple-section-label">Checklist Tryout Day</div>
          <div className="apple-list">
            {[
              { key: 'simulationDone' as const, label: 'Selesaikan Simulasi Full Tryout 7 Subtes' },
              { key: 'scoreLogged' as const, label: 'Catat skor & subtes terlemah' },
              { key: 'mistakesCaptured' as const, label: 'Foto soal paling susah ke AI Mastery Ladder' },
            ].map((item) => {
              const checked = Boolean(todayLog.tryoutChecklist?.[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  className="apple-list-row cursor-pointer"
                  onClick={() => toggleTryoutChecklist(item.key)}
                >
                  <div className="flex items-center gap-3">
                    {checked ? (
                      <CheckCircle2 size={21} style={{ color: 'var(--green)' }} />
                    ) : (
                      <Circle size={21} style={{ color: 'var(--label-3)' }} />
                    )}
                    <span className={checked ? 'line-through opacity-60' : 'font-medium'}>
                      {item.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {todayLog.dayMode === 'sunday_eval' ? (
        <section>
          <div className="apple-section-label">Checklist Evaluasi Minggu</div>
          <div className="apple-list">
            {[
              { key: 'mistakesReviewed' as const, label: 'Tinjau Mistake Bank minggu ini' },
              { key: 'weakRedrilled' as const, label: 'Re-drill minimal 1 topik lemah lewat AI Ladder' },
              { key: 'nextWeekPlanned' as const, label: 'Tandai jadwal Tryout & target buku minggu depan' },
            ].map((item) => {
              const checked = Boolean(todayLog.evalChecklist?.[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  className="apple-list-row cursor-pointer"
                  onClick={() => toggleEvalChecklist(item.key)}
                >
                  <div className="flex items-center gap-3">
                    {checked ? (
                      <CheckCircle2 size={21} style={{ color: 'var(--green)' }} />
                    ) : (
                      <Circle size={21} style={{ color: 'var(--label-3)' }} />
                    )}
                    <span className={checked ? 'line-through opacity-60' : 'font-medium'}>
                      {item.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Reward Wallet & Entertainment Timer + Focus Pomodoro (2-column on desktop) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Hybrid Reward Wallet Card */}
        <section className="apple-card flex flex-col justify-between gap-4" aria-label="Reward Wallet">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[0.8125rem] font-semibold uppercase tracking-wide" style={{ color: 'var(--label-2)' }}>
                <Gamepad2 size={15} />
                <span>Reward Wallet</span>
              </div>
              <div className="text-[1.875rem] font-bold tracking-tight mt-1 tabular-nums leading-none">
                {todayLog.allClearUnlocked
                  ? 'All Clear'
                  : formatCountdown(rewardStats.remainingSeconds)}
              </div>
              <p className="text-[0.8125rem] m-0 mt-1.5" style={{ color: 'var(--label-2)' }}>
                {todayLog.allClearUnlocked
                  ? `Target 100% lunas — bebas hiburan sampai ${profile.sleepCutoff} WIB.`
                  : `Terkumpul ${Math.round(todayLog.earnedRewardMinutes)} mnt · Terpakai ${Math.round(rewardStats.usedSeconds / 60)} mnt`}
              </p>
            </div>
            <span
              className="text-[0.75rem] font-semibold px-2.5 py-1 rounded-full shrink-0"
              style={{
                background: todayLog.allClearUnlocked || rewardStats.remainingSeconds > 0
                  ? 'rgba(52,199,89,0.16)'
                  : 'var(--fill-2)',
                color: todayLog.allClearUnlocked || rewardStats.remainingSeconds > 0
                  ? 'var(--green-text)'
                  : 'var(--label-2)',
              }}
            >
              {todayLog.allClearUnlocked
                ? 'Unlocked'
                : rewardStats.remainingSeconds > 0
                  ? 'Tersedia'
                  : 'Terkunci'}
            </span>
          </div>

          <div className="flex gap-2">
            {todayLog.activeTimer.running ? (
              <button
                type="button"
                onClick={pauseRewardTimer}
                className="apple-btn apple-btn--destructive w-full"
              >
                <Pause size={17} />
                <span>Jeda Hiburan</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={rewardStats.remainingSeconds <= 0 && !todayLog.allClearUnlocked}
                onClick={startRewardTimer}
                className="apple-btn apple-btn--success w-full"
              >
                <Play size={17} />
                <span>
                  {rewardStats.remainingSeconds > 0 || todayLog.allClearUnlocked
                    ? 'Mulai Waktu Hiburan'
                    : 'Selesaikan Soal Dulu'}
                </span>
              </button>
            )}
          </div>
        </section>

        {/* Built-in Focus Pomodoro Timer */}
        <section className="apple-card flex flex-col justify-between gap-3.5" aria-label="Focus Timer">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[0.8125rem] font-semibold uppercase tracking-wide" style={{ color: 'var(--label-2)' }}>
              <Timer size={15} />
              <span>Focus Lock-In</span>
            </div>
            <div className="apple-segmented">
              {[
                { id: 'pomodoro50' as const, label: '50m' },
                { id: 'pomodoro25' as const, label: '25m' },
                { id: 'break10' as const, label: '10m' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={focusPreset === p.id}
                  onClick={() => handleSelectFocusPreset(p.id)}
                  className="!min-h-[28px] !px-2.5 !text-[0.75rem]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[2rem] font-bold tracking-tight tabular-nums leading-none">
            {formatCountdown(focusSecondsLeft)}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFocusRunning((r) => !r)}
              className="apple-btn apple-btn--tinted flex-1"
            >
              {focusRunning ? <Pause size={17} /> : <Play size={17} />}
              <span>{focusRunning ? 'Jeda' : 'Mulai Fokus'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFocusRunning(false);
                setFocusSecondsLeft(FOCUS_DURATIONS[focusPreset]);
              }}
              aria-label="Reset timer fokus"
              className="apple-btn apple-btn--tinted !px-3"
            >
              <RotateCcw size={17} />
            </button>
          </div>
        </section>
      </div>

      {/* 3 Flexible Energy Blocks (No rigid clock prison — fluid & mood-adaptive!) */}
      <section className="space-y-3" aria-label="Tiga blok energi fleksibel">
        <div className="apple-section-label">Ritme Fleksibel Hari Ini (Boleh Loncat Sesuai Mood)</div>

        {/* Blok 1: Pagi */}
        <div className="apple-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                style={{ background: '#fff4e5', color: 'var(--orange)' }}
              >
                <Sun size={18} />
              </span>
              <h2 className="text-[1.0625rem] font-semibold m-0">Blok Pagi</h2>
              <span className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                05:40 – 09:00
              </span>
            </div>
            {activeBlock === 'morning' ? (
              <span
                className="text-[0.75rem] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
              >
                Sekarang
              </span>
            ) : null}
          </div>

          <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
            <button
              type="button"
              className="apple-list-row cursor-pointer"
              onClick={() => setWorkoutSheetOpen(true)}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: todayLog.workout.done ? 'var(--green)' : 'transparent',
                    border: todayLog.workout.done ? '0' : '2px solid var(--label-3)',
                    color: '#ffffff',
                  }}
                >
                  {todayLog.workout.done ? <Check size={14} strokeWidth={3} /> : null}
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-[0.9375rem] truncate">
                    Workout Tipis: {todayLog.workout.type} ({todayLog.workout.durationMinutes} mnt)
                  </div>
                  <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                    Bonus +{profile.workoutBonusMinutes} mnt Reward Wallet
                  </div>
                </div>
              </div>
              <span className="text-[0.8125rem] font-medium" style={{ color: 'var(--accent-text)' }}>
                {todayLog.workout.done ? 'Selesai' : 'Atur'}
              </span>
            </button>

            <button
              type="button"
              className="apple-list-row cursor-pointer"
              onClick={() => setDrillSheetOpen(true)}
            >
              <div className="min-w-0">
                <div className="font-medium text-[0.9375rem]">
                  Target Pembuka Pagi: {Math.min(profile.milestoneSoal, todayLog.targetSoal || 20)} Soal
                </div>
                <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                  Tembus {profile.milestoneSoal} soal langsung buka bonus +{profile.milestoneBonusMinutes} mnt hiburan!
                </div>
              </div>
              <span className="text-[0.8125rem] font-semibold" style={{ color: 'var(--accent-text)' }}>
                + Log
              </span>
            </button>
          </div>
        </div>

        {/* Blok 2: Siang - Sore */}
        <div className="apple-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                style={{ background: '#e8f4ff', color: 'var(--accent)' }}
              >
                <Sunset size={18} />
              </span>
              <h2 className="text-[1.0625rem] font-semibold m-0">Blok Siang – Sore</h2>
              <span className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                09:00 – 18:30
              </span>
            </div>
            {activeBlock === 'afternoon' ? (
              <span
                className="text-[0.75rem] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
              >
                Sekarang
              </span>
            ) : null}
          </div>

          <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
            PKL ALTO / sela istirahat / sesi drill gelombang ke-2. Kalau mood lagi on fire, bebas hajar 40–50 soal di sini supaya malam langsung All Clear!
          </p>

          {pendingTodayTasks.length > 0 ? (
            <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
              {pendingTodayTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="apple-list-row cursor-pointer"
                  onClick={() => toggleTask(t.id)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Circle size={19} style={{ color: 'var(--label-3)' }} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[0.9375rem] font-medium truncate">{t.title}</div>
                      <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                        {t.category} · {t.priority}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="apple-btn apple-btn--tinted w-full text-[0.875rem]"
            >
              Semua tugas selesai! Kelola di Tasks
            </button>
          )}
        </div>

        {/* Blok 3: Malam - Begadang */}
        <div className="apple-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                style={{ background: '#f0edff', color: 'var(--indigo)' }}
              >
                <Moon size={18} />
              </span>
              <h2 className="text-[1.0625rem] font-semibold m-0">Blok Malam – Begadang</h2>
              <span className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                18:30 – {profile.sleepCutoff}
              </span>
            </div>
            {activeBlock === 'night' ? (
              <span
                className="text-[0.75rem] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: 'var(--fill-2)', color: 'var(--indigo-text)' }}
              >
                Sekarang
              </span>
            ) : null}
          </div>

          <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
            <button
              type="button"
              className="apple-list-row cursor-pointer"
              onClick={() => onNavigate('drill')}
            >
              <div className="min-w-0">
                <div className="font-medium text-[0.9375rem]">
                  AI 4-Level Mastery Ladder (Hajar Soal Susah)
                </div>
                <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                  Tamat 1 topik (4 level lulus bersih) = auto-log soal + bonus +{profile.ladderBonusMinutes} mnt
                </div>
              </div>
              <span className="text-[0.8125rem] font-semibold" style={{ color: 'var(--accent-text)' }}>
                Buka
              </span>
            </button>

            <button
              type="button"
              className="apple-list-row cursor-pointer"
              onClick={openReadingModal}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: todayLog.reading.done ? 'var(--green)' : 'transparent',
                    border: todayLog.reading.done ? '0' : '2px solid var(--label-3)',
                    color: '#ffffff',
                  }}
                >
                  {todayLog.reading.done ? <Check size={14} strokeWidth={3} /> : null}
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-[0.9375rem]">
                    Baca Buku Sebelum Tidur ({todayLog.reading.pages}/{todayLog.reading.targetPages} hal)
                  </div>
                  <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                    {todayLog.reading.bookTitle
                      ? todayLog.reading.bookTitle
                      : `Bonus +${profile.readingBonusMinutes} mnt · Latih stamina baca LBI/PBM`}
                  </div>
                </div>
              </div>
              <span className="text-[0.8125rem] font-medium" style={{ color: 'var(--accent-text)' }}>
                Catat
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Modals / Sheets */}
      <QuickDrillSheet
        open={drillSheetOpen}
        onClose={() => setDrillSheetOpen(false)}
      />

      <AppleSheet
        open={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        title="Pilih Day Mode Hari Ini"
        subtitle="Kuota drill harian otomatis menyesuaikan ritmemu hari ini"
      >
        <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
          {(Object.keys(DAY_MODE_META) as DayMode[]).map((m) => {
            const info = DAY_MODE_META[m];
            const active = todayLog.dayMode === m;
            return (
              <button
                key={m}
                type="button"
                className="apple-list-row cursor-pointer"
                onClick={async () => {
                  await setDayMode(m);
                  setModeSheetOpen(false);
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ background: info.colorVar }}
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-[0.9375rem]">{info.label}</div>
                    <div className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                      {info.description}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[0.875rem] font-semibold">
                    {profile.dayModeDefaults[m]} soal
                  </div>
                  {active ? (
                    <span className="text-[0.75rem] font-semibold" style={{ color: 'var(--accent-text)' }}>
                      Aktif
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </AppleSheet>

      <AppleSheet
        open={workoutSheetOpen}
        onClose={() => setWorkoutSheetOpen(false)}
        title="Workout Tipis Pagi"
        subtitle={`Centang untuk klaim +${profile.workoutBonusMinutes} menit Reward Wallet`}
      >
        <div className="space-y-3">
          <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
            {WORKOUT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="apple-list-row cursor-pointer"
                onClick={async () => {
                  await toggleWorkout(preset.label, preset.duration, true);
                  setWorkoutSheetOpen(false);
                }}
              >
                <span className="font-medium">{preset.label}</span>
                <span className="text-[0.875rem]" style={{ color: 'var(--label-2)' }}>
                  {preset.duration} mnt
                </span>
              </button>
            ))}
          </div>
          {todayLog.workout.done ? (
            <button
              type="button"
              onClick={async () => {
                await toggleWorkout();
                setWorkoutSheetOpen(false);
              }}
              className="apple-btn apple-btn--destructive w-full"
            >
              Batalkan Status Workout Hari Ini
            </button>
          ) : null}
        </div>
      </AppleSheet>

      <AppleSheet
        open={readingSheetOpen}
        onClose={() => setReadingSheetOpen(false)}
        title="Baca Buku Sebelum Tidur"
        subtitle={`Target progresif hari ini: ${todayLog.reading.targetPages} halaman`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await saveReading(readPages, readBook, readNote);
            setReadingSheetOpen(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="rd-pages" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Jumlah Halaman Selesai
            </label>
            <input
              id="rd-pages"
              type="number"
              min={0}
              max={200}
              value={readPages}
              onChange={(e) => setReadPages(Math.max(0, Number(e.target.value) || 0))}
              className="apple-field font-semibold"
              required
            />
          </div>
          <div>
            <label htmlFor="rd-book" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Judul Buku / Artikel
            </label>
            <input
              id="rd-book"
              type="text"
              placeholder="mis. Atomic Habits / Artikel Opini"
              value={readBook}
              onChange={(e) => setReadBook(e.target.value)}
              className="apple-field"
            />
          </div>
          <div>
            <label htmlFor="rd-note" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              1 Ide Utama / Kosakata Baru (Opsional)
            </label>
            <textarea
              id="rd-note"
              rows={2}
              placeholder="Catat 1 hal menarik dari bacaan malam ini..."
              value={readNote}
              onChange={(e) => setReadNote(e.target.value)}
              className="apple-field !py-2.5"
            />
          </div>
          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setReadingSheetOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
              Simpan Progres Baca
            </button>
          </div>
        </form>
      </AppleSheet>
    </div>
  );
};
