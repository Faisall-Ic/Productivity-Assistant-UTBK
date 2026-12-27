import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST, SUBTES_MAP } from '../data/syllabusSeed';
import { compressQuestionImage } from '../lib/imageUtils';
import {
  callAiApi,
  type AnalyzeLadderResponse,
  type FollowUpResponse,
  type NextQuestionResponse,
} from '../lib/aiClient';
import type { LadderAttempt, MasteryLadder, SubtesCode } from '../types/models';
import { MathText } from '../components/MathText';
import { QuickDrillSheet } from '../components/QuickDrillSheet';
import { formatShortDate } from '../lib/logicalDate';

type DrillTab = 'ladder' | 'log' | 'mistakes';

export const DrillView: React.FC = () => {
  const {
    drillSessions,
    masteryLadders,
    getIdToken,
    saveMasteryLadder,
    toggleLadderSundayReview,
    deleteMasteryLadder,
    logDrillSession,
  } = useApp();

  const [subTab, setSubTab] = useState<DrillTab>('ladder');
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);

  // --- AI Mastery Ladder Input State ---
  const [activeLadderId, setActiveLadderId] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageKb, setImageKb] = useState<number>(0);
  const [questionText, setQuestionText] = useState('');
  const [userNote, setUserNote] = useState('');
  const [hintSubtes, setHintSubtes] = useState<SubtesCode | ''>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // --- Interactive Question State ---
  const [selectedOpt, setSelectedOpt] = useState<'A' | 'B' | 'C' | 'D' | 'E' | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpAnswer, setFollowUpAnswer] = useState<string | null>(null);
  const [followUpLoading, setFollowUpLoading] = useState(false);

  // --- Mistake Bank Filter ---
  const [mistakeFilter, setMistakeFilter] = useState<SubtesCode | 'ALL'>('ALL');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const activeLadder = useMemo(
    () => masteryLadders.find((l) => l.id === activeLadderId) ?? null,
    [masteryLadders, activeLadderId]
  );

  // Global Ctrl+V screenshot paste support when on the AI Ladder input screen
  useEffect(() => {
    if (subTab !== 'ladder' || activeLadder) return;
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            try {
              const comp = await compressQuestionImage(blob);
              setImagePreview(comp.previewUrl);
              setImageBase64(comp.base64);
              setImageMime(comp.mimeType);
              setImageKb(comp.kb);
              setAiError(null);
            } catch (err) {
              setAiError(err instanceof Error ? err.message : 'Gagal memproses screenshot.');
            }
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [subTab, activeLadder]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const comp = await compressQuestionImage(file);
      setImagePreview(comp.previewUrl);
      setImageBase64(comp.base64);
      setImageMime(comp.mimeType);
      setImageKb(comp.kb);
      setAiError(null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal membaca gambar.');
    }
    e.target.value = '';
  };

  const resetInteractiveState = () => {
    setSelectedOpt(null);
    setShowHint(false);
    setFollowUpInput('');
    setFollowUpAnswer(null);
    setAiError(null);
  };

  const handleStartLadder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageBase64 && !questionText.trim()) {
      setAiError('Upload/paste foto soal atau ketik teks soalnya dulu ya.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const token = await getIdToken();
      const res = await callAiApi<AnalyzeLadderResponse>(
        {
          action: 'analyze_and_start',
          imageBase64: imageBase64 || undefined,
          imageMimeType: imageBase64 ? imageMime : undefined,
          questionText: questionText.trim() || undefined,
          userNote: userNote.trim() || undefined,
          hintSubtes: hintSubtes || undefined,
        },
        token
      );

      const now = new Date().toISOString();
      const newLadder: MasteryLadder = {
        id: `ladder_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subtes: res.subtes,
        topicName: res.topicName,
        sourceSummary: res.sourceSummary,
        originalQuestionMd: res.originalQuestionMd,
        coreConceptMd: res.coreConceptMd,
        currentLevel: 1,
        status: 'active',
        currentQuestion: res.question,
        attempts: [],
        needsSundayReview: true,
        createdAt: now,
        updatedAt: now,
      };
      await saveMasteryLadder(newLadder);
      setActiveLadderId(newLadder.id);
      setImagePreview(null);
      setImageBase64(null);
      setQuestionText('');
      setUserNote('');
      resetInteractiveState();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menghubungi AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAdvanceOrRemedial = async (markedUnsure: boolean) => {
    if (!activeLadder || !activeLadder.currentQuestion || !selectedOpt) return;

    const q = activeLadder.currentQuestion;
    const isCorrect = selectedOpt === q.correctOption;
    const passed = isCorrect && !markedUnsure;

    const attempt: LadderAttempt = {
      level: q.level,
      isRemedial: q.isRemedial,
      questionMarkdown: q.questionMarkdown,
      selectedOption: selectedOpt,
      correctOption: q.correctOption,
      isCorrect,
      markedUnsure,
      passed,
      explanationMarkdown: q.explanationMarkdown,
      answeredAt: new Date().toISOString(),
    };

    const nextAttempts = [...activeLadder.attempts, attempt];

    // If passed Level 4 cleanly -> MASTERED! Auto-log ALL completed questions to Today's Drill + Reward Wallet!
    if (passed && activeLadder.currentLevel === 4) {
      const mastered: MasteryLadder = {
        ...activeLadder,
        status: 'mastered',
        currentQuestion: null,
        attempts: nextAttempts,
        masteredAt: new Date().toISOString(),
      };
      await saveMasteryLadder(mastered);

      const totalCompleted = nextAttempts.length;
      const totalRight = nextAttempts.filter((a) => a.isCorrect).length;
      await logDrillSession({
        subtes: activeLadder.subtes,
        topicName: `AI Ladder: ${activeLadder.topicName}`,
        source: 'AI 4-Level Mastery Ladder',
        totalSoal: totalCompleted,
        correctSoal: totalRight,
        durationMinutes: Math.max(8, totalCompleted * 3),
        fromAiLadder: true,
        notes: `Hatam 4 Level (${totalRight}/${totalCompleted} benar)`,
      });
      resetInteractiveState();
      return;
    }

    // Otherwise generate either Remedial at SAME level OR Next Level (k + 1)
    const nextLevel = (passed ? Math.min(4, activeLadder.currentLevel + 1) : activeLadder.currentLevel) as
      | 1
      | 2
      | 3
      | 4;
    const isRemedial = !passed;

    setAiLoading(true);
    setAiError(null);
    try {
      const token = await getIdToken();
      const res = await callAiApi<NextQuestionResponse>(
        {
          action: 'next_question',
          subtes: activeLadder.subtes,
          topicName: activeLadder.topicName,
          originalQuestionMd: activeLadder.originalQuestionMd,
          coreConceptMd: activeLadder.coreConceptMd,
          targetLevel: nextLevel,
          isRemedial,
          previousQuestionMd: q.questionMarkdown,
          previousMistakeReason: markedUnsure
            ? 'Siswa menjawab benar tetapi menandai masih ragu / hoki.'
            : `Siswa memilih opsi ${selectedOpt}, padahal kunci benar adalah ${q.correctOption}.`,
        },
        token
      );

      await saveMasteryLadder({
        ...activeLadder,
        currentLevel: nextLevel,
        currentQuestion: res.question,
        attempts: nextAttempts,
      });
      resetInteractiveState();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal generate soal berikutnya.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLadder?.currentQuestion || !followUpInput.trim()) return;
    setFollowUpLoading(true);
    try {
      const token = await getIdToken();
      const res = await callAiApi<FollowUpResponse>(
        {
          action: 'follow_up',
          questionMarkdown: activeLadder.currentQuestion.questionMarkdown,
          explanationMarkdown: activeLadder.currentQuestion.explanationMarkdown,
          userQuestion: followUpInput.trim(),
        },
        token
      );
      setFollowUpAnswer(res.answerMarkdown);
      setFollowUpInput('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal meminta penjelasan lanjutan.');
    } finally {
      setFollowUpLoading(false);
    }
  };

  // Subtes Accuracy Aggregation
  const subtesStats = useMemo(() => {
    return SUBTES_LIST.map((meta) => {
      const list = drillSessions.filter((s) => s.subtes === meta.code);
      const total = list.reduce((sum, s) => sum + s.totalSoal, 0);
      const correct = list.reduce((sum, s) => sum + s.correctSoal, 0);
      const acc = total > 0 ? Math.round((correct / total) * 100) : null;
      return { meta, total, correct, acc };
    });
  }, [drillSessions]);

  const activeInProgressLadders = useMemo(
    () => masteryLadders.filter((l) => l.status === 'active'),
    [masteryLadders]
  );

  const filteredMistakes = useMemo(
    () =>
      masteryLadders.filter((l) => mistakeFilter === 'ALL' || l.subtes === mistakeFilter),
    [masteryLadders, mistakeFilter]
  );

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Drill &amp; AI Mastery</h1>
          <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
            Hajar soal susah sampai hatam 4 level + catat progres drill
          </p>
        </div>
        <button
          type="button"
          onClick={() => setQuickSheetOpen(true)}
          className="apple-btn apple-btn--tinted !px-3.5"
        >
          <Plus size={18} />
          <span className="hidden sm:inline">Catat Drill</span>
        </button>
      </header>

      {/* Apple Segmented Control */}
      <div className="apple-segmented" role="tablist" aria-label="Mode Drill">
        {[
          { id: 'ladder' as const, label: 'AI Mastery Ladder' },
          { id: 'log' as const, label: 'Riwayat & Akurasi' },
          { id: 'mistakes' as const, label: `Mistake Bank (${masteryLadders.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            aria-pressed={subTab === t.id}
            onClick={() => setSubTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* SUBTAB 1: AI 4-LEVEL ADAPTIVE MASTERY LADDER                      */}
      {/* ================================================================= */}
      {subTab === 'ladder' ? (
        activeLadder ? (
          /* ACTIVE LADDER INTERACTIVE SCREEN */
          <div className="space-y-4">
            {/* Ladder Top Bar */}
            <div className="apple-card space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[0.75rem] font-bold px-2 py-0.5 rounded-md"
                      style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
                    >
                      {activeLadder.subtes}
                    </span>
                    <span className="text-[0.875rem] font-semibold">{activeLadder.topicName}</span>
                  </div>
                  <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                    {activeLadder.sourceSummary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveLadderId(null);
                    resetInteractiveState();
                  }}
                  className="apple-btn apple-btn--plain text-[0.875rem] shrink-0"
                >
                  Kembali
                </button>
              </div>

              {/* 4-Step Level Progress Bar */}
              <div className="grid grid-cols-4 gap-2 pt-1">
                {[
                  { lv: 1, name: 'L1 Clone A' },
                  { lv: 2, name: 'L2 Clone B' },
                  { lv: 3, name: 'L3 Twist' },
                  { lv: 4, name: 'L4 HOTS' },
                ].map((step) => {
                  const done =
                    activeLadder.status === 'mastered' || activeLadder.currentLevel > step.lv;
                  const current =
                    activeLadder.status === 'active' && activeLadder.currentLevel === step.lv;
                  return (
                    <div key={step.lv} className="space-y-1">
                      <div
                        className="h-1.5 rounded-full"
                        style={{
                          background: done
                            ? 'var(--green)'
                            : current
                              ? 'var(--accent)'
                              : 'var(--fill-2)',
                        }}
                      />
                      <div
                        className="text-[0.7rem] font-semibold text-center"
                        style={{
                          color: done
                            ? 'var(--green-text)'
                            : current
                              ? 'var(--accent-text)'
                              : 'var(--label-2)',
                        }}
                      >
                        {step.name}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Core Concept Pill */}
              <details className="rounded-[12px] px-3 py-2" style={{ background: 'var(--fill-2)' }}>
                <summary className="text-[0.8125rem] font-semibold cursor-pointer select-none">
                  Lihat Konsep Inti &amp; Soal Asli
                </summary>
                <div className="mt-2 space-y-2 text-[0.875rem]">
                  <MathText text={activeLadder.coreConceptMd} />
                  <div className="pt-2" style={{ borderTop: '0.5px solid var(--separator)' }}>
                    <div className="text-[0.75rem] font-semibold mb-1" style={{ color: 'var(--label-2)' }}>
                      SOAL ASLI:
                    </div>
                    <MathText text={activeLadder.originalQuestionMd} />
                  </div>
                </div>
              </details>
            </div>

            {aiError ? (
              <div
                className="apple-card flex items-start gap-2.5 text-[0.875rem]"
                style={{ background: 'rgba(255,59,48,0.12)', color: 'var(--red-text)' }}
              >
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            ) : null}

            {/* MASTERED CELEBRATION STATE */}
            {activeLadder.status === 'mastered' ? (
              <div className="apple-card text-center py-7 space-y-3">
                <div
                  className="w-14 h-14 rounded-full mx-auto flex items-center justify-center"
                  style={{ background: 'rgba(52,199,89,0.16)', color: 'var(--green-text)' }}
                >
                  <Trophy size={28} />
                </div>
                <h2 className="text-[1.375rem] font-bold m-0">Topik Ini Resmi Hatam!</h2>
                <p className="text-[0.9375rem] m-0 max-w-md mx-auto" style={{ color: 'var(--label-2)' }}>
                  Kamu menuntaskan 4 level (Clone 1 → Clone 2 → Twist → HOTS) dalam {activeLadder.attempts.length} soal. Progres drill harian dan bonus Reward Wallet sudah ditambahkan otomatis!
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={async () => {
                      setAiLoading(true);
                      setAiError(null);
                      try {
                        const token = await getIdToken();
                        const res = await callAiApi<NextQuestionResponse>(
                          {
                            action: 'next_question',
                            subtes: activeLadder.subtes,
                            topicName: activeLadder.topicName,
                            originalQuestionMd: activeLadder.originalQuestionMd,
                            coreConceptMd: activeLadder.coreConceptMd,
                            targetLevel: 4,
                            isRemedial: true,
                            previousMistakeReason: 'Review ulang / latihan pemantapan di hari Minggu.',
                          },
                          token
                        );
                        await saveMasteryLadder({
                          ...activeLadder,
                          status: 'active',
                          currentLevel: 4,
                          currentQuestion: res.question,
                        });
                        resetInteractiveState();
                      } catch (err) {
                        setAiError(err instanceof Error ? err.message : 'Gagal membuat soal latihan ulang.');
                      } finally {
                        setAiLoading(false);
                      }
                    }}
                    className="apple-btn apple-btn--tinted"
                  >
                    {aiLoading ? <Loader2 size={17} className="animate-spin" /> : <RefreshCw size={17} />}
                    <span>Latih Ulang Level 4 (HOTS)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLadderId(null);
                      resetInteractiveState();
                    }}
                    className="apple-btn apple-btn--prominent"
                  >
                    Bedah Soal Sulit Berikutnya
                  </button>
                </div>
              </div>
            ) : activeLadder.currentQuestion ? (
              /* INTERACTIVE 1-PER-1 QUESTION CARD */
              <div className="apple-card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="text-[0.75rem] font-semibold px-2.5 py-1 rounded-full"
                    style={{
                      background: activeLadder.currentQuestion.isRemedial
                        ? 'rgba(255,149,0,0.16)'
                        : 'var(--fill-2)',
                      color: activeLadder.currentQuestion.isRemedial
                        ? 'var(--orange-text)'
                        : 'var(--accent-text)',
                    }}
                  >
                    {activeLadder.currentQuestion.levelLabel}
                  </span>

                  <button
                    type="button"
                    onClick={() => setShowHint((h) => !h)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full border-0 cursor-pointer text-[0.8125rem] font-medium"
                    style={{ background: 'var(--fill-2)', color: 'var(--label)' }}
                  >
                    <Lightbulb size={14} style={{ color: 'var(--orange)' }} />
                    <span>{showHint ? 'Sembunyikan Hint' : 'Butuh Hint?'}</span>
                  </button>
                </div>

                {/* Question Markdown + KaTeX */}
                <MathText
                  text={activeLadder.currentQuestion.questionMarkdown}
                  className="text-[1.0625rem]"
                />

                {showHint ? (
                  <div
                    className="rounded-[14px] p-3 text-[0.875rem]"
                    style={{ background: 'rgba(255,149,0,0.12)', color: 'var(--orange-text)' }}
                  >
                    <strong>Petunjuk Langkah 1:</strong>{' '}
                    <MathText text={activeLadder.currentQuestion.hint} className="mt-1" />
                  </div>
                ) : null}

                {/* Options A - E */}
                <div className="space-y-2">
                  {activeLadder.currentQuestion.options.map((opt) => {
                    const isPicked = selectedOpt === opt.label;
                    const isRight = opt.label === activeLadder.currentQuestion!.correctOption;
                    const answered = selectedOpt !== null;

                    let bg = 'var(--fill-2)';
                    let border = '1px solid transparent';
                    if (answered && isRight) {
                      bg = 'rgba(52,199,89,0.16)';
                      border = '1px solid var(--green)';
                    } else if (answered && isPicked && !isRight) {
                      bg = 'rgba(255,59,48,0.14)';
                      border = '1px solid var(--red)';
                    }

                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={answered || aiLoading}
                        onClick={() => setSelectedOpt(opt.label)}
                        className="w-full min-h-[48px] px-3.5 py-2.5 rounded-[14px] text-left flex items-start gap-3 cursor-pointer transition-all"
                        style={{ background: bg, border, color: 'var(--label)' }}
                      >
                        <span
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[0.875rem] font-bold shrink-0 mt-0.5"
                          style={{
                            background: answered && isRight
                              ? 'var(--green)'
                              : answered && isPicked
                                ? 'var(--red)'
                                : 'var(--bg-cell)',
                            color: answered && (isRight || isPicked) ? '#ffffff' : 'var(--label)',
                          }}
                        >
                          {opt.label}
                        </span>
                        <MathText text={opt.text} className="text-[0.9375rem] flex-1" />
                      </button>
                    );
                  })}
                </div>

                {/* Instant Explanation + Honest Self-Check + Follow-Up AI */}
                {selectedOpt !== null ? (
                  <div className="space-y-4 pt-3" style={{ borderTop: '0.5px solid var(--separator)' }}>
                    <div className="flex items-center gap-2 font-semibold text-[1rem]">
                      {selectedOpt === activeLadder.currentQuestion.correctOption ? (
                        <>
                          <CheckCircle2 size={20} style={{ color: 'var(--green)' }} />
                          <span style={{ color: 'var(--green-text)' }}>
                            Benar! Kunci: {activeLadder.currentQuestion.correctOption}
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle size={20} style={{ color: 'var(--red)' }} />
                          <span style={{ color: 'var(--red-text)' }}>
                            Belum tepat — Kunci: {activeLadder.currentQuestion.correctOption}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="rounded-[14px] p-3.5 text-[0.9375rem]" style={{ background: 'var(--fill-2)' }}>
                      <div className="text-[0.75rem] font-semibold uppercase tracking-wide mb-1.5" style={{ color: 'var(--label-2)' }}>
                        Pembahasan Step-by-Step
                      </div>
                      <MathText text={activeLadder.currentQuestion.explanationMarkdown} />
                    </div>

                    {/* Follow-up Question to AI */}
                    <form onSubmit={handleAskFollowUp} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Masih bingung langkah keberapa? Tanya AI di sini..."
                        value={followUpInput}
                        onChange={(e) => setFollowUpInput(e.target.value)}
                        className="apple-field text-[0.875rem]"
                      />
                      <button
                        type="submit"
                        disabled={followUpLoading || !followUpInput.trim()}
                        aria-label="Kirim pertanyaan lanjutan ke AI"
                        className="apple-btn apple-btn--tinted !px-3.5 shrink-0"
                      >
                        {followUpLoading ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
                      </button>
                    </form>

                    {followUpAnswer ? (
                      <div
                        className="rounded-[14px] p-3.5 text-[0.9rem]"
                        style={{ background: 'var(--fill-2)', border: '1px solid var(--accent)' }}
                      >
                        <div className="flex items-center gap-1.5 text-[0.75rem] font-semibold mb-1.5" style={{ color: 'var(--accent-text)' }}>
                          <MessageCircle size={13} />
                          <span>Penjelasan Tambahan AI</span>
                        </div>
                        <MathText text={followUpAnswer} />
                      </div>
                    ) : null}

                    {/* Progression Buttons */}
                    {selectedOpt === activeLadder.currentQuestion.correctOption ? (
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() => handleAdvanceOrRemedial(false)}
                          className="apple-btn apple-btn--prominent flex-1"
                        >
                          {aiLoading ? (
                            <Loader2 size={18} className="animate-spin" />
                          ) : (
                            <ArrowRight size={18} />
                          )}
                          <span>
                            {aiLoading
                              ? 'AI Membuat Soal...'
                              : activeLadder.currentLevel === 4
                                ? 'Tamatkan & Klaim Mastered!'
                                : `Lanjut Level ${activeLadder.currentLevel + 1}`}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() => handleAdvanceOrRemedial(true)}
                          className="apple-btn apple-btn--tinted"
                        >
                          <HelpCircle size={17} />
                          <span>Benar tapi Ragu (Ulangi)</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleAdvanceOrRemedial(false)}
                        className="apple-btn apple-btn--prominent w-full"
                      >
                        {aiLoading ? (
                          <Loader2 size={18} className="animate-spin" />
                        ) : (
                          <RefreshCw size={17} />
                        )}
                        <span>
                          {aiLoading
                            ? 'AI Menyiapkan Soal Penguatan...'
                            : `Buat Soal Penguatan Remedial (Level ${activeLadder.currentLevel})`}
                        </span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          /* NEW LADDER INPUT SCREEN + RESUME ACTIVE LADDERS */
          <div className="space-y-4">
            {activeInProgressLadders.length > 0 ? (
              <section>
                <div className="apple-section-label">Lanjutkan Ladder yang Sedang Berjalan</div>
                <div className="apple-list">
                  {activeInProgressLadders.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      className="apple-list-row cursor-pointer"
                      onClick={() => {
                        setActiveLadderId(l.id);
                        resetInteractiveState();
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[0.75rem] font-bold px-2 py-0.5 rounded"
                            style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
                          >
                            {l.subtes}
                          </span>
                          <span className="font-semibold text-[0.9375rem] truncate">{l.topicName}</span>
                        </div>
                        <div className="text-[0.8125rem] mt-0.5" style={{ color: 'var(--label-2)' }}>
                          Sedang di Level {l.currentLevel}/4 · {l.attempts.length} percobaan
                        </div>
                      </div>
                      <span className="text-[0.875rem] font-semibold shrink-0" style={{ color: 'var(--accent-text)' }}>
                        Lanjut
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <form onSubmit={handleStartLadder} className="apple-card space-y-4">
              <div className="flex items-start gap-3">
                <div
                  className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0"
                  style={{ background: 'var(--accent-fill)', color: '#ffffff' }}
                >
                  <Sparkles size={22} />
                </div>
                <div>
                  <h2 className="text-[1.125rem] font-semibold m-0">
                    Mulai AI 4-Level Mastery Ladder
                  </h2>
                  <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
                    Foto soal dari buku/ALTO atau tekan <strong>Ctrl+V</strong> screenshot e-modul. AI akan melatihmu bertahap: Clone 1 → Clone 2 → Twist → HOTS!
                  </p>
                </div>
              </div>

              {/* Camera / Upload / Paste Drop Area */}
              <div
                className="rounded-[16px] p-4 text-center space-y-3"
                style={{ background: 'var(--fill-2)', border: '1px dashed var(--separator)' }}
              >
                {imagePreview ? (
                  <div className="space-y-2">
                    <img
                      src={imagePreview}
                      alt="Pratinjau foto soal UTBK"
                      className="max-h-56 mx-auto rounded-[12px] object-contain"
                    />
                    <div className="flex items-center justify-center gap-3 text-[0.8125rem]">
                      <span style={{ color: 'var(--green-text)' }}>
                        Gambar siap ({imageKb} KB terkompresi)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setImagePreview(null);
                          setImageBase64(null);
                        }}
                        className="border-0 bg-transparent cursor-pointer font-semibold"
                        style={{ color: 'var(--red-text)' }}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="apple-btn apple-btn--tinted"
                      >
                        <Camera size={18} />
                        <span>Foto Kamera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="apple-btn apple-btn--tinted"
                      >
                        <Upload size={18} />
                        <span>Pilih Gambar</span>
                      </button>
                    </div>
                    <p className="text-[0.8125rem] m-0 flex items-center justify-center gap-1.5" style={{ color: 'var(--label-2)' }}>
                      <ClipboardPaste size={14} />
                      <span>Atau langsung tekan Ctrl+V / Cmd+V screenshot di laptop</span>
                    </p>
                  </>
                )}

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleImageSelect}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  className="hidden"
                />
              </div>

              <div>
                <label htmlFor="ai-qtext" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Teks Soal (Opsional jika sudah upload foto)
                </label>
                <textarea
                  id="ai-qtext"
                  rows={3}
                  placeholder="Paste teks soal UTBK di sini (mis. Dari 8 siswa akan dipilih pengurus kelas...)"
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  className="apple-field !py-2.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ai-note" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                    Bagian yang Bikin Bingung (Opsional)
                  </label>
                  <input
                    id="ai-note"
                    type="text"
                    placeholder="mis. bingung bedain permutasi vs kombinasi"
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    className="apple-field"
                  />
                </div>
                <div>
                  <label htmlFor="ai-subtes" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                    Subtes (Auto-Detect jika kosong)
                  </label>
                  <select
                    id="ai-subtes"
                    value={hintSubtes}
                    onChange={(e) => setHintSubtes(e.target.value as SubtesCode | '')}
                    className="apple-field"
                  >
                    <option value="">Deteksi otomatis oleh AI</option>
                    {SUBTES_LIST.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {aiError ? (
                <div
                  className="rounded-[14px] p-3 text-[0.875rem] flex items-start gap-2"
                  style={{ background: 'rgba(255,59,48,0.12)', color: 'var(--red-text)' }}
                >
                  <AlertCircle size={18} className="shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={aiLoading}
                className="apple-btn apple-btn--prominent w-full"
              >
                {aiLoading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                <span>{aiLoading ? 'AI Sedang Menganalisis & Membuat Level 1...' : 'Analisis Soal & Mulai Level 1'}</span>
              </button>
            </form>
          </div>
        )
      ) : null}

      {/* ================================================================= */}
      {/* SUBTAB 2: RIWAYAT DRILL & ANALITIK 7 SUBTES                       */}
      {/* ================================================================= */}
      {subTab === 'log' ? (
        <div className="space-y-5">
          <section className="apple-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[1.0625rem] font-semibold m-0">Akurasi 7 Subtes UTBK</h2>
              <button
                type="button"
                onClick={() => setQuickSheetOpen(true)}
                className="apple-btn apple-btn--plain text-[0.875rem] !min-h-[34px]"
              >
                + Catat Sesi
              </button>
            </div>
            <div className="space-y-2.5">
              {subtesStats.map(({ meta, total, acc }) => (
                <div key={meta.code} className="space-y-1">
                  <div className="flex items-center justify-between text-[0.875rem]">
                    <span className="font-semibold">
                      {meta.code}{' '}
                      <span className="font-normal" style={{ color: 'var(--label-2)' }}>
                        · {meta.shortName}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">
                      {total > 0 ? `${total} soal · ${acc}%` : 'Belum drill'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${acc ?? 0}%`,
                        background:
                          acc === null
                            ? 'transparent'
                            : acc >= 75
                              ? 'var(--green)'
                              : acc >= 55
                                ? 'var(--orange)'
                                : 'var(--red)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="apple-section-label">Riwayat Sesi Drill ({drillSessions.length})</div>
            {drillSessions.length === 0 ? (
              <div className="apple-card text-center py-8 space-y-2">
                <p className="text-[0.9375rem] font-medium m-0">Belum ada sesi drill tercatat</p>
                <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
                  Klik &quot;Catat Drill&quot; atau tamatkan 1 AI Mastery Ladder untuk mulai melacak akurasimu.
                </p>
              </div>
            ) : (
              <div className="apple-list">
                {drillSessions.slice(0, 30).map((s) => {
                  const pct = Math.round((s.correctSoal / s.totalSoal) * 100);
                  return (
                    <div key={s.id} className="apple-list-row">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[0.75rem] font-bold px-2 py-0.5 rounded"
                            style={{ background: 'var(--fill-2)', color: SUBTES_MAP[s.subtes].colorVar }}
                          >
                            {s.subtes}
                          </span>
                          <span className="font-semibold text-[0.9375rem] truncate">{s.topicName}</span>
                        </div>
                        <div className="text-[0.8125rem] mt-0.5" style={{ color: 'var(--label-2)' }}>
                          {formatShortDate(s.logicalDate)} · {s.source} · {s.durationMinutes} mnt
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-[0.9375rem] tabular-nums">
                          {s.correctSoal}/{s.totalSoal}
                        </div>
                        <div
                          className="text-[0.75rem] font-semibold"
                          style={{
                            color: pct >= 75 ? 'var(--green-text)' : pct >= 55 ? 'var(--orange-text)' : 'var(--red-text)',
                          }}
                        >
                          {pct}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* SUBTAB 3: MISTAKE BANK (UNTUK EVALUASI MINGGU!)                   */}
      {/* ================================================================= */}
      {subTab === 'mistakes' ? (
        <div className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(['ALL', ...SUBTES_LIST.map((s) => s.code)] as Array<SubtesCode | 'ALL'>).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setMistakeFilter(code)}
                className="min-h-[36px] px-3.5 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer shrink-0"
                style={{
                  background: mistakeFilter === code ? 'var(--accent-fill)' : 'var(--bg-cell)',
                  color: mistakeFilter === code ? '#ffffff' : 'var(--label)',
                }}
              >
                {code === 'ALL' ? 'Semua' : code}
              </button>
            ))}
          </div>

          {filteredMistakes.length === 0 ? (
            <div className="apple-card text-center py-8 space-y-2">
              <p className="text-[0.9375rem] font-medium m-0">Mistake Bank masih bersih</p>
              <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
                Setiap soal sulit yang kamu masukkan ke AI Mastery Ladder otomatis tersimpan di sini untuk dievaluasi di hari Minggu.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMistakes.map((l) => (
                <div key={l.id} className="apple-card space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="text-[0.75rem] font-bold px-2 py-0.5 rounded"
                          style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
                        >
                          {l.subtes}
                        </span>
                        <span className="font-semibold text-[0.9375rem]">{l.topicName}</span>
                        <span
                          className="text-[0.7rem] font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            background: l.status === 'mastered' ? 'rgba(52,199,89,0.16)' : 'rgba(255,149,0,0.16)',
                            color: l.status === 'mastered' ? 'var(--green-text)' : 'var(--orange-text)',
                          }}
                        >
                          {l.status === 'mastered' ? 'Mastered 4/4' : `Aktif L${l.currentLevel}`}
                        </span>
                      </div>
                      <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                        {l.sourceSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteMasteryLadder(l.id)}
                      aria-label={`Hapus ${l.topicName}`}
                      className="border-0 bg-transparent p-2 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <div className="rounded-[12px] p-3 text-[0.875rem]" style={{ background: 'var(--fill-2)' }}>
                    <MathText text={l.coreConceptMd} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => toggleLadderSundayReview(l.id)}
                      className="apple-btn apple-btn--tinted !min-h-[36px] !px-3 !text-[0.8125rem]"
                    >
                      {l.needsSundayReview ? 'Tandai Selesai Review Minggu' : 'Masukkan ke Review Minggu'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (l.status === 'mastered') {
                          // Allow Sunday re-drill / replay of a mastered topic starting cleanly at Level 1 or viewing details
                          setActiveLadderId(l.id);
                          setSubTab('ladder');
                          resetInteractiveState();
                        } else {
                          setActiveLadderId(l.id);
                          setSubTab('ladder');
                          resetInteractiveState();
                        }
                      }}
                      className="apple-btn apple-btn--prominent !min-h-[36px] !px-3.5 !text-[0.8125rem]"
                    >
                      {l.status === 'active' ? 'Lanjutkan Ladder' : 'Lihat Detail / Latih Ulang'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <QuickDrillSheet open={quickSheetOpen} onClose={() => setQuickSheetOpen(false)} />
    </div>
  );
};
