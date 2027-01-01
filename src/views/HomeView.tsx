import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Flame,
  FolderOpen,
  Heart,
  Loader2,
  Lock,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST, SUBTES_MAP } from '../data/subtes';
import {
  daysBetween,
  formatCountdown,
  formatIndonesianDate,
  formatShortDate,
  getGreetingWib,
  getNextWeekId,
  getUpcomingWeekDays,
} from '../lib/logicalDate';
import {
  callAiV2,
  normalizeGeneratedQuestions,
  type GenerateBatchResponse,
  type ParseCommandResponse,
  type SundayStrategistResponse,
} from '../lib/aiClient';
import { downloadFileFromDrive } from '../lib/googleDrive';
import { getModuleFile } from '../lib/pdfStore';
import { renderPdfPageSlice } from '../lib/pdfProcessor';
import { compressQuestionImage } from '../lib/imageUtils';
import type {
  BankResource,
  MistakeItem,
  NavTab,
  QuizQuestion,
  QuizSession,
  SubtesCode,
  WeeklyDayTarget,
  WeeklyPlan,
} from '../types/models';
import { QuizPlayer } from '../components/QuizPlayer';
import { AppleSheet } from '../components/AppleSheet';
import { ManualMistakeModal } from '../components/ManualMistakeModal';
import { MathText } from '../components/MathText';

export interface PendingResourceDrill {
  resource: BankResource;
  startPage: number;
  endPage: number;
  sectionLabel: string;
  count?: number;
}

