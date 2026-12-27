import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST } from '../data/syllabusSeed';
import { calculateBookPace, countEffectiveDrillDays } from '../lib/pacer';
import { formatShortDate } from '../lib/logicalDate';
import type { MasteryStatus, SubtesCode, SyllabusTopic } from '../types/models';
import { AppleSheet } from '../components/AppleSheet';

type LibraryTab = 'books' | 'syllabus';

const STATUS_LABELS: Record<MasteryStatus, { label: string; bg: string; fg: string }> = {
  not_started: { label: 'Belum Mulai', bg: 'var(--fill-2)', fg: 'var(--label-2)' },
  concept: { label: 'Paham Konsep', bg: 'rgba(255,149,0,0.16)', fg: 'var(--orange-text)' },
  drilling: { label: 'Lagi Drill', bg: 'rgba(0,122,255,0.14)', fg: 'var(--accent-text)' },
  mastered: { label: 'Mastered', bg: 'rgba(52,199,89,0.16)', fg: 'var(--green-text)' },
};

export const LibraryView: React.FC = () => {
  const {
    logicalToday,
    profile,
    books,
    syllabus,
    tryoutDateSet,
    addBook,
    updateBookProgress,
    deleteBook,
    updateSyllabusTopic,
  } = useApp();

  const [subTab, setSubTab] = useState<LibraryTab>('books');
  const [selectedSubtes, setSelectedSubtes] = useState<SubtesCode>('PM');

  // Add Book Sheet
  const [addBookOpen, setAddBookOpen] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [bookSubtes, setBookSubtes] = useState<SubtesCode | 'ALL'>('ALL');
  const [bookUnitType, setBookUnitType] = useState<'soal' | 'bab'>('soal');
  const [bookTotalUnits, setBookTotalUnits] = useState<number>(300);
  const [bookTargetDate, setBookTargetDate] = useState<string>(profile.targetFinishDate);

  // Edit Syllabus Topic Sheet
  const [editingTopic, setEditingTopic] = useState<SyllabusTopic | null>(null);
  const [topicStatus, setTopicStatus] = useState<MasteryStatus>('not_started');
  const [topicVideoUrl, setTopicVideoUrl] = useState('');
  const [topicAiNotes, setTopicAiNotes] = useState('');

  const effectiveDaysToFeb = useMemo(
    () => countEffectiveDrillDays(logicalToday, profile.targetFinishDate, tryoutDateSet),
    [logicalToday, profile.targetFinishDate, tryoutDateSet]
  );

  const totalMastered = useMemo(
    () => syllabus.filter((s) => s.masteryStatus === 'mastered').length,
    [syllabus]
  );

  const filteredTopics = useMemo(
    () => syllabus.filter((s) => s.subtes === selectedSubtes),
    [syllabus, selectedSubtes]
  );

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim() || bookTotalUnits < 1) return;
    await addBook({
      title: bookTitle.trim(),
      subtes: bookSubtes,
      unitType: bookUnitType,
      totalUnits: bookTotalUnits,
      completedUnits: 0,
      targetDate: bookTargetDate || profile.targetFinishDate,
    });
    setBookTitle('');
    setBookTotalUnits(300);
    setAddBookOpen(false);
  };

  const openTopicEditor = (t: SyllabusTopic) => {
    setEditingTopic(t);
    setTopicStatus(t.masteryStatus);
    setTopicVideoUrl(t.videoUrl);
    setTopicAiNotes(t.aiNotes);
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Library &amp; Silabus</h1>
          <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
            {effectiveDaysToFeb} hari drill efektif menuju {formatShortDate(profile.targetFinishDate)} · {totalMastered}/{syllabus.length} bab Mastered
          </p>
        </div>
        {subTab === 'books' ? (
          <button
            type="button"
            onClick={() => setAddBookOpen(true)}
            className="apple-btn apple-btn--prominent !px-3.5"
          >
            <Plus size={18} />
            <span className="hidden sm:inline">Tambah Buku</span>
          </button>
        ) : null}
      </header>

      <div className="apple-segmented" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'books'}
          aria-pressed={subTab === 'books'}
          onClick={() => setSubTab('books')}
        >
          Buku &amp; E-Modul ({books.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'syllabus'}
          aria-pressed={subTab === 'syllabus'}
          onClick={() => setSubTab('syllabus')}
        >
          Silabus 49 Bab (7 Subtes)
        </button>
      </div>

      {/* ================================================================= */}
      {/* SUBTAB 1: RAK BUKU & E-MODUL (AUTO-REBALANCE PACE)                */}
      {/* ================================================================= */}
      {subTab === 'books' ? (
        <div className="space-y-3.5">
          {books.length === 0 ? (
            <div className="apple-card text-center py-8 space-y-3">
              <BookOpen size={28} className="mx-auto" style={{ color: 'var(--label-2)' }} />
              <p className="font-semibold m-0">Rak Buku &amp; E-Modul masih kosong</p>
              <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
                Tambahkan buku fisik UTBK, PDF e-modul, atau modul ALTO supaya Pacer otomatis menghitung target harianmu menuju akhir Februari.
              </p>
              <button
                type="button"
                onClick={() => setAddBookOpen(true)}
                className="apple-btn apple-btn--prominent"
              >
                <Plus size={18} />
                <span>Tambah Buku / E-Modul Pertama</span>
              </button>
            </div>
          ) : (
            books.map((book) => {
              const pace = calculateBookPace(book, logicalToday, tryoutDateSet);
              return (
                <div key={book.id} className="apple-card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="text-[0.75rem] font-bold px-2 py-0.5 rounded"
                          style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
                        >
                          {book.subtes === 'ALL' ? '7 Subtes' : book.subtes}
                        </span>
                        <h2 className="text-[1rem] font-semibold m-0 truncate">{book.title}</h2>
                      </div>
                      <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                        Target tamat {formatShortDate(book.targetDate)} · {pace.effectiveDaysLeft} hari efektif tersisa
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteBook(book.id)}
                      aria-label={`Hapus ${book.title}`}
                      className="border-0 bg-transparent p-2 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[0.875rem]">
                      <span className="font-semibold tabular-nums">
                        {book.completedUnits} / {book.totalUnits} {book.unitType} ({pace.percentComplete}%)
                      </span>
                      <span
                        className="font-semibold"
                        style={{
                          color: book.status === 'completed' ? 'var(--green-text)' : 'var(--accent-text)',
                        }}
                      >
                        {book.status === 'completed'
                          ? 'Tamat!'
                          : `Pace: ${pace.dailyPace} ${book.unitType}/hari`}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pace.percentComplete}%`,
                          background: book.status === 'completed' ? 'var(--green)' : 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>

                  {/* Quick Stepper Controls */}
                  <div className="flex items-center gap-2 pt-1">
                    {(book.unitType === 'soal' ? [10, 20, 50] : [1, 2]).map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => updateBookProgress(book.id, book.completedUnits + inc)}
                        className="apple-btn apple-btn--tinted !min-h-[36px] !px-3 !text-[0.8125rem]"
                      >
                        +{inc} {book.unitType}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* SUBTAB 2: 49 BAB SILABUS 7 SUBTES SNBT                            */}
      {/* ================================================================= */}
      {subTab === 'syllabus' ? (
        <div className="space-y-4">
          {/* Subtes Pill Selector */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {SUBTES_LIST.map((s) => {
              const items = syllabus.filter((t) => t.subtes === s.code);
              const done = items.filter((t) => t.masteryStatus === 'mastered').length;
              const active = selectedSubtes === s.code;
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => setSelectedSubtes(s.code)}
                  className="min-h-[40px] px-3.5 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer shrink-0 flex items-center gap-1.5"
                  style={{
                    background: active ? 'var(--accent-fill)' : 'var(--bg-cell)',
                    color: active ? '#ffffff' : 'var(--label)',
                  }}
                >
                  <span>{s.code}</span>
                  <span className="opacity-75 text-[0.75rem]">
                    {done}/{items.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="apple-list">
            {filteredTopics.map((topic) => {
              const st = STATUS_LABELS[topic.masteryStatus];
              return (
                <button
                  key={topic.id}
                  type="button"
                  className="apple-list-row cursor-pointer"
                  onClick={() => openTopicEditor(topic)}
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-medium text-[0.9375rem] leading-snug">
                      {topic.chapterName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                      <span>
                        {topic.priority === 'wajib'
                          ? 'Wajib Kuasai'
                          : topic.priority === 'penting'
                            ? 'Penting'
                            : 'Pendukung'}
                      </span>
                      {topic.videoUrl ? (
                        <span className="inline-flex items-center gap-0.5" style={{ color: 'var(--accent-text)' }}>
                          · Video tersimpan <ExternalLink size={11} />
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span
                    className="text-[0.75rem] font-semibold px-2.5 py-1 rounded-full shrink-0"
                    style={{ background: st.bg, color: st.fg }}
                  >
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Add Book Sheet */}
      <AppleSheet
        open={addBookOpen}
        onClose={() => setAddBookOpen(false)}
        title="Tambah Buku / E-Modul UTBK"
        subtitle="Sistem otomatis menghitung target harian agar tamat tepat waktu"
      >
        <form onSubmit={handleAddBook} className="space-y-3.5">
          <div>
            <label htmlFor="bk-title" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Nama Buku / E-Modul / Paket
            </label>
            <input
              id="bk-title"
              type="text"
              placeholder="mis. Buku Wangsite PM 2027 / E-Modul ALTO PK"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              className="apple-field"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="bk-subtes" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Cakupan Subtes
              </label>
              <select
                id="bk-subtes"
                value={bookSubtes}
                onChange={(e) => setBookSubtes(e.target.value as SubtesCode | 'ALL')}
                className="apple-field"
              >
                <option value="ALL">Campuran (7 Subtes)</option>
                {SUBTES_LIST.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bk-unit" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Satuan Target
              </label>
              <select
                id="bk-unit"
                value={bookUnitType}
                onChange={(e) => setBookUnitType(e.target.value as 'soal' | 'bab')}
                className="apple-field"
              >
                <option value="soal">Jumlah Soal</option>
                <option value="bab">Jumlah Bab / Paket</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="bk-total" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Total {bookUnitType === 'soal' ? 'Soal' : 'Bab'}
              </label>
              <input
                id="bk-total"
                type="number"
                min={1}
                max={10000}
                value={bookTotalUnits}
                onChange={(e) => setBookTotalUnits(Math.max(1, Number(e.target.value) || 1))}
                className="apple-field font-semibold"
                required
              />
            </div>
            <div>
              <label htmlFor="bk-date" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Target Tamat
              </label>
              <input
                id="bk-date"
                type="date"
                value={bookTargetDate}
                onChange={(e) => setBookTargetDate(e.target.value)}
                className="apple-field"
                required
              />
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setAddBookOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
              Simpan ke Library
            </button>
          </div>
        </form>
      </AppleSheet>

      {/* Edit Syllabus Topic Sheet */}
      <AppleSheet
        open={Boolean(editingTopic)}
        onClose={() => setEditingTopic(null)}
        title={editingTopic ? `${editingTopic.subtes} · Update Bab` : 'Update Bab'}
        subtitle={editingTopic?.chapterName}
      >
        {editingTopic ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSyllabusTopic(editingTopic.id, {
                masteryStatus: topicStatus,
                videoUrl: topicVideoUrl.trim(),
                aiNotes: topicAiNotes.trim(),
              });
              setEditingTopic(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-[0.8125rem] font-medium mb-2" style={{ color: 'var(--label-2)' }}>
                STATUS PENGUASAAN
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['not_started', 'concept', 'drilling', 'mastered'] as MasteryStatus[]).map((st) => {
                  const active = topicStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTopicStatus(st)}
                      className="min-h-[42px] rounded-[12px] border-0 font-semibold text-[0.875rem] cursor-pointer"
                      style={{
                        background: active ? 'var(--accent-fill)' : 'var(--fill-2)',
                        color: active ? '#ffffff' : 'var(--label)',
                      }}
                    >
                      {STATUS_LABELS[st].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="tp-url" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Link Video YouTube / TikTok (Opsional)
              </label>
              <input
                id="tp-url"
                type="url"
                placeholder="https://youtube.com/..."
                value={topicVideoUrl}
                onChange={(e) => setTopicVideoUrl(e.target.value)}
                className="apple-field"
              />
            </div>

            <div>
              <label htmlFor="tp-notes" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Catatan Rumus / Poin AI
              </label>
              <textarea
                id="tp-notes"
                rows={3}
                placeholder="Tulis trik cepat atau jebakan umum bab ini..."
                value={topicAiNotes}
                onChange={(e) => setTopicAiNotes(e.target.value)}
                className="apple-field !py-2.5"
              />
            </div>

            <div className="flex gap-2.5">
              <button type="button" onClick={() => setEditingTopic(null)} className="apple-btn apple-btn--tinted flex-1">
                Batal
              </button>
              <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
                Simpan Perubahan
              </button>
            </div>
          </form>
        ) : null}
      </AppleSheet>
    </div>
  );
};
