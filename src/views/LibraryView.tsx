import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  FileText,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST } from '../data/syllabusSeed';
import { calculateBookPace, countEffectiveDrillDays } from '../lib/pacer';
import { formatShortDate } from '../lib/logicalDate';
import {
  deleteModuleFile,
  formatFileSize,
  getModuleFile,
  saveModuleFile,
} from '../lib/pdfStore';
import type {
  BookModule,
  BookUnitType,
  MasteryStatus,
  SubtesCode,
  SyllabusTopic,
} from '../types/models';
import { AppleSheet } from '../components/AppleSheet';

type LibraryTab = 'books' | 'syllabus';

const STATUS_LABELS: Record<MasteryStatus, { label: string; bg: string; fg: string }> = {
  not_started: { label: 'Belum Mulai', bg: 'var(--fill-2)', fg: 'var(--label-2)' },
  concept: { label: 'Paham Konsep', bg: 'rgba(255,149,0,0.16)', fg: 'var(--orange-text)' },
  drilling: { label: 'Lagi Drill', bg: 'rgba(0,122,255,0.14)', fg: 'var(--accent-text)' },
  mastered: { label: 'Mastered', bg: 'rgba(52,199,89,0.16)', fg: 'var(--green-text)' },
};

const UNIT_LABELS: Record<BookUnitType, string> = {
  soal: 'Soal',
  halaman: 'Halaman',
  bab: 'Bab',
};

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const LibraryView: React.FC = () => {
  const {
    logicalToday,
    profile,
    books,
    syllabus,
    tryoutDateSet,
    addBook,
    updateBook,
    updateBookProgress,
    deleteBook,
    updateSyllabusTopic,
  } = useApp();

  const [subTab, setSubTab] = useState<LibraryTab>('books');
  const [selectedSubtes, setSelectedSubtes] = useState<SubtesCode>('PM');

  // Add / Edit Book Sheet state
  const [bookSheetOpen, setBookSheetOpen] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookTitle, setBookTitle] = useState('');
  const [bookSubtes, setBookSubtes] = useState<SubtesCode | 'ALL'>('ALL');
  const [bookUnitType, setBookUnitType] = useState<BookUnitType>('soal');
  const [bookTotalUnits, setBookTotalUnits] = useState<number>(300);
  const [bookCompletedUnits, setBookCompletedUnits] = useState<number>(0);
  const [bookTargetDate, setBookTargetDate] = useState<string>(profile.targetFinishDate);
  const [bookResourceUrl, setBookResourceUrl] = useState<string>('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [existingFileName, setExistingFileName] = useState<string>('');
  const [existingFileSizeKb, setExistingFileSizeKb] = useState<number | undefined>(undefined);
  const [removeExistingFile, setRemoveExistingFile] = useState<boolean>(false);
  const [bookFormError, setBookFormError] = useState<string | null>(null);
  const [savingBook, setSavingBook] = useState(false);

  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Built-in PDF Viewer Modal state
  const [viewerBook, setViewerBook] = useState<BookModule | null>(null);
  const [viewerBlobUrl, setViewerBlobUrl] = useState<string | null>(null);
  const [viewerMime, setViewerMime] = useState<string>('application/pdf');
  const [viewerError, setViewerError] = useState<string | null>(null);

  // Edit Syllabus Topic Sheet
  const [editingTopic, setEditingTopic] = useState<SyllabusTopic | null>(null);
  const [topicStatus, setTopicStatus] = useState<MasteryStatus>('not_started');
  const [topicVideoUrl, setTopicVideoUrl] = useState('');
  const [topicAiNotes, setTopicAiNotes] = useState('');

  // Revoke object URL on cleanup
  useEffect(() => {
    return () => {
      if (viewerBlobUrl) URL.revokeObjectURL(viewerBlobUrl);
    };
  }, [viewerBlobUrl]);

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

  const openAddBookSheet = () => {
    setEditingBookId(null);
    setBookTitle('');
    setBookSubtes('ALL');
    setBookUnitType('soal');
    setBookTotalUnits(300);
    setBookCompletedUnits(0);
    setBookTargetDate(profile.targetFinishDate);
    setBookResourceUrl('');
    setPendingFile(null);
    setExistingFileName('');
    setExistingFileSizeKb(undefined);
    setRemoveExistingFile(false);
    setBookFormError(null);
    setBookSheetOpen(true);
  };

  const openEditBookSheet = (book: BookModule) => {
    setEditingBookId(book.id);
    setBookTitle(book.title);
    setBookSubtes(book.subtes);
    setBookUnitType(book.unitType);
    setBookTotalUnits(book.totalUnits);
    setBookCompletedUnits(book.completedUnits);
    setBookTargetDate(book.targetDate);
    setBookResourceUrl(book.resourceUrl ?? '');
    setPendingFile(null);
    setExistingFileName(book.hasLocalFile ? (book.fileName ?? 'E-Modul.pdf') : '');
    setExistingFileSizeKb(book.fileSizeKb);
    setRemoveExistingFile(false);
    setBookFormError(null);
    setBookSheetOpen(true);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 150 * 1024 * 1024) {
      setBookFormError('Ukuran file terlalu besar (maks 150 MB). Untuk file raksasa, pakai Link Google Drive saja ya.');
      return;
    }
    setPendingFile(file);
    setRemoveExistingFile(false);
    setBookFormError(null);
    // Auto-fill module title from filename if still empty
    if (!bookTitle.trim()) {
      const niceTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (niceTitle) setBookTitle(niceTitle);
    }
    // Suggest "halaman" unit if adding a brand new PDF and still on default 300 soal
    if (!editingBookId && file.name.toLowerCase().endsWith('.pdf') && bookUnitType === 'soal' && bookTotalUnits === 300) {
      setBookUnitType('halaman');
      setBookTotalUnits(100);
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTitle.trim() || bookTotalUnits < 1) return;
    setSavingBook(true);
    setBookFormError(null);

    try {
      const cleanedUrl = normalizeUrl(bookResourceUrl);

      if (editingBookId) {
        let filePatch: Partial<Pick<BookModule, 'fileName' | 'fileSizeKb' | 'hasLocalFile'>> = {};

        if (pendingFile) {
          const saved = await saveModuleFile(editingBookId, pendingFile);
          filePatch = {
            fileName: saved.fileName,
            fileSizeKb: saved.sizeKb,
            hasLocalFile: true,
          };
        } else if (removeExistingFile) {
          await deleteModuleFile(editingBookId);
          filePatch = {
            fileName: '',
            fileSizeKb: 0,
            hasLocalFile: false,
          };
        }

        await updateBook(editingBookId, {
          title: bookTitle.trim(),
          subtes: bookSubtes,
          unitType: bookUnitType,
          totalUnits: bookTotalUnits,
          completedUnits: bookCompletedUnits,
          targetDate: bookTargetDate || profile.targetFinishDate,
          resourceUrl: cleanedUrl,
          ...filePatch,
        });
      } else {
        const created = await addBook({
          title: bookTitle.trim(),
          subtes: bookSubtes,
          unitType: bookUnitType,
          totalUnits: bookTotalUnits,
          completedUnits: Math.min(bookTotalUnits, Math.max(0, bookCompletedUnits)),
          targetDate: bookTargetDate || profile.targetFinishDate,
          resourceUrl: cleanedUrl || undefined,
          hasLocalFile: false,
        });

        if (pendingFile) {
          const saved = await saveModuleFile(created.id, pendingFile);
          await updateBook(created.id, {
            fileName: saved.fileName,
            fileSizeKb: saved.sizeKb,
            hasLocalFile: true,
          });
        }
      }

      setBookSheetOpen(false);
    } catch (err) {
      setBookFormError(err instanceof Error ? err.message : 'Gagal menyimpan e-modul.');
    } finally {
      setSavingBook(false);
    }
  };

  const closeViewer = () => {
    if (viewerBlobUrl) {
      URL.revokeObjectURL(viewerBlobUrl);
    }
    setViewerBlobUrl(null);
    setViewerBook(null);
    setViewerError(null);
  };

  const handleOpenLocalFile = async (book: BookModule) => {
    setViewerError(null);
    try {
      const record = await getModuleFile(book.id);
      if (!record) {
        setViewerBook(book);
        setViewerBlobUrl(null);
        setViewerError(
          'File PDF ini tersimpan lokal di perangkat tempat kamu meng-upload. Jika buka dari HP/laptop lain, unggah ulang PDF di sini atau tambahkan Link Google Drive lewat tombol Edit.'
        );
        return;
      }

      const blobUrl = URL.createObjectURL(record.blob);

      // On iOS Safari, native PDF viewer in a new tab gives full multi-page scroll & pinch-zoom
      if (isIosDevice() && record.mimeType === 'application/pdf') {
        const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
        if (opened) {
          // Keep blob URL alive while Safari displays it
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10 * 60 * 1000);
          return;
        }
      }

      if (viewerBlobUrl) URL.revokeObjectURL(viewerBlobUrl);
      setViewerMime(record.mimeType);
      setViewerBlobUrl(blobUrl);
      setViewerBook(book);
    } catch (err) {
      setViewerBook(book);
      setViewerError(err instanceof Error ? err.message : 'Gagal membuka file e-modul.');
    }
  };

  const openTopicEditor = (t: SyllabusTopic) => {
    setEditingTopic(t);
    setTopicStatus(t.masteryStatus);
    setTopicVideoUrl(t.videoUrl);
    setTopicAiNotes(t.aiNotes);
  };

  const getQuickSteps = (unitType: BookUnitType): number[] => {
    if (unitType === 'soal') return [10, 20, 50];
    if (unitType === 'halaman') return [5, 10, 20];
    return [1, 2];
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
            onClick={openAddBookSheet}
            className="apple-btn apple-btn--prominent !px-3.5 shrink-0"
          >
            <Plus size={18} />
            <span className="hidden sm:inline">Tambah E-Modul</span>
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
      {/* SUBTAB 1: RAK BUKU & E-MODUL (PDF + LINK + AUTO-REBALANCE PACE)   */}
      {/* ================================================================= */}
      {subTab === 'books' ? (
        <div className="space-y-3.5">
          {books.length === 0 ? (
            <div className="apple-card text-center py-9 space-y-3">
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
                style={{ background: '#e8f1ff', color: 'var(--accent-text)' }}
              >
                <BookOpen size={24} />
              </div>
              <p className="font-semibold text-[1.0625rem] m-0">Rak Buku &amp; E-Modul masih kosong</p>
              <p className="text-[0.875rem] m-0 max-w-md mx-auto" style={{ color: 'var(--label-2)' }}>
                Unggah file <strong>PDF E-Modul</strong> langsung ke perangkat, tempel <strong>Link Google Drive / ALTO</strong>, atau catat buku cetak UTBK-mu agar Auto-Pace menghitung target harian menuju 28 Feb.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openAddBookSheet}
                  className="apple-btn apple-btn--prominent"
                >
                  <Plus size={18} />
                  <span>Tambah Buku / Upload PDF Pertama</span>
                </button>
              </div>
            </div>
          ) : (
            books.map((book) => {
              const pace = calculateBookPace(book, logicalToday, tryoutDateSet);
              const unitShort = book.unitType === 'halaman' ? 'hal' : book.unitType;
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
                        <h2 className="text-[1rem] font-semibold m-0 break-words">{book.title}</h2>
                      </div>
                      <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                        Target tamat {formatShortDate(book.targetDate)} · {pace.effectiveDaysLeft} hari efektif tersisa
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditBookSheet(book)}
                        aria-label={`Edit ${book.title}`}
                        className="border-0 bg-transparent p-2 cursor-pointer"
                        style={{ color: 'var(--label-2)' }}
                      >
                        <Pencil size={16} />
                      </button>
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
                  </div>

                  {/* Attached PDF File & External Link Actions */}
                  {(book.hasLocalFile || book.resourceUrl) ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {book.hasLocalFile ? (
                        <button
                          type="button"
                          onClick={() => handleOpenLocalFile(book)}
                          className="apple-btn apple-btn--prominent !min-h-[38px] !px-3.5 !text-[0.8125rem]"
                        >
                          <FileText size={15} />
                          <span>
                            Baca PDF{book.fileSizeKb ? ` (${formatFileSize(book.fileSizeKb)})` : ''}
                          </span>
                        </button>
                      ) : null}
                      {book.resourceUrl ? (
                        <a
                          href={book.resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="apple-btn apple-btn--tinted !min-h-[38px] !px-3.5 !text-[0.8125rem] no-underline"
                        >
                          <Link2 size={15} />
                          <span>Buka Link E-Modul</span>
                          <ExternalLink size={13} />
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[0.875rem]">
                      <span className="font-semibold tabular-nums">
                        {book.completedUnits} / {book.totalUnits} {unitShort} ({pace.percentComplete}%)
                      </span>
                      <span
                        className="font-semibold text-right"
                        style={{
                          color: book.status === 'completed' ? 'var(--green-text)' : 'var(--accent-text)',
                        }}
                      >
                        {book.status === 'completed'
                          ? 'Tamat!'
                          : `Pace: ${pace.dailyPace} ${unitShort}/hari`}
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
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {getQuickSteps(book.unitType).map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => updateBookProgress(book.id, book.completedUnits + inc)}
                        className="apple-btn apple-btn--tinted !min-h-[36px] !px-3 !text-[0.8125rem]"
                      >
                        +{inc} {unitShort}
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

      {/* ================================================================= */}
      {/* ADD / EDIT BOOK & E-MODUL PDF SHEET                               */}
      {/* ================================================================= */}
      <AppleSheet
        open={bookSheetOpen}
        onClose={() => setBookSheetOpen(false)}
        title={editingBookId ? 'Edit Buku / E-Modul' : 'Tambah Buku / E-Modul UTBK'}
        subtitle="Bisa upload file PDF langsung, tempel link Google Drive/ALTO, atau catat buku cetak"
      >
        <form onSubmit={handleSaveBook} className="space-y-3.5">
          {/* PDF / File Upload Box */}
          <div
            className="rounded-[14px] p-3.5 space-y-2.5"
            style={{ background: '#f1f6ff', border: '1px dashed rgba(0, 110, 230, 0.35)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[0.8125rem] font-semibold" style={{ color: 'var(--accent-text)' }}>
                File PDF / E-Modul (Opsional — Tersimpan Offline)
              </div>
            </div>

            {pendingFile ? (
              <div
                className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                style={{ background: '#ffffff' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText size={17} style={{ color: 'var(--accent)' }} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[0.875rem] font-semibold truncate">{pendingFile.name}</div>
                    <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                      {formatFileSize(Math.max(1, Math.round(pendingFile.size / 1024)))} · Siap disimpan
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFile(null)}
                  aria-label="Hapus file yang dipilih"
                  className="border-0 bg-transparent p-1.5 cursor-pointer shrink-0"
                  style={{ color: 'var(--red-text)' }}
                >
                  <X size={16} />
                </button>
              </div>
            ) : existingFileName && !removeExistingFile ? (
              <div
                className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                style={{ background: '#ffffff' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileText size={17} style={{ color: 'var(--green)' }} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[0.875rem] font-semibold truncate">{existingFileName}</div>
                    <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                      {existingFileSizeKb ? `${formatFileSize(existingFileSizeKb)} · ` : ''}Tersimpan di perangkat
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="apple-btn apple-btn--tinted !min-h-[32px] !px-2.5 !text-[0.75rem]"
                  >
                    Ganti
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoveExistingFile(true)}
                    aria-label="Hapus file PDF tersimpan"
                    className="border-0 bg-transparent p-1.5 cursor-pointer"
                    style={{ color: 'var(--red-text)' }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="apple-btn apple-btn--tinted w-full !bg-white"
              >
                <Upload size={17} className="shrink-0" />
                <span>Pilih File PDF / E-Modul</span>
              </button>
            )}

            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf,image/*"
              onChange={handleFilePicked}
              className="hidden"
            />
          </div>

          <div>
            <label htmlFor="bk-title" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Nama Buku / E-Modul / Paket
            </label>
            <input
              id="bk-title"
              type="text"
              placeholder="mis. E-Modul PM ALTO / Buku Wangsite 2027"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              className="apple-field"
              required
            />
          </div>

          <div>
            <label htmlFor="bk-url" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Link E-Modul (Google Drive / ALTO / Notion — Opsional)
            </label>
            <input
              id="bk-url"
              type="url"
              inputMode="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://drive.google.com/file/d/..."
              value={bookResourceUrl}
              onChange={(e) => setBookResourceUrl(e.target.value)}
              className="apple-field"
            />
          </div>

          {/* Responsive 1-col on narrow iPhone, 2-col on wider screens — prevents date/select clipping! */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="bk-subtes" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Cakupan Subtes
              </label>
              <select
                id="bk-subtes"
                value={bookSubtes}
                onChange={(e) => setBookSubtes(e.target.value as SubtesCode | 'ALL')}
                className="apple-field"
              >
                <option value="ALL">Semua (7 Subtes)</option>
                {SUBTES_LIST.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="bk-unit" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Satuan Target
              </label>
              <select
                id="bk-unit"
                value={bookUnitType}
                onChange={(e) => setBookUnitType(e.target.value as BookUnitType)}
                className="apple-field"
              >
                <option value="soal">Jumlah Soal</option>
                <option value="halaman">Jumlah Halaman (PDF/Buku)</option>
                <option value="bab">Jumlah Bab / Paket</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="bk-total" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Total {UNIT_LABELS[bookUnitType]}
              </label>
              <input
                id="bk-total"
                type="number"
                inputMode="numeric"
                min={1}
                max={20000}
                value={bookTotalUnits}
                onChange={(e) => setBookTotalUnits(Math.max(1, Number(e.target.value) || 1))}
                className="apple-field font-semibold"
                required
              />
            </div>
            <div className="min-w-0">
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

          {editingBookId ? (
            <div>
              <label htmlFor="bk-done" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Sudah Selesai ({UNIT_LABELS[bookUnitType]})
              </label>
              <input
                id="bk-done"
                type="number"
                inputMode="numeric"
                min={0}
                max={bookTotalUnits}
                value={bookCompletedUnits}
                onChange={(e) =>
                  setBookCompletedUnits(Math.max(0, Math.min(bookTotalUnits, Number(e.target.value) || 0)))
                }
                className="apple-field font-semibold"
              />
            </div>
          ) : null}

          {bookFormError ? (
            <div
              className="rounded-[12px] p-3 text-[0.8125rem] flex items-start gap-2"
              style={{ background: 'rgba(255,59,48,0.12)', color: 'var(--red-text)' }}
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{bookFormError}</span>
            </div>
          ) : null}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setBookSheetOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" disabled={savingBook} className="apple-btn apple-btn--prominent flex-[2]">
              {savingBook
                ? 'Menyimpan...'
                : editingBookId
                  ? 'Simpan Perubahan'
                  : 'Simpan ke Library'}
            </button>
          </div>
        </form>
      </AppleSheet>

      {/* ================================================================= */}
      {/* BUILT-IN PDF / E-MODUL VIEWER MODAL                               */}
      {/* ================================================================= */}
      <AppleSheet
        open={Boolean(viewerBook)}
        onClose={closeViewer}
        wide
        title={viewerBook?.title || 'Baca E-Modul'}
        subtitle={
          viewerBook?.fileName
            ? `${viewerBook.fileName}${viewerBook.fileSizeKb ? ` · ${formatFileSize(viewerBook.fileSizeKb)}` : ''}`
            : undefined
        }
      >
        {viewerError ? (
          <div className="space-y-4 py-2">
            <div
              className="rounded-[14px] p-3.5 text-[0.875rem] flex items-start gap-2.5"
              style={{ background: 'rgba(255,149,0,0.12)', color: 'var(--orange-text)' }}
            >
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span>{viewerError}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {viewerBook?.resourceUrl ? (
                <a
                  href={viewerBook.resourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="apple-btn apple-btn--prominent no-underline flex-1"
                >
                  <ExternalLink size={16} />
                  <span>Buka Link E-Modul</span>
                </a>
              ) : null}
              {viewerBook ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewerBook;
                    closeViewer();
                    openEditBookSheet(target);
                  }}
                  className="apple-btn apple-btn--tinted flex-1"
                >
                  <Upload size={16} />
                  <span>Upload PDF di Perangkat Ini</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : viewerBlobUrl ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {viewerBook
                  ? getQuickSteps(viewerBook.unitType).map((inc) => {
                      const uShort = viewerBook.unitType === 'halaman' ? 'hal' : viewerBook.unitType;
                      return (
                        <button
                          key={inc}
                          type="button"
                          onClick={() => updateBookProgress(viewerBook.id, viewerBook.completedUnits + inc)}
                          className="apple-btn apple-btn--tinted !min-h-[36px] !px-3 !text-[0.8125rem]"
                        >
                          +{inc} {uShort}
                        </button>
                      );
                    })
                  : null}
              </div>
              <a
                href={viewerBlobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="apple-btn apple-btn--prominent !min-h-[36px] !px-3.5 !text-[0.8125rem] no-underline"
              >
                <ExternalLink size={15} />
                <span>Buka Layar Penuh</span>
              </a>
            </div>

            {viewerMime.startsWith('image/') ? (
              <img
                src={viewerBlobUrl}
                alt={viewerBook?.title || 'E-Modul'}
                className="w-full max-h-[68dvh] object-contain rounded-[14px]"
                style={{ background: 'var(--fill-2)' }}
              />
            ) : (
              <iframe
                src={viewerBlobUrl}
                title={viewerBook?.title || 'PDF E-Modul'}
                className="w-full h-[68dvh] rounded-[14px] border-0"
                style={{ background: 'var(--fill-2)' }}
              />
            )}
          </div>
        ) : null}
      </AppleSheet>

      {/* ================================================================= */}
      {/* EDIT SYLLABUS TOPIC SHEET                                         */}
      {/* ================================================================= */}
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