interface HomeViewProps {
  onNavigate: (tab: NavTab) => void;
  autoMicroStart?: boolean;
  onConsumedMicroStart?: () => void;
  pendingResourceDrill?: PendingResourceDrill | null;
  onConsumedResourceDrill?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  autoMicroStart = false,
  onConsumedMicroStart,
  pendingResourceDrill = null,
  onConsumedResourceDrill,
}) => {
  const {
    logicalToday,
    currentWeekId,
    autoDayType,
    profile,
    todayProgress,
    todayFocusSubtes,
    todayFocusNote,
    dailyProgress,
    quizSessions,
    mistakes,
    weeklyPlans,
    resources,
    tryoutDays,
    driveAccessToken,
    connectGoogleDrive,
    getIdToken,
    saveQuizSession,
    bypassCooldownOverdrive,
    saveTryoutToday,
    toggleMistakeReviewed,
    incrementMistakeEscalated,
    deleteMistake,
    saveWeeklyPlan,
  } = useApp();

  // Live 1s clock for Cooldown Countdown
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Active Quiz Session state
  const [activeSession, setActiveSession] = useState<QuizSession | null>(null);

  // Prompt Bar state
  const [promptInput, setPromptInput] = useState('');
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [escalating, setEscalating] = useState(false);

  // E-Book & Page Range Picker modal (when user clicks "Pilih E-Book" or section not yet indexed)
  const [ebookPickerOpen, setEbookPickerOpen] = useState(false);
  const [pickedResId, setPickedResId] = useState<string>('');
  const [pickedStartPage, setPickedStartPage] = useState<number>(1);
  const [pickedEndPage, setPickedEndPage] = useState<number>(5);
  const [pickedLabel, setPickedLabel] = useState<string>('');
  const [pickedCount, setPickedCount] = useState<number>(10);

  // Sunday Evaluation & Tryout state
  const [manualMistakeOpen, setManualMistakeOpen] = useState(false);
  const [mistakeFilter, setMistakeFilter] = useState<SubtesCode | 'ALL'>('ALL');
  const [strategistLoading, setStrategistLoading] = useState(false);
  const [draftPlan, setDraftPlan] = useState<WeeklyPlan | null>(null);
  const [planSavedNotice, setPlanSavedNotice] = useState(false);
  const [tryoutScoreInput, setTryoutScoreInput] = useState<string>(
    todayProgress.tryoutScore ? String(todayProgress.tryoutScore) : ''
  );
  const [tryoutNoteInput, setTryoutNoteInput] = useState<string>(todayProgress.tryoutNote || '');
  const [tryoutSaved, setTryoutSaved] = useState(false);

  const daysToUtbk = Math.max(0, daysBetween(logicalToday, profile.utbkDate));
  const daysToFeb = Math.max(0, daysBetween(logicalToday, profile.targetFinishDate));
  const targetSoal = todayProgress.targetSoal || profile.defaultDailyTarget;
  const pctToday =
    targetSoal > 0 ? Math.min(100, Math.round((todayProgress.completedSoal / targetSoal) * 100)) : 0;
  const isOverdrive = targetSoal > 0 && todayProgress.completedSoal > targetSoal;

  // Cooldown Countdown math
  const cooldownSecondsLeft = useMemo(() => {
    if (!todayProgress.cooldownEndsAt || todayProgress.cooldownBypassed) return 0;
    return Math.max(0, Math.floor((todayProgress.cooldownEndsAt - nowMs) / 1000));
  }, [todayProgress.cooldownEndsAt, todayProgress.cooldownBypassed, nowMs]);

  const inCooldown = autoDayType === 'drill' && cooldownSecondsLeft > 0;

  // Weekly aggregated 7-subtes accuracy (for both Sunday Evaluation & "Drill Subtes Terlemah"!)
  const weeklyStats = useMemo(() => {
    const totals: Record<SubtesCode, { total: number; correct: number }> = {
      PM: { total: 0, correct: 0 },
      PK: { total: 0, correct: 0 },
      PU: { total: 0, correct: 0 },
      PPU: { total: 0, correct: 0 },
      PBM: { total: 0, correct: 0 },
      LBI: { total: 0, correct: 0 },
      LBE: { total: 0, correct: 0 },
    };
    let weekTotalSoal = 0;
    for (const day of Object.values(dailyProgress)) {
      if (day.weekId !== currentWeekId) continue;
      weekTotalSoal += day.completedSoal;
      for (const s of SUBTES_LIST) {
        const st = day.subtesStats[s.code];
        if (st) {
          totals[s.code].total += st.total;
          totals[s.code].correct += st.correct;
        }
      }
    }

    const rows = SUBTES_LIST.map((meta) => {
      const t = totals[meta.code];
      const acc = t.total > 0 ? Math.round((t.correct / t.total) * 100) : null;
      return { meta, total: t.total, correct: t.correct, acc };
    });

    const weakest =
      [...rows]
        .filter((r) => r.acc !== null)
        .sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100))[0]?.meta.code ?? 'PK';

    return { totals, rows, weekTotalSoal, weakest };
  }, [dailyProgress, currentWeekId]);

  const weekMistakes = useMemo(
    () =>
      mistakes.filter(
        (m) =>
          (m.weekId === currentWeekId || !m.reviewed) &&
          (mistakeFilter === 'ALL' || m.subtes === mistakeFilter)
      ),
    [mistakes, currentWeekId, mistakeFilter]
  );

  const nextWeekId = useMemo(() => getNextWeekId(logicalToday), [logicalToday]);
  const activeWeeklyPlan = draftPlan ?? weeklyPlans[nextWeekId] ?? null;

  // =========================================================================
  // CORE QUIZ GENERATORS (FREE / MICROSTART / E-BOOK PHASE 1 / PHASE 2 3-LEVEL)
  // =========================================================================

  const runFreeQuiz = async (
    subtes: SubtesCode | 'MIXED',
    count: number,
    hotsCount: number,
    promptLabel: string,
    phase: 'free' | 'microstart' = 'free',
    topicHint?: string
  ) => {
    setAiError(null);
    setLoadingMsg(
      phase === 'microstart'
        ? 'Menyiapkan 3 soal pemanasan cepat (pecah rasa kosong)...'
        : `AI sedang menyusun ${count} soal ${subtes === 'MIXED' ? 'UTBK' : subtes}${hotsCount > 0 ? ` (${hotsCount} HOTS)` : ''}...`
    );

    try {
      const token = await getIdToken();
      const safeCount = Math.min(15, Math.max(1, count));
      const safeHots = Math.min(safeCount, Math.max(0, hotsCount));

      // Split batches > 6 into 2 crisp sequential/parallel calls for maximum math accuracy & speed
      const collected: QuizQuestion[] = [];
      if (safeCount > 6) {
        const firstCount = Math.ceil(safeCount / 2);
        const secondCount = safeCount - firstCount;
        const firstHots = Math.min(firstCount, Math.ceil(safeHots / 2));
        const secondHots = Math.max(0, safeHots - firstHots);

        const [res1, res2] = await Promise.all([
          callAiV2<GenerateBatchResponse>(
            {
              action: 'generate_batch',
              subtes,
              count: firstCount,
              hotsCount: firstHots,
              phase,
              topicHint,
            },
            token
          ),
          callAiV2<GenerateBatchResponse>(
            {
              action: 'generate_batch',
              subtes,
              count: secondCount,
              hotsCount: secondHots,
              phase,
              topicHint,
            },
            token
          ),
        ]);
        collected.push(...normalizeGeneratedQuestions(res1.questions, 1));
        collected.push(...normalizeGeneratedQuestions(res2.questions, collected.length + 1));
      } else {
        const res = await callAiV2<GenerateBatchResponse>(
          {
            action: 'generate_batch',
            subtes,
            count: safeCount,
            hotsCount: safeHots,
            phase,
            topicHint,
          },
          token
        );
        collected.push(...normalizeGeneratedQuestions(res.questions, 1));
      }

      if (collected.length === 0) {
        throw new Error('AI tidak menghasilkan soal. Coba ulangi prompt-nya ya.');
      }

      const now = new Date().toISOString();
      const newSession: QuizSession = {
        id: `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        logicalDate: logicalToday,
        weekId: currentWeekId,
        prompt: promptLabel,
        mode: phase === 'microstart' ? 'microstart' : 'free',
        subtes,
        questions: collected,
        answers: {},
        currentIndex: 0,
        completed: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveQuizSession(newSession);
      setActiveSession(newSession);
      setPromptInput('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat soal latihan.');
    } finally {
      setLoadingMsg(null);
    }
  };

  /**
   * PHASE 1 — E-BOOK / FOTO SMART PAGE SLICING -> VARIAN 1 (UBAH ANGKA) PER QUESTION
   */
  const runEbookPhase1 = async (
    resource: BankResource,
    startPage: number,
    endPage: number,
    sectionLabel: string,
    maxCount = 10
  ) => {
    setAiError(null);
    setLoadingMsg(`Mengambil file "${resource.title}"...`);
    try {
      let fileBlob: Blob | null = null;

      if (resource.storage === 'local_indexeddb') {
        const rec = await getModuleFile(resource.id);
        if (rec) fileBlob = rec.blob;
      }

      if (!fileBlob && resource.driveFileId) {
        let token = driveAccessToken;
        if (!token) {
          setLoadingMsg('Menghubungkan Google Drive 5 TB untuk membaca PDF...');
          token = await connectGoogleDrive();
        }
        if (!token) {
          throw new Error(
            'Perlu koneksi Google Drive untuk membaca e-book ini. Klik Hubungkan Google Drive di tab Bank Soal / Settings.'
          );
        }
        fileBlob = await downloadFileFromDrive(resource.driveFileId, token);
      }

      if (!fileBlob) {
        throw new Error(
          'File PDF/foto tidak ditemukan di perangkat ini. Upload file di tab Bank Soal atau hubungkan Google Drive 5 TB.'
        );
      }

      let pageImages: Array<{ pageNumber: number; base64: string; mimeType: string; text?: string }> = [];

      if (resource.type === 'image') {
        setLoadingMsg('Mengompresi foto soal untuk dibaca Gemini Vision...');
        const comp = await compressQuestionImage(fileBlob);
        pageImages = [{ pageNumber: 1, base64: comp.base64, mimeType: comp.mimeType }];
      } else {
        setLoadingMsg(
          `Mengekstrak halaman ${startPage}–${Math.min(endPage, startPage + 4)} dari "${resource.title}" (${sectionLabel || 'Bab'})...`
        );
        const sliced = await renderPdfPageSlice(fileBlob, startPage, endPage, 5);
        pageImages = sliced.pages.map((p) => ({
          pageNumber: p.pageNumber,
          base64: p.base64,
          mimeType: p.mimeType,
          text: p.text,
        }));
      }

      setLoadingMsg(
        `Gemini Vision sedang membaca ${pageImages.length} halaman & membuat Fase 1 (Varian 1 • Ubah Angka)...`
      );
      const idToken = await getIdToken();
      const res = await callAiV2<GenerateBatchResponse>(
        {
          action: 'generate_batch',
          subtes: resource.subtes === 'ALL' ? 'MIXED' : resource.subtes,
          count: Math.min(10, Math.max(1, maxCount)),
          hotsCount: 0,
          phase: 'v1_screening',
          pageImages,
        },
        idToken
      );

      const normalized = normalizeGeneratedQuestions(res.questions, 1);
      if (normalized.length === 0) {
        throw new Error(
          'AI tidak menemukan soal yang jelas di halaman tersebut. Coba pilih nomor halaman yang memuat soal.'
        );
      }

      const now = new Date().toISOString();
      const session: QuizSession = {
        id: `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        logicalDate: logicalToday,
        weekId: currentWeekId,
        prompt: `E-Book: ${resource.title} (${sectionLabel || `Hal ${startPage}-${endPage}`})`,
        mode: 'ebook_phase1',
        subtes: resource.subtes === 'ALL' ? 'MIXED' : resource.subtes,
        resourceId: resource.id,
        resourceTitle: resource.title,
        sectionLabel: sectionLabel || `Hal ${startPage}–${endPage}`,
        questions: normalized,
        answers: {},
        currentIndex: 0,
        completed: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveQuizSession(session);
      setActiveSession(session);
      setPromptInput('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membaca E-Book PDF.');
    } finally {
      setLoadingMsg(null);
    }
  };

  /**
   * PHASE 2 — 3-LEVEL ESCALATION (Level 1 Ubah Angka -> Level 2 Ubah Sedikit -> Level 3 Ubah Banyak HOTS)
   */
  const runPhase2Escalate = async (
    targetQuestions: QuizQuestion[],
    sourceMistakeId?: string
  ) => {
    if (targetQuestions.length === 0) return;
    setEscalating(true);
    setAiError(null);
    setLoadingMsg(
      `Membuat Eskalasi 3 Level (Ubah Angka → Ubah Sedikit → Ubah Banyak HOTS) untuk ${targetQuestions.length} soal...`
    );

    try {
      const token = await getIdToken();
      const allGenerated: QuizQuestion[] = [];

      // Cap to 4 source questions per escalation deck (= 12 focused questions) so latency stays crisp!
      for (const src of targetQuestions.slice(0, 4)) {
        const res = await callAiV2<GenerateBatchResponse>(
          {
            action: 'escalate_3_levels',
            subtes: src.subtes,
            originalQuestionMd: src.originalQuestionMd || src.questionMarkdown,
            sourceQuestionNumber: src.sourceQuestionNumber ?? src.index,
          },
          token
        );
        const norm = normalizeGeneratedQuestions(res.questions, allGenerated.length + 1).map((q) => ({
          ...q,
          sourceQuestionNumber: src.sourceQuestionNumber ?? src.index,
          originalQuestionMd: src.originalQuestionMd || src.questionMarkdown,
        }));
        allGenerated.push(...norm);
      }

      if (allGenerated.length === 0) {
        throw new Error('Gagal membuat variasi 3 level.');
      }

      if (sourceMistakeId) {
        await incrementMistakeEscalated(sourceMistakeId);
      }

      const now = new Date().toISOString();
      const session: QuizSession = {
        id: `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        logicalDate: logicalToday,
        weekId: currentWeekId,
        prompt: `Eskalasi 3 Level (${targetQuestions.map((q) => `#${q.sourceQuestionNumber ?? q.index}`).join(', ')})`,
        mode: sourceMistakeId ? 'mistake_redrill' : 'escalate_3level',
        subtes: targetQuestions.length === 1 ? targetQuestions[0].subtes : 'MIXED',
        questions: allGenerated,
        answers: {},
        currentIndex: 0,
        completed: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveQuizSession(session);
      setActiveSession(session);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membuat eskalasi 3 level.');
    } finally {
      setEscalating(false);
      setLoadingMsg(null);
    }
  };

  // Auto-trigger 3-Soal Micro-Start when arriving from iPhone Push / Telegram `?quick=microstart`!
  const microStartFiredRef = useRef(false);
  useEffect(() => {
    if (autoMicroStart && !microStartFiredRef.current) {
      microStartFiredRef.current = true;
      onConsumedMicroStart?.();
      void runFreeQuiz(
        weeklyStats.weakest,
        3,
        0,
        '⚡ 3 Soal Pemanasan Anti-Kosong',
        'microstart',
        'Soal ringan pemecah mager, ringkas & langsung membangun momentum'
      );
    }
  }, [autoMicroStart]);

  // Auto-trigger E-Book Phase 1 when coming from Bank Soal "⚡ Drill Bab Ini"
  useEffect(() => {
    if (pendingResourceDrill) {
      const p = pendingResourceDrill;
      onConsumedResourceDrill?.();
      void runEbookPhase1(p.resource, p.startPage, p.endPage, p.sectionLabel, p.count ?? 10);
    }
  }, [pendingResourceDrill]);

  /**
   * NATURAL LANGUAGE AI COMMAND BAR HANDLER
   */
  const handlePromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = promptInput.trim();
    if (!raw || loadingMsg) return;

    setAiError(null);
    setLoadingMsg('Memahami perintahmu...');
    try {
      const token = await getIdToken();
      const latestSession = quizSessions[0];
      const lastSessionSummary = latestSession
        ? {
            questionNumbers: latestSession.questions.map((q, i) => q.sourceQuestionNumber ?? i + 1),
            wrongNumbers: latestSession.questions
              .filter((q) => latestSession.answers[q.id] && !latestSession.answers[q.id].isCorrect)
              .map((q, i) => q.sourceQuestionNumber ?? i + 1),
            resourceTitle: latestSession.resourceTitle,
            sectionLabel: latestSession.sectionLabel,
          }
        : undefined;

      const parsed = await callAiV2<ParseCommandResponse>(
        {
          action: 'parse_command',
          userPrompt: raw,
          availableResources: resources.map((r) => ({
            id: r.id,
            title: r.title,
            subtes: r.subtes,
            sections: r.sections.map((s) => ({
              label: s.label,
              startPage: s.startPage,
              endPage: s.endPage,
            })),
          })),
          lastSessionSummary,
        },
        token
      );

      // Intent 1: Phase 2 Escalate 3 Levels from last session!
      if (parsed.intent === 'escalate_3level') {
        if (!latestSession) {
          throw new Error('Belum ada sesi latihan sebelumnya untuk dieskalasi. Buat sesi dulu ya!');
        }
        const wanted = new Set(parsed.targetNumbers ?? []);
        let targets = latestSession.questions.filter((q, idx) =>
          wanted.has(q.sourceQuestionNumber ?? idx + 1)
        );
        if (targets.length === 0) {
          // Fallback to wrong answers in latest session
          targets = latestSession.questions.filter(
            (q) => latestSession.answers[q.id] && !latestSession.answers[q.id].isCorrect
          );
        }
        if (targets.length === 0) targets = latestSession.questions.slice(0, 2);
        await runPhase2Escalate(targets);
        return;
      }

      // Intent 2: E-Book Phase 1 from Bank Soal!
      if (parsed.intent === 'ebook_phase1' && parsed.resourceId) {
        const resObj = resources.find((r) => r.id === parsed.resourceId);
        if (resObj) {
          const matchedSection = parsed.sectionLabel
            ? resObj.sections.find(
                (s) => s.label.toLowerCase() === parsed.sectionLabel!.toLowerCase()
              )
            : undefined;

          if (matchedSection) {
            await runEbookPhase1(
              resObj,
              matchedSection.startPage,
              matchedSection.endPage,
              matchedSection.label,
              parsed.count || 10
            );
            return;
          }

          if (resObj.type === 'image') {
            await runEbookPhase1(resObj, 1, 1, resObj.title, parsed.count || 5);
            return;
          }

          // Resource found, but requested section isn't bookmarked yet -> open crisp 2-second Page Picker!
          setLoadingMsg(null);
          setPickedResId(resObj.id);
          setPickedStartPage(1);
          setPickedEndPage(Math.min(5, resObj.pageCount || 5));
          setPickedLabel(parsed.sectionQuery || '');
          setPickedCount(parsed.count || 10);
          setEbookPickerOpen(true);
          return;
        }
      }

      // Intent 3: Free Generate ("cari soal latihan PU 10 soal dan 5 diantaranya HOTS")
      await runFreeQuiz(
        parsed.subtes || 'PU',
        parsed.count || 5,
        parsed.hotsCount || 0,
        raw,
        'free',
        parsed.topicHint
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menjalankan perintah AI.');
      setLoadingMsg(null);
    }
  };

  /**
   * SUNDAY AI WEEKLY STRATEGIST
   */
  const handleRunWeeklyStrategist = async () => {
    setStrategistLoading(true);
    setAiError(null);
    try {
      const token = await getIdToken();
      const upcomingDays = getUpcomingWeekDays(nextWeekId);
      const res = await callAiV2<SundayStrategistResponse>(
        {
          action: 'sunday_strategist',
          weeklyStatsBySubtes: weeklyStats.totals,
          wrongTopics: mistakes
            .filter((m) => m.weekId === currentWeekId)
            .map((m) => ({ subtes: m.subtes, topicName: m.topicName, sourceLabel: m.sourceLabel })),
          daysToUtbk,
          upcomingWeekDays: upcomingDays,
          defaultDailyTarget: profile.defaultDailyTarget,
        },
        token
      );

      const now = new Date().toISOString();
      const normalizedTargets: WeeklyDayTarget[] = upcomingDays.map((d, idx) => {
        const aiDay = res.dailyTargets?.[idx];
        return {
          dayName: d.dayName,
          dateIso: d.dateIso,
          focusSubtes:
            Array.isArray(aiDay?.focusSubtes) && aiDay.focusSubtes.length > 0
              ? aiDay.focusSubtes
              : [weeklyStats.weakest],
          targetSoal: Math.max(10, Math.min(100, Number(aiDay?.targetSoal) || profile.defaultDailyTarget)),
          focusNote: aiDay?.focusNote || 'Fokus drill + eskalasi soal salah',
        };
      });

      const plan: WeeklyPlan = {
        weekId: nextWeekId,
        generatedFromWeekId: currentWeekId,
        diagnosisMd: res.diagnosisMd || 'Analisis mingguan siap.',
        strategyType: res.strategyType === 'balanced' ? 'balanced' : 'focused',
        dailyTargets: normalizedTargets,
        recommendedSources: res.recommendedSources || [],
        locked: false,
        createdAt: now,
        updatedAt: now,
      };
      setDraftPlan(plan);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menyusun strategi mingguan AI.');
    } finally {
      setStrategistLoading(false);
    }
  };

  const handleLockWeeklyPlan = async () => {
    if (!activeWeeklyPlan) return;
    const lockedPlan: WeeklyPlan = { ...activeWeeklyPlan, locked: true };
    await saveWeeklyPlan(lockedPlan);
    setDraftPlan(lockedPlan);
    setPlanSavedNotice(true);
    window.setTimeout(() => setPlanSavedNotice(false), 3000);
  };

  const handleEscalatingMistake = async (m: MistakeItem) => {
    const q: QuizQuestion = {
      id: m.id,
      index: 1,
      subtes: m.subtes,
      topicName: m.topicName,
      variantTag: 'Evaluasi Salah',
      isHots: false,
      questionMarkdown: m.questionMarkdown,
      originalQuestionMd: m.questionMarkdown,
      options: [],
      correctOption: 'A',
      hint: '',
      explanationMarkdown: m.coreConceptMd,
    };
    await runPhase2Escalate([q], m.id);
  };

  // =========================================================================
  // ACTIVE QUIZ VIEW (FULL FOCUS!)
  // =========================================================================
  if (activeSession) {
    return (
      <QuizPlayer
        session={activeSession}
        onUpdateSession={setActiveSession}
        onExit={() => setActiveSession(null)}
        onEscalateQuestions={(qs) => runPhase2Escalate(qs)}
        escalating={escalating}
      />
    );
  }

  // =========================================================================
  // VIEW A — HARI MINGGU (AUTO-DETECT): RUANG EVALUASI MINGGU
  // =========================================================================
  if (autoDayType === 'sunday_eval') {
    return (
      <div className="space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[0.8125rem] font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--teal)' }}>
              🧘 Hari Minggu • Ruang Evaluasi Otomatis · {formatIndonesianDate(logicalToday)}
            </p>
            <h1 className="text-[1.75rem] sm:text-[2.125rem] font-bold tracking-tight leading-tight m-0 mt-0.5">
              Evaluasi &amp; Strategi Minggu
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-2 text-[0.8125rem]">
              <span className="px-2.5 py-0.5 rounded-full font-semibold" style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}>
                {weeklyStats.weekTotalSoal} soal minggu ini
              </span>
              <span className="px-2.5 py-0.5 rounded-full font-semibold" style={{ background: '#fff3e2', color: 'var(--orange-text)' }}>
                H-{daysToUtbk} UTBK April
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setManualMistakeOpen(true)}
            className="apple-btn apple-btn--prominent !px-4"
          >
            <Camera size={17} />
            <span>Input Soal Salah</span>
          </button>
        </header>

        {loadingMsg ? (
          <div className="apple-card flex items-center gap-3 text-[0.9375rem] font-medium">
            <Loader2 size={20} className="animate-spin shrink-0" style={{ color: 'var(--accent)' }} />
            <span>{loadingMsg}</span>
          </div>
        ) : null}

        {aiError ? (
          <div
            className="apple-card flex items-start gap-2.5 text-[0.875rem]"
            style={{ background: '#ffeceb', color: 'var(--red-text)' }}
          >
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
        ) : null}

        {/* BAGIAN 1: RADAR KELEMAHAN 7 SUBTES */}
        <section className="apple-card space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[1.0625rem] font-bold m-0">1. Radar Kelemahan 7 Subtes Minggu Ini</h2>
              <p className="text-[0.8125rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
                Gabungan hasil drill otomatis di web + input manual soal salah dari luar web
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {weeklyStats.rows.map(({ meta, total, acc }) => (
              <div key={meta.code} className="space-y-1">
                <div className="flex items-center justify-between text-[0.875rem]">
                  <span className="font-semibold">
                    {meta.code}{' '}
                    <span className="font-normal" style={{ color: 'var(--label-2)' }}>
                      · {meta.shortName}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {total > 0 ? `${total} soal · ${acc}%` : 'Belum ada data'}
                  </span>
                </div>
                <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${acc ?? 0}%`,
                      background:
                        acc === null
                          ? 'transparent'
                          : acc >= 80
                            ? 'var(--green)'
                            : acc >= 60
                              ? 'var(--orange)'
                              : 'var(--red)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* DAFTAR SOAL SALAH MINGGU INI */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="apple-section-label !pb-0">Soal Salah &amp; Rawan ({weekMistakes.length})</div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {(['ALL', ...SUBTES_LIST.map((s) => s.code)] as Array<SubtesCode | 'ALL'>).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setMistakeFilter(c)}
                  className="min-h-[32px] px-3 rounded-full border-0 text-[0.75rem] font-semibold cursor-pointer shrink-0"
                  style={{
                    background: mistakeFilter === c ? 'var(--accent-fill)' : '#ffffff',
                    color: mistakeFilter === c ? '#ffffff' : 'var(--label)',
                  }}
                >
                  {c === 'ALL' ? 'Semua' : c}
                </button>
              ))}
            </div>
          </div>

          {weekMistakes.length === 0 ? (
            <div className="apple-card text-center py-6 space-y-2">
              <p className="font-semibold m-0">Belum ada soal salah tercatat minggu ini</p>
              <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
                Kalau kamu sempat drill di buku / ALTO / Tryout luar web, klik <strong>Input Soal Salah</strong> di kanan atas biar ikut dianalisis AI!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {weekMistakes.slice(0, 15).map((m) => {
                const sub = SUBTES_MAP[m.subtes];
                return (
                  <div key={m.id} className="apple-card space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="text-[0.75rem] font-bold px-2 py-0.5 rounded-full"
                            style={{ background: sub.pastelBg, color: sub.textColor }}
                          >
                            {m.subtes}
                          </span>
                          <span className="font-semibold text-[0.9375rem]">{m.topicName}</span>
                          {m.reviewed ? (
                            <span
                              className="text-[0.7rem] font-semibold px-2 py-0.5 rounded-full"
                              style={{ background: '#e7f9ec', color: 'var(--green-text)' }}
                            >
                              Sudah Dibedah
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[0.75rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                          {m.sourceLabel} · {formatShortDate(m.logicalDate)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteMistake(m.id)}
                        aria-label="Hapus catatan salah"
                        className="border-0 bg-transparent p-1.5 cursor-pointer"
                        style={{ color: 'var(--label-2)' }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <div className="rounded-[12px] p-3 text-[0.875rem]" style={{ background: 'var(--fill-2)' }}>
                      <MathText text={m.questionMarkdown} />
                      {m.coreConceptMd ? (
                        <div className="mt-2 pt-2 text-[0.8125rem]" style={{ borderTop: '0.5px solid var(--separator)', color: 'var(--label-2)' }}>
                          <strong>Catatan Kunci:</strong> <MathText text={m.coreConceptMd} />
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={escalating}
                        onClick={() => handleEscalatingMistake(m)}
                        className="apple-btn apple-btn--prominent !min-h-[38px] !px-3.5 !text-[0.8125rem]"
                      >
                        <Zap size={15} />
                        <span>Bedah &amp; Eskalasi 3 Level</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMistakeReviewed(m.id)}
                        className="apple-btn apple-btn--tinted !min-h-[38px] !px-3.5 !text-[0.8125rem]"
                      >
                        <CheckCircle2 size={15} />
                        <span>{m.reviewed ? 'Batal Tandai' : 'Tandai Paham'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* BAGIAN 2: AI WEEKLY STRATEGIST (SUSUN 1 MINGGU KE DEPAN) */}
        <section className="apple-card space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[1.0625rem] font-bold m-0">2. Susun Fokus 1 Minggu ke Depan</h2>
              <p className="text-[0.8125rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
                AI menilai apakah minggu depan sebaiknya <strong>fokus berat ke subtes lemah</strong> atau <strong>seimbang</strong>
              </p>
            </div>
            <button
              type="button"
              disabled={strategistLoading}
              onClick={handleRunWeeklyStrategist}
              className="apple-btn apple-btn--prominent !min-h-[40px] !px-4"
            >
              {strategistLoading ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
              <span>{activeWeeklyPlan ? 'Analisis Ulang AI' : 'Minta Saran AI Minggu Depan'}</span>
            </button>
          </div>

          {activeWeeklyPlan ? (
            <div className="space-y-4">
              <div className="rounded-[14px] p-3.5 space-y-2" style={{ background: '#f1f6ff' }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-[0.75rem] font-bold px-2.5 py-0.5 rounded-full"
                    style={{
                      background: activeWeeklyPlan.strategyType === 'focused' ? '#fff3e2' : '#e7f9ec',
                      color: activeWeeklyPlan.strategyType === 'focused' ? 'var(--orange-text)' : 'var(--green-text)',
                    }}
                  >
                    Strategi:{' '}
                    {activeWeeklyPlan.strategyType === 'focused'
                      ? 'Fokus Berat ke Subtes Lemah'
                      : 'Seimbang 7 Subtes'}
                  </span>
                  {activeWeeklyPlan.locked ? (
                    <span
                      className="text-[0.75rem] font-bold px-2.5 py-0.5 rounded-full"
                      style={{ background: '#e7f9ec', color: 'var(--green-text)' }}
                    >
                      🔒 Terkunci untuk Minggu Depan
                    </span>
                  ) : null}
                </div>
                <MathText text={activeWeeklyPlan.diagnosisMd} className="text-[0.9rem]" />
              </div>

              <div className="space-y-2">
                {activeWeeklyPlan.dailyTargets.map((day, idx) => (
                  <div
                    key={day.dateIso}
                    className="rounded-[14px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    style={{ background: 'var(--fill-2)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[0.9375rem]">
                          {day.dayName}, {formatShortDate(day.dateIso)}
                        </span>
                        {day.focusSubtes.map((code) => (
                          <span
                            key={code}
                            className="text-[0.75rem] font-bold px-2 py-0.5 rounded-full"
                            style={{
                              background: SUBTES_MAP[code]?.pastelBg || '#e8f2ff',
                              color: SUBTES_MAP[code]?.textColor || 'var(--accent-text)',
                            }}
                          >
                            {code}
                          </span>
                        ))}
                      </div>
                      <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                        {day.focusNote}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={10}
                        max={120}
                        aria-label={`Target soal ${day.dayName}`}
                        value={day.targetSoal}
                        onChange={(e) => {
                          const val = Math.max(10, Math.min(120, Number(e.target.value) || 40));
                          const nextTargets = activeWeeklyPlan.dailyTargets.map((item, i) =>
                            i === idx ? { ...item, targetSoal: val } : item
                          );
                          setDraftPlan({ ...activeWeeklyPlan, dailyTargets: nextTargets, locked: false });
                        }}
                        className="apple-field !w-[76px] !min-h-[38px] !py-1 text-center font-bold"
                      />
                      <span className="text-[0.8125rem] font-medium" style={{ color: 'var(--label-2)' }}>
                        soal
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLockWeeklyPlan}
                className="apple-btn apple-btn--success w-full"
              >
                <Lock size={17} />
                <span>
                  {planSavedNotice
                    ? '✓ Rencana Minggu Depan Resmi Terkunci!'
                    : 'Kunci Rencana Minggu Depan (Aktif Otomatis Senin–Sabtu)'}
                </span>
              </button>
            </div>
          ) : (
            <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
              Klik tombol di atas — AI akan menganalisis skor 7 subtes minggu ini dan membuatkan rencana target harian Senin–Sabtu depan!
            </p>
          )}
        </section>

        {/* BAGIAN 3: BERBURU & TAMBAH SOURCE SOAL (AMUNISI MINGGU DEPAN) */}
        <section className="apple-card space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[1.0625rem] font-bold m-0">3. Berburu &amp; Tambah Source Soal</h2>
              <p className="text-[0.8125rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
                Hari Minggu juga waktunya stok e-book / PDF / foto soal baru untuk topik yang masih merah
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bank')}
              className="apple-btn apple-btn--tinted !min-h-[40px] !px-3.5"
            >
              <FolderOpen size={16} />
              <span>Buka Bank Soal ({resources.length})</span>
            </button>
          </div>

          {activeWeeklyPlan?.recommendedSources && activeWeeklyPlan.recommendedSources.length > 0 ? (
            <div className="space-y-2">
              {activeWeeklyPlan.recommendedSources.map((rec, i) => (
                <div
                  key={i}
                  className="rounded-[12px] p-3 flex items-start gap-2.5"
                  style={{ background: 'var(--fill-2)' }}
                >
                  <Search size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                  <div className="min-w-0">
                    <div className="font-semibold text-[0.875rem]">
                      [{rec.subtes}] {rec.topic}
                    </div>
                    <div className="text-[0.8125rem] mt-0.5" style={{ color: 'var(--label-2)' }}>
                      {rec.searchTip}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[0.8125rem] m-0" style={{ color: 'var(--label-2)' }}>
              Jalankan <strong>Saran AI Minggu Depan</strong> di atas untuk melihat daftar topik &amp; kata kunci pencarian e-book yang paling kamu butuhkan!
            </p>
          )}
        </section>

        <ManualMistakeModal
          open={manualMistakeOpen}
          onClose={() => setManualMistakeOpen(false)}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW B — HARI TRYOUT (AUTO-DETECT)
  // =========================================================================
  if (autoDayType === 'tryout') {
    const todayTo = tryoutDays[logicalToday];
    return (
      <div className="space-y-5">
        <header>
          <p className="text-[0.8125rem] font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--orange-text)' }}>
            🎯 Hari Tryout (Auto-Detect) · {formatIndonesianDate(logicalToday)}
          </p>
          <h1 className="text-[1.75rem] sm:text-[2.125rem] font-bold tracking-tight leading-tight m-0 mt-0.5">
            {todayTo?.label || 'Tryout UTBK-SNBT'}
          </h1>
          <p className="text-[0.875rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
            Fokus simulasi penuh hari ini. Setelah selesai, catat skor &amp; foto semua soal yang bikin mentok!
          </p>
        </header>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const parsed = tryoutScoreInput.trim() ? Number(tryoutScoreInput) : undefined;
            await saveTryoutToday(parsed, tryoutNoteInput);
            setTryoutSaved(true);
            window.setTimeout(() => setTryoutSaved(false), 2500);
          }}
          className="apple-card space-y-3.5"
        >
          <h2 className="text-[1.0625rem] font-bold m-0">Catat Hasil Tryout</h2>
          <div>
            <label htmlFor="to-score" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Skor IRT / Rata-Rata (Opsional)
            </label>
            <input
              id="to-score"
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              placeholder="mis. 645"
              value={tryoutScoreInput}
              onChange={(e) => setTryoutScoreInput(e.target.value)}
              className="apple-field font-semibold"
            />
          </div>
          <div>
            <label htmlFor="to-note" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Catatan Subtes Terlemah / Manajemen Waktu
            </label>
            <textarea
              id="to-note"
              rows={3}
              placeholder="mis. Kehabisan waktu di PM nomor 14-20, lemah di peluang..."
              value={tryoutNoteInput}
              onChange={(e) => setTryoutNoteInput(e.target.value)}
              className="apple-field !py-2.5"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button type="submit" className="apple-btn apple-btn--prominent flex-1">
              {tryoutSaved ? '✓ Skor Tersimpan!' : 'Simpan Hasil Tryout'}
            </button>
            <button
              type="button"
              onClick={() => setManualMistakeOpen(true)}
              className="apple-btn apple-btn--tinted flex-1"
            >
              <Camera size={17} />
              <span>Foto Soal Salah Tryout</span>
            </button>
          </div>
        </form>

        <ManualMistakeModal
          open={manualMistakeOpen}
          onClose={() => setManualMistakeOpen(false)}
          defaultSource="tryout"
          defaultSourceLabel={todayTo?.label || 'Tryout SNBT'}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW C — SENIN-SABTU (DEFAULT AUTO): ARENA DRILL + AI COMMAND BAR
  // =========================================================================
  const selectedResourceObj = resources.find((r) => r.id === pickedResId) ?? resources[0];

  return (
    <div className="space-y-5">
      {/* Compact Cheerful Header (Zero manual Day Mode selector!) */}
      <header className="space-y-2">
        <p className="text-[0.8125rem] font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--accent-text)' }}>
          {getGreetingWib()} · {formatIndonesianDate(logicalToday)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-[1.75rem] sm:text-[2.125rem] font-bold tracking-tight leading-tight m-0">
            Arena Drill UTBK
          </h1>
          <div className="flex flex-wrap items-center gap-1.5 text-[0.75rem] font-semibold">
            <span className="px-2.5 py-1 rounded-full" style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}>
              H-{daysToFeb} Feb
            </span>
            <span className="px-2.5 py-1 rounded-full" style={{ background: '#fff3e2', color: 'var(--orange-text)' }}>
              H-{daysToUtbk} UTBK
            </span>
          </div>
        </div>

        {/* Slim Daily Progress Strip */}
        <div className="apple-card !p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Target size={18} style={{ color: isOverdrive ? 'var(--orange)' : 'var(--accent)' }} className="shrink-0" />
              <span className="font-bold text-[1rem] tabular-nums">
                {todayProgress.completedSoal} / {targetSoal} soal
              </span>
              {isOverdrive ? (
                <span
                  className="text-[0.75rem] font-bold px-2 py-0.5 rounded-full"
                  style={{ background: '#fff3e2', color: 'var(--orange-text)' }}
                >
                  🔥 Overdrive +{todayProgress.overdriveSoal}
                </span>
              ) : null}
            </div>
            <span className="text-[0.8125rem] font-semibold" style={{ color: 'var(--label-2)' }}>
              {pctToday}%
            </span>
          </div>

          <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${pctToday}%`,
                background: isOverdrive
                  ? 'var(--orange)'
                  : todayProgress.completedSoal >= targetSoal
                    ? 'var(--green)'
                    : 'var(--accent)',
              }}
            />
          </div>

          {todayFocusSubtes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
              <span>Fokus Rencana Minggu:</span>
              {todayFocusSubtes.map((code) => (
                <span
                  key={code}
                  className="text-[0.75rem] font-bold px-2 py-0.5 rounded-full"
                  style={{
                    background: SUBTES_MAP[code]?.pastelBg,
                    color: SUBTES_MAP[code]?.textColor,
                  }}
                >
                  {code}
                </span>
              ))}
              {todayFocusNote ? <span className="truncate">— {todayFocusNote}</span> : null}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
              <Heart size={13} style={{ color: 'var(--red)' }} className="shrink-0" />
              <span className="truncate">{profile.parentWhyAnchor.headline}</span>
            </div>
          )}
        </div>
      </header>

      {/* COOLDOWN CARD (AUTOMATICALLY APPEARS AFTER HITTING DAILY TARGET, WITH OVERDRIVE BYPASS!) */}
      {inCooldown ? (
        <section
          className="apple-card space-y-3.5 text-center py-6"
          style={{ background: 'linear-gradient(180deg, #effcf3 0%, #ffffff 100%)', border: '1px solid rgba(40, 205, 65, 0.25)' }}
        >
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: '#e7f9ec', color: 'var(--green-text)' }}
          >
            <Clock size={24} />
          </div>
          <div>
            <div className="text-[0.8125rem] font-bold uppercase tracking-wide" style={{ color: 'var(--green-text)' }}>
              Target {targetSoal} Soal Lunas · Waktu Jeda Istirahat
            </div>
            <div className="text-[2.25rem] font-bold tracking-tight tabular-nums leading-tight mt-1">
              {formatCountdown(cooldownSecondsLeft)}
            </div>
            <p className="text-[0.875rem] m-0 mt-1 max-w-md mx-auto" style={{ color: 'var(--label-2)' }}>
              Notifikasi teguran hari ini otomatis berhenti. Biarkan otak istirahat sebentar biar pola soalnya nempel — atau kalau lagi <em>on fire</em> mau hajar 100 soal:
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={bypassCooldownOverdrive}
              className="apple-btn apple-btn--prominent !px-6"
            >
              <Flame size={18} />
              <span>Lanjut Gas (Mode Overdrive)</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* AI COMMAND BAR (FRONT & CENTER!) */}
      {!inCooldown ? (
        <section className="apple-card space-y-3.5">
          <div className="flex items-center gap-2">
            <div
              className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-fill)', color: '#ffffff' }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-[1.0625rem] font-bold m-0">Perintahkan AI Buat Soal</h2>
              <p className="text-[0.8125rem] m-0" style={{ color: 'var(--label-2)' }}>
                Tulis bebas, minta jumlah HOTS, atau sebut nama e-book &amp; bab dari Bank Soal
              </p>
            </div>
          </div>

          <form onSubmit={handlePromptSubmit} className="space-y-2.5">
            <textarea
              rows={3}
              placeholder={`Contoh:\n• "cari soal latihan PU sebanyak 10 soal dan 5 diantaranya soal HOTS"\n• "lihat e-book ALTO bagian PK 4"\n• "generate ulang nomor 3 dan 7 jadi 3 varian"`}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              disabled={Boolean(loadingMsg)}
              className="apple-field !py-3 text-[0.9375rem]"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={Boolean(loadingMsg) || !promptInput.trim()}
                className="apple-btn apple-btn--prominent flex-1"
              >
                {loadingMsg ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                <span>{loadingMsg ? 'AI Bekerja...' : 'Gas Buat Soal'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(loadingMsg)}
                onClick={() => {
                  if (resources.length === 0) {
                    onNavigate('bank');
                  } else {
                    const first = resources[0];
                    setPickedResId(first.id);
                    setPickedStartPage(first.sections[0]?.startPage ?? 1);
                    setPickedEndPage(first.sections[0]?.endPage ?? Math.min(5, first.pageCount || 5));
                    setPickedLabel(first.sections[0]?.label ?? '');
                    setEbookPickerOpen(true);
                  }
                }}
                className="apple-btn apple-btn--tinted"
              >
                <BookOpen size={17} />
                <span>Dari E-Book</span>
              </button>
            </div>
          </form>

          {/* 1-Tap Quick Action Chips (Anti-Empty Micro-Start & Weakest Subtes) */}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={Boolean(loadingMsg)}
              onClick={() =>
                runFreeQuiz(
                  todayFocusSubtes[0] ?? weeklyStats.weakest,
                  3,
                  0,
                  '⚡ 3 Soal Pemanasan Anti-Kosong',
                  'microstart',
                  'Soal pemanasan cepat 3 menit buat pecah mager'
                )
              }
              className="min-h-[38px] px-3.5 rounded-full border-0 cursor-pointer text-[0.8125rem] font-semibold inline-flex items-center gap-1.5"
              style={{ background: '#fff3e2', color: 'var(--orange-text)' }}
            >
              <Zap size={14} />
              <span>3 Soal Pemanasan (Pecah Mager)</span>
            </button>

            <button
              type="button"
              disabled={Boolean(loadingMsg)}
              onClick={() =>
                runFreeQuiz(
                  weeklyStats.weakest,
                  10,
                  4,
                  `10 soal ${weeklyStats.weakest} (4 HOTS — Subtes Terlemah)`,
                  'free'
                )
              }
              className="min-h-[38px] px-3.5 rounded-full border-0 cursor-pointer text-[0.8125rem] font-semibold inline-flex items-center gap-1.5"
              style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}
            >
              <Target size={14} />
              <span>10 Soal {weeklyStats.weakest} (4 HOTS)</span>
            </button>

            <button
              type="button"
              disabled={Boolean(loadingMsg)}
              onClick={() => setManualMistakeOpen(true)}
              className="min-h-[38px] px-3.5 rounded-full border-0 cursor-pointer text-[0.8125rem] font-semibold inline-flex items-center gap-1.5"
              style={{ background: 'var(--fill-2)', color: 'var(--label)' }}
            >
              <Plus size={14} />
              <span>Catat Soal Salah Luar Web</span>
            </button>
          </div>

          {loadingMsg ? (
            <div
              className="rounded-[12px] p-3 flex items-center gap-2.5 text-[0.875rem] font-medium"
              style={{ background: '#f1f6ff', color: 'var(--accent-text)' }}
            >
              <Loader2 size={17} className="animate-spin shrink-0" />
              <span>{loadingMsg}</span>
            </div>
          ) : null}

          {aiError ? (
            <div
              className="rounded-[12px] p-3 flex items-start gap-2 text-[0.875rem]"
              style={{ background: '#ffeceb', color: 'var(--red-text)' }}
            >
              <AlertCircle size={17} className="shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* RECENT QUIZ SESSIONS (RESUME OR REOPEN FOR PHASE 2 3-LEVEL ESCALATION!) */}
      {quizSessions.length > 0 ? (
        <section>
          <div className="apple-section-label">Sesi Latihan Terakhir</div>
          <div className="apple-list">
            {quizSessions.slice(0, 6).map((s) => {
              const ansCount = Object.keys(s.answers).length;
              const rightCount = Object.values(s.answers).filter((a) => a.isCorrect).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveSession(s)}
                  className="apple-list-row cursor-pointer"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-semibold text-[0.9375rem] truncate">{s.prompt}</div>
                    <div className="text-[0.8125rem] mt-0.5" style={{ color: 'var(--label-2)' }}>
                      {formatShortDate(s.logicalDate)} · {ansCount}/{s.questions.length} dijawab · {rightCount} benar
                    </div>
                  </div>
                  <span
                    className="text-[0.8125rem] font-semibold px-2.5 py-1 rounded-full shrink-0"
                    style={{
                      background: s.completed ? '#e7f9ec' : '#e8f2ff',
                      color: s.completed ? 'var(--green-text)' : 'var(--accent-text)',
                    }}
                  >
                    {s.completed ? 'Ringkasan / Eskalasi' : 'Lanjutkan'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* E-BOOK SECTION / PAGE RANGE PICKER SHEET */}
      <AppleSheet
        open={ebookPickerOpen}
        onClose={() => setEbookPickerOpen(false)}
        title="Pilih E-Book & Halaman Bab"
        subtitle="AI hanya mengambil halaman yang kamu pilih (maks 5 hal/sesi) lalu buat Fase 1 Varian 1"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedResourceObj) return;
            setEbookPickerOpen(false);
            await runEbookPhase1(
              selectedResourceObj,
              pickedStartPage,
              pickedEndPage,
              pickedLabel || `Hal ${pickedStartPage}-${pickedEndPage}`,
              pickedCount
            );
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="pk-res" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              E-Book / Foto dari Bank Soal
            </label>
            <select
              id="pk-res"
              value={selectedResourceObj?.id || ''}
              onChange={(e) => {
                const next = resources.find((r) => r.id === e.target.value);
                setPickedResId(e.target.value);
                if (next?.sections[0]) {
                  setPickedStartPage(next.sections[0].startPage);
                  setPickedEndPage(next.sections[0].endPage);
                  setPickedLabel(next.sections[0].label);
                } else {
                  setPickedStartPage(1);
                  setPickedEndPage(Math.min(5, next?.pageCount || 5));
                  setPickedLabel('');
                }
              }}
              className="apple-field"
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  [{r.subtes === 'ALL' ? '7 Subtes' : r.subtes}] {r.title}
                </option>
              ))}
            </select>
          </div>

          {selectedResourceObj && selectedResourceObj.sections.length > 0 ? (
            <div>
              <div className="text-[0.8125rem] font-medium mb-1.5" style={{ color: 'var(--label-2)' }}>
                Pilih Bab Terindeks:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedResourceObj.sections.map((sec) => {
                  const active = pickedLabel === sec.label;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setPickedStartPage(sec.startPage);
                        setPickedEndPage(sec.endPage);
                        setPickedLabel(sec.label);
                      }}
                      className="min-h-[34px] px-3 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer"
                      style={{
                        background: active ? 'var(--accent-fill)' : 'var(--fill-2)',
                        color: active ? '#ffffff' : 'var(--label)',
                      }}
                    >
                      {sec.label} (hal {sec.startPage}–{sec.endPage})
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {selectedResourceObj?.type !== 'image' ? (
            <div className="grid grid-cols-3 gap-2.5">
              <div className="min-w-0">
                <label htmlFor="pk-s" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Dari Hal
                </label>
                <input
                  id="pk-s"
                  type="number"
                  min={1}
                  max={selectedResourceObj?.pageCount || 2000}
                  value={pickedStartPage}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 1);
                    setPickedStartPage(v);
                    if (pickedEndPage < v) setPickedEndPage(v);
                  }}
                  className="apple-field text-center font-semibold"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="pk-e" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Sampai Hal
                </label>
                <input
                  id="pk-e"
                  type="number"
                  min={pickedStartPage}
                  max={selectedResourceObj?.pageCount || 2000}
                  value={pickedEndPage}
                  onChange={(e) => setPickedEndPage(Math.max(pickedStartPage, Number(e.target.value) || pickedStartPage))}
                  className="apple-field text-center font-semibold"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="pk-c" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Maks Soal
                </label>
                <input
                  id="pk-c"
                  type="number"
                  min={1}
                  max={10}
                  value={pickedCount}
                  onChange={(e) => setPickedCount(Math.max(1, Math.min(10, Number(e.target.value) || 10)))}
                  className="apple-field text-center font-semibold"
                />
              </div>
            </div>
          ) : null}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setEbookPickerOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
              Mulai Fase 1 (Varian 1)
            </button>
          </div>
        </form>
      </AppleSheet>

      <ManualMistakeModal
        open={manualMistakeOpen}
        onClose={() => setManualMistakeOpen(false)}
      />
    </div>
  );
};
