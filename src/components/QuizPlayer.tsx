import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_MAP } from '../data/subtes';
import {
  callAiV2,
  type FollowUpResponse,
  type VerifyKeyResponse,
} from '../lib/aiClient';
import type { QuizQuestion, QuizSession } from '../types/models';
import { MathText } from './MathText';

interface QuizPlayerProps {
  session: QuizSession;
  onUpdateSession: (next: QuizSession) => void;
  onExit: () => void;
  onEscalateQuestions: (questions: QuizQuestion[]) => Promise<void>;
  escalating?: boolean;
}

export const QuizPlayer: React.FC<QuizPlayerProps> = ({
  session,
  onUpdateSession,
  onExit,
  onEscalateQuestions,
  escalating = false,
}) => {
  const { getIdToken, recordQuizAnswer, overrideQuestionKey, saveQuizSession } = useApp();

  const [showSummary, setShowSummary] = useState<boolean>(
    session.completed && session.currentIndex >= session.questions.length - 1
  );
  const [showHint, setShowHint] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpAnswer, setFollowUpAnswer] = useState<string | null>(null);
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [selectedForEscalation, setSelectedForEscalation] = useState<Set<string>>(() => new Set());

  const currentIdx = Math.max(0, Math.min(session.questions.length - 1, session.currentIndex));
  const currentQ = session.questions[currentIdx];
  const currentAns = currentQ ? session.answers[currentQ.id] : undefined;

  const stats = useMemo(() => {
    const total = session.questions.length;
    const answered = Object.keys(session.answers).length;
    const correct = Object.values(session.answers).filter((a) => a.isCorrect).length;
    const wrongQuestions = session.questions.filter((q) => {
      const a = session.answers[q.id];
      return a && !a.isCorrect;
    });
    return {
      total,
      answered,
      correct,
      accuracy: answered > 0 ? Math.round((correct / answered) * 100) : 0,
      wrongQuestions,
    };
  }, [session]);

  const resetQuestionHelpers = () => {
    setShowHint(false);
    setFollowUpInput('');
    setFollowUpAnswer(null);
    setVerifyMessage(null);
  };

  const goToIndex = async (idx: number) => {
    const clamped = Math.max(0, Math.min(session.questions.length - 1, idx));
    resetQuestionHelpers();
    setShowSummary(false);
    const updated = { ...session, currentIndex: clamped };
    onUpdateSession(updated);
    await saveQuizSession(updated);
  };

  const handleSelectOption = async (opt: 'A' | 'B' | 'C' | 'D' | 'E') => {
    if (!currentQ || currentAns) return;
    const updated = await recordQuizAnswer(session, currentQ, opt);
    onUpdateSession(updated);
  };

  const handleNext = async () => {
    if (currentIdx < session.questions.length - 1) {
      await goToIndex(currentIdx + 1);
    } else {
      // Pre-select wrong questions for Phase 2 3-Level Escalation on summary screen!
      setSelectedForEscalation(new Set(stats.wrongQuestions.map((q) => q.id)));
      setShowSummary(true);
    }
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQ || !followUpInput.trim()) return;
    setFollowUpLoading(true);
    try {
      const token = await getIdToken();
      const res = await callAiV2<FollowUpResponse>(
        {
          action: 'follow_up',
          questionMarkdown: currentQ.questionMarkdown,
          explanationMarkdown: currentQ.explanationMarkdown,
          userQuestion: followUpInput.trim(),
        },
        token
      );
      setFollowUpAnswer(res.answerMarkdown);
      setFollowUpInput('');
    } catch (err) {
      setFollowUpAnswer(
        err instanceof Error ? `Error: ${err.message}` : 'Gagal meminta penjelasan tambahan.'
      );
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handleVerifyKey = async () => {
    if (!currentQ || verifyingKey) return;
    setVerifyingKey(true);
    setVerifyMessage(null);
    try {
      const token = await getIdToken();
      const res = await callAiV2<VerifyKeyResponse>(
        {
          action: 'verify_key',
          questionMarkdown: currentQ.questionMarkdown,
          options: currentQ.options,
          claimedCorrectOption: currentQ.correctOption,
        },
        token
      );
      const updated = await overrideQuestionKey(
        session,
        currentQ.id,
        res.verifiedOption,
        res.correctedExplanationMd
      );
      onUpdateSession(updated);
      setVerifyMessage(
        res.isKeyCorrect
          ? `Terverifikasi benar (${res.verifiedOption}): ${res.verdictNote}`
          : `Kunci dikoreksi ke ${res.verifiedOption}! ${res.verdictNote}`
      );
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : 'Gagal memverifikasi kunci.');
    } finally {
      setVerifyingKey(false);
    }
  };

  const togglePickEscalate = (qId: string) => {
    setSelectedForEscalation((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  // =========================================================================
  // SESSION SUMMARY + PHASE 2 (3-LEVEL ESCALATION PICKER)
  // =========================================================================
  if (showSummary || !currentQ) {
    const chosenQuestions = session.questions.filter((q) => selectedForEscalation.has(q.id));
    return (
      <div className="space-y-4">
        <div className="apple-card text-center py-6 space-y-3">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
            style={{
              background: stats.accuracy >= 70 ? '#e7f9ec' : '#fff3e2',
              color: stats.accuracy >= 70 ? 'var(--green-text)' : 'var(--orange-text)',
            }}
          >
            <Trophy size={28} />
          </div>
          <div>
            <h2 className="text-[1.375rem] font-bold m-0">Sesi Selesai!</h2>
            <p className="text-[0.875rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
              {session.resourceTitle
                ? `${session.resourceTitle}${session.sectionLabel ? ` · ${session.sectionLabel}` : ''}`
                : session.prompt}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <span
              className="px-3.5 py-1.5 rounded-full text-[0.9375rem] font-bold tabular-nums"
              style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}
            >
              {stats.correct} / {stats.total} Benar ({stats.accuracy}%)
            </span>
            {stats.wrongQuestions.length > 0 ? (
              <span
                className="px-3 py-1.5 rounded-full text-[0.8125rem] font-semibold"
                style={{ background: '#ffeceb', color: 'var(--red-text)' }}
              >
                {stats.wrongQuestions.length} masuk Bank Salah
              </span>
            ) : null}
          </div>
        </div>

        {/* Interactive Question Grid -> Pick Numbers for Phase 2 (3-Level Escalation!) */}
        <div className="apple-card space-y-3.5">
          <div>
            <div className="text-[0.9375rem] font-semibold flex items-center gap-2">
              <Zap size={17} style={{ color: 'var(--orange)' }} />
              <span>Fase 2 — Pilih Nomor untuk Eskalasi 3 Level</span>
            </div>
            <p className="text-[0.8125rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
              Tap nomor soal yang masih susah/salah — AI akan buatkan 3 varian bertingkat (<strong>Ubah Angka → Ubah Sedikit → Ubah Banyak HOTS</strong>).
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {session.questions.map((q, idx) => {
              const ans = session.answers[q.id];
              const picked = selectedForEscalation.has(q.id);
              return (
                <div
                  key={q.id}
                  className="rounded-[12px] p-2.5 flex items-center justify-between gap-1.5"
                  style={{
                    background: picked ? '#e8f2ff' : 'var(--fill-2)',
                    border: picked ? '1.5px solid var(--accent)' : '1.5px solid transparent',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => togglePickEscalate(q.id)}
                    className="flex items-center gap-1.5 border-0 bg-transparent p-0 cursor-pointer text-left flex-1 min-w-0"
                    style={{ color: 'var(--label)' }}
                  >
                    <span className="font-bold text-[0.875rem]">
                      No.{q.sourceQuestionNumber ?? idx + 1}
                    </span>
                    {ans ? (
                      ans.isCorrect ? (
                        <CheckCircle2 size={15} style={{ color: 'var(--green)' }} className="shrink-0" />
                      ) : (
                        <XCircle size={15} style={{ color: 'var(--red)' }} className="shrink-0" />
                      )
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => goToIndex(idx)}
                    className="text-[0.7rem] font-semibold border-0 bg-transparent p-0 cursor-pointer shrink-0"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    Lihat
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {chosenQuestions.length > 0 ? (
              <button
                type="button"
                disabled={escalating}
                onClick={() => onEscalateQuestions(chosenQuestions)}
                className="apple-btn apple-btn--prominent flex-1"
              >
                {escalating ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                <span>
                  {escalating
                    ? 'AI Membuat 3 Level...'
                    : `Eskalasi 3 Level (${chosenQuestions.length} Nomor → ${chosenQuestions.length * 3} Soal)`}
                </span>
              </button>
            ) : null}
            <button type="button" onClick={onExit} className="apple-btn apple-btn--tinted flex-1">
              Kembali ke Prompt Bar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // GEMINI-STYLE 1-PER-1 INTERACTIVE QUIZ CARD
  // =========================================================================
  const subMeta = SUBTES_MAP[currentQ.subtes];
  const progressPct = Math.round(((currentIdx + 1) / session.questions.length) * 100);

  return (
    <div className="space-y-4">
      {/* Slim Top Quiz Progress Header */}
      <div className="apple-card !p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 border-0 bg-transparent p-0 cursor-pointer text-[0.875rem] font-semibold"
            style={{ color: 'var(--label-2)' }}
          >
            <ArrowLeft size={16} />
            <span>Tutup Sesi</span>
          </button>

          <div className="flex items-center gap-2 text-[0.8125rem] font-semibold tabular-nums">
            <span style={{ color: 'var(--label-2)' }}>
              Soal {currentIdx + 1} / {session.questions.length}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedForEscalation(new Set(stats.wrongQuestions.map((q) => q.id)));
                setShowSummary(true);
              }}
              className="border-0 bg-transparent p-0 cursor-pointer font-semibold"
              style={{ color: 'var(--accent-text)' }}
            >
              Ringkasan
            </button>
          </div>
        </div>

        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%`, background: 'var(--accent)' }}
          />
        </div>

        {/* Clickable question number pills (1..N) */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {session.questions.map((q, idx) => {
            const ans = session.answers[q.id];
            const isCurrent = idx === currentIdx;
            let bg = 'var(--fill-2)';
            let fg = 'var(--label-2)';
            if (isCurrent) {
              bg = 'var(--accent-fill)';
              fg = '#ffffff';
            } else if (ans?.isCorrect) {
              bg = '#e7f9ec';
              fg = 'var(--green-text)';
            } else if (ans && !ans.isCorrect) {
              bg = '#ffeceb';
              fg = 'var(--red-text)';
            }
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => goToIndex(idx)}
                className="min-w-[34px] h-[30px] px-2 rounded-full border-0 text-[0.75rem] font-bold cursor-pointer shrink-0 tabular-nums"
                style={{ background: bg, color: fg }}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Single Question Card */}
      <div className="apple-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="text-[0.75rem] font-bold px-2.5 py-0.5 rounded-full"
              style={{ background: subMeta.pastelBg, color: subMeta.textColor }}
            >
              {currentQ.subtes}
            </span>
            <span
              className="text-[0.75rem] font-semibold px-2.5 py-0.5 rounded-full"
              style={{
                background: currentQ.isHots ? '#fff3e2' : 'var(--fill-2)',
                color: currentQ.isHots ? 'var(--orange-text)' : 'var(--label-2)',
              }}
            >
              {currentQ.variantTag}
            </span>
            {currentQ.sourceQuestionNumber ? (
              <span
                className="text-[0.75rem] font-medium px-2 py-0.5 rounded-full"
                style={{ background: 'var(--fill-2)', color: 'var(--label-2)' }}
              >
                Asli #{currentQ.sourceQuestionNumber}
              </span>
            ) : null}
          </div>

          {!currentAns ? (
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full border-0 cursor-pointer text-[0.8125rem] font-semibold"
              style={{ background: '#fff4e5', color: 'var(--orange-text)' }}
            >
              <Lightbulb size={14} />
              <span>{showHint ? 'Tutup Hint' : 'Hint'}</span>
            </button>
          ) : null}
        </div>

        <div className="text-[0.8125rem] font-medium" style={{ color: 'var(--label-2)' }}>
          {currentQ.topicName}
        </div>

        {/* Question Body */}
        <MathText text={currentQ.questionMarkdown} className="text-[1.03125rem]" />

        {/* Optional Original E-Book Question Reference */}
        {currentQ.originalQuestionMd ? (
          <details className="rounded-[12px] px-3 py-2 text-[0.8125rem]" style={{ background: 'var(--fill-2)' }}>
            <summary className="font-semibold cursor-pointer select-none" style={{ color: 'var(--label-2)' }}>
              Lihat Soal Asli Referensi E-Book
            </summary>
            <div className="mt-2">
              <MathText text={currentQ.originalQuestionMd} />
            </div>
          </details>
        ) : null}

        {/* Progressive Hint */}
        {showHint && !currentAns ? (
          <div
            className="rounded-[14px] p-3 text-[0.875rem]"
            style={{ background: '#fff4e5', color: 'var(--orange-text)' }}
          >
            <strong>Petunjuk Langkah 1:</strong>
            <MathText text={currentQ.hint} className="mt-1" />
          </div>
        ) : null}

        {/* Options A - E */}
        <div className="space-y-2">
          {currentQ.options.map((opt) => {
            const answered = Boolean(currentAns);
            const isPicked = currentAns?.selectedOption === opt.label;
            const isRight = opt.label === currentQ.correctOption;

            let bg = '#f5f8fd';
            let border = '1.5px solid rgba(15, 23, 42, 0.06)';
            if (answered && isRight) {
              bg = '#e7f9ec';
              border = '1.5px solid var(--green)';
            } else if (answered && isPicked && !isRight) {
              bg = '#ffeceb';
              border = '1.5px solid var(--red)';
            }

            return (
              <button
                key={opt.label}
                type="button"
                disabled={answered}
                onClick={() => handleSelectOption(opt.label)}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-[14px] text-left flex items-start gap-3 cursor-pointer transition-all"
                style={{ background: bg, border, color: 'var(--label)' }}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[0.875rem] font-bold shrink-0 mt-0.5"
                  style={{
                    background:
                      answered && isRight
                        ? 'var(--green)'
                        : answered && isPicked
                          ? 'var(--red)'
                          : '#ffffff',
                    color: answered && (isRight || isPicked) ? '#ffffff' : 'var(--label)',
                    boxShadow: '0 1px 2px rgba(15,23,42,0.08)',
                  }}
                >
                  {opt.label}
                </span>
                <MathText text={opt.text} className="text-[0.9375rem] flex-1" />
              </button>
            );
          })}
        </div>

        {/* Instant Feedback + Pembahasan + Follow-Up AI + Key Verifier + Escalate + Next */}
        {currentAns ? (
          <div className="space-y-3.5 pt-3" style={{ borderTop: '0.5px solid var(--separator)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[1rem]">
                {currentAns.isCorrect ? (
                  <>
                    <CheckCircle2 size={20} style={{ color: 'var(--green)' }} />
                    <span style={{ color: 'var(--green-text)' }}>
                      Benar! Kunci: {currentQ.correctOption}
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle size={20} style={{ color: 'var(--red)' }} />
                    <span style={{ color: 'var(--red-text)' }}>
                      Belum tepat — Kunci: {currentQ.correctOption} (otomatis masuk Bank Salah)
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={verifyingKey}
                onClick={handleVerifyKey}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-full border-0 cursor-pointer text-[0.75rem] font-semibold"
                style={{ background: 'var(--fill-2)', color: 'var(--label-2)' }}
              >
                {verifyingKey ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : currentQ.verifiedKey ? (
                  <ShieldCheck size={13} style={{ color: 'var(--green-text)' }} />
                ) : (
                  <AlertTriangle size={13} style={{ color: 'var(--orange)' }} />
                )}
                <span>{currentQ.verifiedKey ? 'Terverifikasi' : 'Kunci Aneh? Cek Ulang'}</span>
              </button>
            </div>

            {verifyMessage ? (
              <div
                className="rounded-[12px] p-2.5 text-[0.8125rem] font-medium"
                style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}
              >
                {verifyMessage}
              </div>
            ) : null}

            <div className="rounded-[14px] p-3.5 text-[0.9375rem]" style={{ background: 'var(--fill-2)' }}>
              <div
                className="text-[0.75rem] font-semibold uppercase tracking-wide mb-1.5"
                style={{ color: 'var(--label-2)' }}
              >
                Pembahasan Step-by-Step
              </div>
              <MathText text={currentQ.explanationMarkdown} />
            </div>

            {/* Follow-up Question to AI */}
            <form onSubmit={handleAskFollowUp} className="flex gap-2">
              <input
                type="text"
                placeholder="Masih bingung langkah tertentu? Tanya AI di sini..."
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                className="apple-field text-[0.875rem] flex-1"
              />
              <button
                type="submit"
                disabled={followUpLoading || !followUpInput.trim()}
                aria-label="Tanya AI"
                className="apple-btn apple-btn--tinted !px-3.5 shrink-0"
              >
                {followUpLoading ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
              </button>
            </form>

            {followUpAnswer ? (
              <div
                className="rounded-[14px] p-3.5 text-[0.875rem]"
                style={{ background: '#f2f7ff', border: '1px solid rgba(0, 110, 230, 0.2)' }}
              >
                <div
                  className="flex items-center gap-1.5 text-[0.75rem] font-semibold mb-1"
                  style={{ color: 'var(--accent-text)' }}
                >
                  <MessageCircle size={13} />
                  <span>Jawaban Tutor AI</span>
                </div>
                <MathText text={followUpAnswer} />
              </div>
            ) : null}

            {/* Primary Next + Phase 2 3-Level Escalate Action Row */}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleNext}
                className="apple-btn apple-btn--prominent flex-1"
              >
                <span>
                  {currentIdx < session.questions.length - 1
                    ? 'Soal Berikutnya'
                    : 'Lihat Ringkasan & Pilih Eskalasi'}
                </span>
                <ArrowRight size={18} />
              </button>

              {!currentQ.escalationLevel ? (
                <button
                  type="button"
                  disabled={escalating}
                  onClick={() => onEscalateQuestions([currentQ])}
                  className="apple-btn apple-btn--tinted"
                >
                  {escalating ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />}
                  <span>Eskalasi 3 Level</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
