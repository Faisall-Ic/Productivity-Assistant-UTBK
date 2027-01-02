import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Cloud,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST, SUBTES_MAP } from '../data/subtes';
import {
  downloadFileFromDrive,
  extractDriveFileIdFromUrl,
  moveFileSubtesFolderInDrive,
  uploadFileToDrive,
} from '../lib/googleDrive';
import { inspectPdfDocument } from '../lib/pdfProcessor';
import {
  formatFileSize,
  getModuleFile,
  saveModuleFile,
} from '../lib/pdfStore';
import {
  callAiV2,
  normalizeTocSections,
  type DetectTocResponse,
} from '../lib/aiClient';
import type { BankResource, ResourceSection, SubtesCode } from '../types/models';
import { AppleSheet } from '../components/AppleSheet';
import type { PendingResourceDrill } from './HomeView';

interface BankSoalViewProps {
  onStartResourceDrill: (req: PendingResourceDrill) => void;
}

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export const BankSoalView: React.FC<BankSoalViewProps> = ({ onStartResourceDrill }) => {
  const {
    mode,
    resources,
    driveAccessToken,
    connectGoogleDrive,
    getIdToken,
    addResource,
    updateResource,
    deleteResource,
  } = useApp();

  const [subtesFilter, setSubtesFilter] = useState<SubtesCode | 'ALL'>('ALL');

  // Upload / Edit Resource Modal state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subtes, setSubtes] = useState<SubtesCode | 'ALL'>('PK');
  const [externalUrl, setExternalUrl] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [detectedPageCount, setDetectedPageCount] = useState<number | undefined>(undefined);
  const [tocSampleText, setTocSampleText] = useState<string>('');
  const [sections, setSections] = useState<ResourceSection[]>([]);
  const [newSecLabel, setNewSecLabel] = useState('');
  const [newSecStart, setNewSecStart] = useState<number>(1);
  const [newSecEnd, setNewSecEnd] = useState<number>(5);
  const [inspecting, setInspecting] = useState(false);
  const [aiDetectingToc, setAiDetectingToc] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Built-in Viewer Modal
  const [viewerRes, setViewerRes] = useState<BankResource | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerMime, setViewerMime] = useState<string>('application/pdf');
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  // Quick Drill Picker from Card
  const [drillModalRes, setDrillModalRes] = useState<BankResource | null>(null);
  const [drillStart, setDrillStart] = useState(1);
  const [drillEnd, setDrillEnd] = useState(5);
  const [drillLabel, setDrillLabel] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    };
  }, [viewerUrl]);

  const filteredResources = useMemo(() => {
    if (subtesFilter === 'ALL') return resources;
    return resources.filter((r) => r.subtes === subtesFilter || r.subtes === 'ALL');
  }, [resources, subtesFilter]);

  const openAddSheet = () => {
    setEditingId(null);
    setTitle('');
    setSubtes(subtesFilter === 'ALL' ? 'PK' : subtesFilter);
    setExternalUrl('');
    setPendingFile(null);
    setDetectedPageCount(undefined);
    setTocSampleText('');
    setSections([]);
    setNewSecLabel('');
    setNewSecStart(1);
    setNewSecEnd(5);
    setUploadPct(null);
    setFormError(null);
    setSheetOpen(true);
  };

  const openEditSheet = (res: BankResource) => {
    setEditingId(res.id);
    setTitle(res.title);
    setSubtes(res.subtes);
    setExternalUrl(res.externalUrl || '');
    setPendingFile(null);
    setDetectedPageCount(res.pageCount);
    setTocSampleText('');
    setSections(res.sections || []);
    setNewSecLabel('');
    setNewSecStart(1);
    setNewSecEnd(Math.min(5, res.pageCount || 5));
    setUploadPct(null);
    setFormError(null);
    setSheetOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPendingFile(file);
    setFormError(null);
    if (!title.trim()) {
      const cleaned = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (cleaned) setTitle(cleaned);
    }

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      setInspecting(true);
      try {
        const info = await inspectPdfDocument(file);
        setDetectedPageCount(info.pageCount);
        setTocSampleText(info.tocSampleText);
        if (info.outlineSections.length > 0 && sections.length === 0) {
          setSections(info.outlineSections);
        }
        setNewSecEnd(Math.min(5, info.pageCount));
      } catch {
        // non-fatal; user can still save and set page ranges manually
      } finally {
        setInspecting(false);
      }
    }
  };

  const handleAiDetectToc = async () => {
    if (!tocSampleText) return;
    setAiDetectingToc(true);
    setFormError(null);
    try {
      const token = await getIdToken();
      const res = await callAiV2<DetectTocResponse>(
        {
          action: 'detect_toc',
          tocSampleText,
          pageCount: detectedPageCount || 100,
        },
        token
      );
      const norm = normalizeTocSections(res.sections, detectedPageCount || 500);
      if (norm.length === 0) {
        setFormError('Daftar isi tidak terdeteksi di 6 halaman awal. Tambahkan bab secara manual di bawah.');
      } else {
        setSections(norm);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal auto-deteksi bab.');
    } finally {
      setAiDetectingToc(false);
    }
  };

  const handleAddSection = () => {
    if (!newSecLabel.trim()) return;
    const s = Math.max(1, newSecStart);
    const e = Math.max(s, newSecEnd);
    setSections((prev) => [
      ...prev,
      { id: `sec_${Date.now()}`, label: newSecLabel.trim(), startPage: s, endPage: e },
    ]);
    setNewSecLabel('');
    setNewSecStart(e + 1);
    setNewSecEnd(e + 5);
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setFormError(null);

    try {
      const isImage = Boolean(pendingFile && pendingFile.type.startsWith('image/'));
      const urlClean = externalUrl.trim();
      const pastedDriveId = urlClean ? extractDriveFileIdFromUrl(urlClean) : null;

      if (editingId) {
        const existingRes = resources.find((r) => r.id === editingId);
        let extraPatch: Partial<BankResource> = {};
        if (pendingFile) {
          if (driveAccessToken) {
            const uploaded = await uploadFileToDrive(
              pendingFile,
              subtes,
              driveAccessToken,
              setUploadPct
            );
            extraPatch = {
              type: isImage ? 'image' : 'pdf',
              storage: 'google_drive',
              driveFileId: uploaded.driveFileId,
              driveWebLink: uploaded.driveWebLink,
              fileName: pendingFile.name,
              fileSizeKb: Math.max(1, Math.round(pendingFile.size / 1024)),
              pageCount: detectedPageCount,
            };
          } else {
            const saved = await saveModuleFile(editingId, pendingFile);
            extraPatch = {
              type: isImage ? 'image' : 'pdf',
              storage: 'local_indexeddb',
              fileName: saved.fileName,
              fileSizeKb: saved.sizeKb,
              pageCount: detectedPageCount,
            };
          }
        } else if (
          existingRes &&
          existingRes.subtes !== subtes &&
          existingRes.driveFileId &&
          driveAccessToken
        ) {
          // Move the actual file between subtes folders inside Faisal's 5 TB Google Drive too!
          try {
            await moveFileSubtesFolderInDrive(existingRes.driveFileId, subtes, driveAccessToken);
          } catch (moveErr) {
            console.warn('Drive folder move warning:', moveErr);
          }
        }

        await updateResource(editingId, {
          title: title.trim(),
          subtes,
          sections,
          ...(urlClean ? { externalUrl: urlClean, ...(pastedDriveId ? { driveFileId: pastedDriveId } : {}) } : {}),
          ...extraPatch,
        });
      } else {
        if (!pendingFile && !urlClean) {
          setFormError('Pilih file PDF/foto atau tempel link Google Drive dulu ya.');
          setSaving(false);
          return;
        }

        if (pendingFile && driveAccessToken) {
          // Upload directly from browser -> Faisal's 5 TB Google Drive!
          const uploaded = await uploadFileToDrive(
            pendingFile,
            subtes,
            driveAccessToken,
            setUploadPct
          );
          await addResource({
            title: title.trim(),
            subtes,
            type: isImage ? 'image' : 'pdf',
            storage: 'google_drive',
            driveFileId: uploaded.driveFileId,
            driveWebLink: uploaded.driveWebLink,
            fileName: pendingFile.name,
            fileSizeKb: Math.max(1, Math.round(pendingFile.size / 1024)),
            pageCount: detectedPageCount,
            sections,
          });
        } else if (pendingFile) {
          // Offline / Pre-Drive mode: save directly in IndexedDB
          const created = await addResource({
            title: title.trim(),
            subtes,
            type: isImage ? 'image' : 'pdf',
            storage: 'local_indexeddb',
            fileName: pendingFile.name,
            fileSizeKb: Math.max(1, Math.round(pendingFile.size / 1024)),
            pageCount: detectedPageCount,
            sections,
          });
          await saveModuleFile(created.id, pendingFile);
        } else {
          await addResource({
            title: title.trim(),
            subtes,
            type: 'pdf',
            storage: pastedDriveId ? 'google_drive' : 'external_link',
            driveFileId: pastedDriveId || undefined,
            driveWebLink: pastedDriveId ? urlClean : undefined,
            externalUrl: urlClean,
            pageCount: detectedPageCount,
            sections,
          });
        }
      }

      setSheetOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan file ke Bank Soal.');
    } finally {
      setSaving(false);
      setUploadPct(null);
    }
  };

  const closeViewer = () => {
    if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    setViewerUrl(null);
    setViewerRes(null);
    setViewerError(null);
  };

  const handleOpenResource = async (res: BankResource) => {
    setViewerError(null);

    // Pure external link (non-Drive file without local blob)
    if (res.storage === 'external_link' && res.externalUrl) {
      window.open(res.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setViewerRes(res);
    setViewerLoading(true);
    try {
      let blob: Blob | null = null;
      let mime = res.type === 'image' ? 'image/jpeg' : 'application/pdf';

      if (res.storage === 'local_indexeddb') {
        const rec = await getModuleFile(res.id);
        if (rec) {
          blob = rec.blob;
          mime = rec.mimeType;
        }
      }

      if (!blob && res.driveFileId) {
        let activeDriveToken = driveAccessToken;
        if (!activeDriveToken && mode === 'cloud') {
          activeDriveToken = await connectGoogleDrive();
        }
        if (res.driveWebLink && !activeDriveToken) {
          // Open native Google Drive preview link directly if Drive OAuth token not refreshed yet
          setViewerRes(null);
          setViewerLoading(false);
          window.open(res.driveWebLink, '_blank', 'noopener,noreferrer');
          return;
        }
        if (activeDriveToken) {
          blob = await downloadFileFromDrive(res.driveFileId, activeDriveToken);
          mime = blob.type || mime;
        }
      }

      if (!blob) {
        setViewerError(
          'File lokal tersimpan di perangkat tempat kamu upload. Hubungkan Google Drive 5 TB agar file otomatis terbuka di iPhone & Laptop!'
        );
        return;
      }

      const objUrl = URL.createObjectURL(blob);
      if (isIosDevice() && mime === 'application/pdf') {
        const tab = window.open(objUrl, '_blank', 'noopener,noreferrer');
        if (tab) {
          setViewerRes(null);
          window.setTimeout(() => URL.revokeObjectURL(objUrl), 10 * 60_000);
          return;
        }
      }

      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
      setViewerMime(mime);
      setViewerUrl(objUrl);
    } catch (err) {
      setViewerError(err instanceof Error ? err.message : 'Gagal membuka file.');
    } finally {
      setViewerLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Bank Soal 7 Subtes</h1>
          <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
            Simpan E-Book PDF besar &amp; foto soal rapi per subtes — siap dipanggil langsung lewat AI Prompt
          </p>
        </div>
        <button
          type="button"
          onClick={openAddSheet}
          className="apple-btn apple-btn--prominent !px-3.5 shrink-0"
        >
          <Plus size={18} />
          <span className="hidden sm:inline">Tambah Soal</span>
        </button>
      </header>

      {/* Google Drive 5 TB Sync Status Banner */}
      <div className="apple-card !p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {driveAccessToken ? (
            <Cloud size={20} style={{ color: 'var(--green)' }} className="shrink-0" />
          ) : (
            <HardDrive size={20} style={{ color: 'var(--accent)' }} className="shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[0.875rem] font-semibold">
              {driveAccessToken
                ? 'Google Drive Pro 5 TB Terhubung!'
                : mode === 'cloud'
                  ? 'Google Drive Belum Diberi Izin Sesi Ini'
                  : 'Penyimpanan Lokal Offline Aktif (Siap Konek Drive 5 TB)'}
            </div>
            <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
              {driveAccessToken
                ? 'Upload PDF ratusan MB langsung masuk folder "Faisal UTBK Bank Soal" (sinkron HP ↔ Laptop).'
                : 'PDF disimpan lokal dulu di perangkat ini. Setelah Firebase Auth aktif, file otomatis masuk Drive 5 TB!'}
            </div>
          </div>
        </div>
        {mode === 'cloud' && !driveAccessToken ? (
          <button
            type="button"
            onClick={() => connectGoogleDrive()}
            className="apple-btn apple-btn--tinted !min-h-[36px] !px-3 !text-[0.8125rem] shrink-0"
          >
            Hubungkan Drive 5 TB
          </button>
        ) : null}
      </div>

      {/* 7-Subtes Pill Filter Bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['ALL', ...SUBTES_LIST.map((s) => s.code)] as Array<SubtesCode | 'ALL'>).map((code) => {
          const active = subtesFilter === code;
          const count =
            code === 'ALL'
              ? resources.length
              : resources.filter((r) => r.subtes === code || r.subtes === 'ALL').length;
          return (
            <button
              key={code}
              type="button"
              onClick={() => setSubtesFilter(code)}
              className="min-h-[40px] px-3.5 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer shrink-0 flex items-center gap-1.5"
              style={{
                background: active ? 'var(--accent-fill)' : '#ffffff',
                color: active ? '#ffffff' : 'var(--label)',
                boxShadow: active ? '0 2px 8px rgba(0,110,230,0.22)' : '0 1px 3px rgba(15,23,42,0.05)',
              }}
            >
              <span>{code === 'ALL' ? 'Semua' : code}</span>
              <span className="opacity-75 text-[0.75rem]">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Resource List */}
      {filteredResources.length === 0 ? (
        <div className="apple-card text-center py-9 space-y-3">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}
          >
            <FolderOpen size={24} />
          </div>
          <p className="font-semibold text-[1.0625rem] m-0">
            Folder {subtesFilter === 'ALL' ? 'Bank Soal' : subtesFilter} masih kosong
          </p>
          <p className="text-[0.875rem] m-0 max-w-md mx-auto" style={{ color: 'var(--label-2)' }}>
            Upload <strong>E-Book PDF</strong> (mis. Modul ALTO) atau <strong>Foto Soal</strong> di sini, tandai daftar babnya (mis. <code>PK 4: hal 35–40</code>), lalu tinggal panggil lewat AI Prompt di halaman Home!
          </p>
          <div className="pt-1">
            <button type="button" onClick={openAddSheet} className="apple-btn apple-btn--prominent">
              <Plus size={18} />
              <span>Upload E-Book PDF / Foto Pertama</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredResources.map((res) => {
            const subMeta = res.subtes === 'ALL' ? null : SUBTES_MAP[res.subtes];
            return (
              <div key={res.id} className="apple-card space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-[0.75rem] font-bold px-2.5 py-0.5 rounded-full"
                        style={{
                          background: subMeta ? subMeta.pastelBg : '#e8f2ff',
                          color: subMeta ? subMeta.textColor : 'var(--accent-text)',
                        }}
                      >
                        {res.subtes === 'ALL' ? '7 Subtes' : res.subtes}
                      </span>
                      <span
                        className="text-[0.7rem] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                        style={{ background: 'var(--fill-2)', color: 'var(--label-2)' }}
                      >
                        {res.type === 'image' ? <ImageIcon size={11} /> : <FileText size={11} />}
                        {res.type === 'image' ? 'Foto' : 'PDF'}
                        {res.pageCount ? ` · ${res.pageCount} hal` : ''}
                        {res.fileSizeKb ? ` · ${formatFileSize(res.fileSizeKb)}` : ''}
                      </span>
                      {res.storage === 'google_drive' ? (
                        <span
                          className="text-[0.7rem] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: '#e7f9ec', color: 'var(--green-text)' }}
                        >
                          Drive 5 TB
                        </span>
                      ) : null}
                    </div>
                    <h2 className="text-[1.03125rem] font-bold m-0 mt-1.5 break-words">{res.title}</h2>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSheet(res)}
                      aria-label={`Edit ${res.title}`}
                      className="border-0 bg-transparent p-2 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteResource(res.id)}
                      aria-label={`Hapus ${res.title}`}
                      className="border-0 bg-transparent p-2 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                {/* Indexed Sections Pills (Tap any section to jump directly into Phase 1 Drill!) */}
                {res.sections.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="text-[0.75rem] font-semibold" style={{ color: 'var(--label-2)' }}>
                      Bagian / Bab Terindeks (Tap langsung untuk Drill Fase 1):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {res.sections.map((sec) => (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() =>
                            onStartResourceDrill({
                              resource: res,
                              startPage: sec.startPage,
                              endPage: sec.endPage,
                              sectionLabel: sec.label,
                              count: 10,
                            })
                          }
                          className="min-h-[32px] px-3 rounded-full border-0 cursor-pointer text-[0.75rem] font-semibold inline-flex items-center gap-1"
                          style={{ background: '#e8f2ff', color: 'var(--accent-text)' }}
                        >
                          <Zap size={12} />
                          <span>
                            {sec.label} (hal {sec.startPage}–{sec.endPage})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (res.type === 'image') {
                        onStartResourceDrill({
                          resource: res,
                          startPage: 1,
                          endPage: 1,
                          sectionLabel: res.title,
                          count: 5,
                        });
                      } else {
                        setDrillModalRes(res);
                        setDrillStart(res.sections[0]?.startPage ?? 1);
                        setDrillEnd(res.sections[0]?.endPage ?? Math.min(5, res.pageCount || 5));
                        setDrillLabel(res.sections[0]?.label ?? '');
                      }
                    }}
                    className="apple-btn apple-btn--prominent !min-h-[38px] !px-3.5 !text-[0.8125rem]"
                  >
                    <Zap size={15} />
                    <span>Drill AI Fase 1</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenResource(res)}
                    className="apple-btn apple-btn--tinted !min-h-[38px] !px-3.5 !text-[0.8125rem]"
                  >
                    {res.storage === 'external_link' ? <Link2 size={15} /> : <FileText size={15} />}
                    <span>{res.type === 'image' ? 'Lihat Foto' : 'Baca PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditSheet(res)}
                    className="apple-btn apple-btn--tinted !min-h-[38px] !px-3 !text-[0.8125rem]"
                  >
                    <BookMarked size={15} />
                    <span>Atur Bab ({res.sections.length})</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* ADD / EDIT E-BOOK & SECTION INDEXER SHEET                         */}
      {/* ================================================================= */}
      <AppleSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingId ? 'Edit E-Book & Daftar Bab' : 'Tambah E-Book / Foto Soal'}
        subtitle="Upload PDF besar (auto-slice per halaman) atau foto soal ke 7 subtes"
      >
        <form onSubmit={handleSaveResource} className="space-y-3.5">
          {/* File Upload Zone */}
          <div
            className="rounded-[14px] p-3.5 space-y-2.5"
            style={{ background: '#f1f6ff', border: '1px dashed rgba(0, 110, 230, 0.35)' }}
          >
            <div className="text-[0.8125rem] font-semibold" style={{ color: 'var(--accent-text)' }}>
              File PDF E-Book / Foto Soal {driveAccessToken ? '(Upload ke Drive 5 TB)' : '(Simpan Lokal)'}
            </div>
            {pendingFile ? (
              <div className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 bg-white">
                <div className="min-w-0">
                  <div className="text-[0.875rem] font-semibold truncate">{pendingFile.name}</div>
                  <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                    {formatFileSize(Math.max(1, Math.round(pendingFile.size / 1024)))}
                    {inspecting
                      ? ' · Membaca struktur halaman...'
                      : detectedPageCount
                        ? ` · ${detectedPageCount} halaman terdeteksi`
                        : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFile(null)}
                  className="border-0 bg-transparent p-1.5 cursor-pointer"
                  style={{ color: 'var(--red-text)' }}
                >
                  <X size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="apple-btn apple-btn--tinted w-full !bg-white"
              >
                <Upload size={17} className="shrink-0" />
                <span>Pilih File PDF / Foto Soal</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf,image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="br-title" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Nama E-Book / Paket
              </label>
              <input
                id="br-title"
                type="text"
                placeholder="mis. E-Book ALTO PK 2027"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="apple-field"
                required
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="br-sub" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Folder Subtes
              </label>
              <select
                id="br-sub"
                value={subtes}
                onChange={(e) => setSubtes(e.target.value as SubtesCode | 'ALL')}
                className="apple-field"
              >
                {SUBTES_LIST.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.shortName}
                  </option>
                ))}
                <option value="ALL">Campuran (7 Subtes)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="br-url" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Link Google Drive / Online (Opsional jika tidak upload langsung)
            </label>
            <input
              id="br-url"
              type="url"
              inputMode="url"
              placeholder="https://drive.google.com/file/d/..."
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              className="apple-field"
            />
          </div>

          {/* SMART CHAPTER INDEXER (FOR PROMPTING "BUKA BAGIAN PK 4"!) */}
          <div className="rounded-[14px] p-3.5 space-y-2.5" style={{ background: 'var(--fill-2)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[0.8125rem] font-bold">
                Daftar Bab / Bagian (agar AI bisa buka &quot;PK 4&quot;)
              </div>
              {tocSampleText ? (
                <button
                  type="button"
                  disabled={aiDetectingToc}
                  onClick={handleAiDetectToc}
                  className="apple-btn apple-btn--tinted !bg-white !min-h-[32px] !px-2.5 !text-[0.75rem]"
                >
                  {aiDetectingToc ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>Auto-Deteksi AI</span>
                </button>
              ) : null}
            </div>

            {sections.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {sections.map((sec) => (
                  <span
                    key={sec.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[0.75rem] font-semibold bg-white"
                  >
                    <span>
                      {sec.label} (hal {sec.startPage}–{sec.endPage})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSections((prev) => prev.filter((x) => x.id !== sec.id))}
                      className="border-0 bg-transparent p-0 cursor-pointer"
                      style={{ color: 'var(--red-text)' }}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-6 min-w-0">
                <label htmlFor="sec-l" className="block text-[0.7rem] font-medium mb-0.5" style={{ color: 'var(--label-2)' }}>
                  Nama Bagian
                </label>
                <input
                  id="sec-l"
                  type="text"
                  placeholder="mis. PK 4"
                  value={newSecLabel}
                  onChange={(e) => setNewSecLabel(e.target.value)}
                  className="apple-field !min-h-[38px] !py-1.5 !text-[0.875rem] !bg-white"
                />
              </div>
              <div className="col-span-2 min-w-0">
                <label htmlFor="sec-s" className="block text-[0.7rem] font-medium mb-0.5" style={{ color: 'var(--label-2)' }}>
                  Hal
                </label>
                <input
                  id="sec-s"
                  type="number"
                  min={1}
                  value={newSecStart}
                  onChange={(e) => setNewSecStart(Math.max(1, Number(e.target.value) || 1))}
                  className="apple-field !min-h-[38px] !py-1.5 !px-2 text-center !text-[0.875rem] !bg-white"
                />
              </div>
              <div className="col-span-2 min-w-0">
                <label htmlFor="sec-e" className="block text-[0.7rem] font-medium mb-0.5" style={{ color: 'var(--label-2)' }}>
                  s/d
                </label>
                <input
                  id="sec-e"
                  type="number"
                  min={newSecStart}
                  value={newSecEnd}
                  onChange={(e) => setNewSecEnd(Math.max(newSecStart, Number(e.target.value) || newSecStart))}
                  className="apple-field !min-h-[38px] !py-1.5 !px-2 text-center !text-[0.875rem] !bg-white"
                />
              </div>
              <div className="col-span-2">
                <button
                  type="button"
                  onClick={handleAddSection}
                  className="apple-btn apple-btn--tinted !bg-white w-full !min-h-[38px] !px-0"
                  aria-label="Tambah bab"
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          </div>

          {uploadPct !== null ? (
            <div className="space-y-1">
              <div className="flex justify-between text-[0.75rem] font-semibold">
                <span>Mengunggah ke Google Drive 5 TB...</span>
                <span>{uploadPct}%</span>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--fill-2)' }}>
                <div className="h-full rounded-full" style={{ width: `${uploadPct}%`, background: 'var(--accent)' }} />
              </div>
            </div>
          ) : null}

          {formError ? (
            <div
              className="rounded-[12px] p-3 text-[0.8125rem] flex items-start gap-2"
              style={{ background: '#ffeceb', color: 'var(--red-text)' }}
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setSheetOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" disabled={saving || inspecting} className="apple-btn apple-btn--prominent flex-[2]">
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan ke Bank Soal'}
            </button>
          </div>
        </form>
      </AppleSheet>

      {/* QUICK PAGE SLICE PICKER TO LAUNCH PHASE 1 DRILL */}
      <AppleSheet
        open={Boolean(drillModalRes)}
        onClose={() => setDrillModalRes(null)}
        title={`Drill Fase 1 · ${drillModalRes?.title || ''}`}
        subtitle="Pilih halaman bab yang ingin dibaca Gemini Vision (maks 5 hal per sesi)"
      >
        {drillModalRes ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = drillModalRes;
              setDrillModalRes(null);
              onStartResourceDrill({
                resource: target,
                startPage: drillStart,
                endPage: drillEnd,
                sectionLabel: drillLabel || `Hal ${drillStart}–${drillEnd}`,
                count: 10,
              });
            }}
            className="space-y-3.5"
          >
            {drillModalRes.sections.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {drillModalRes.sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setDrillStart(s.startPage);
                      setDrillEnd(s.endPage);
                      setDrillLabel(s.label);
                    }}
                    className="min-h-[34px] px-3 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer"
                    style={{
                      background: drillLabel === s.label ? 'var(--accent-fill)' : 'var(--fill-2)',
                      color: drillLabel === s.label ? '#ffffff' : 'var(--label)',
                    }}
                  >
                    {s.label} (hal {s.startPage}–{s.endPage})
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="dr-s" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Dari Halaman
                </label>
                <input
                  id="dr-s"
                  type="number"
                  min={1}
                  max={drillModalRes.pageCount || 2000}
                  value={drillStart}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 1);
                    setDrillStart(v);
                    if (drillEnd < v) setDrillEnd(v);
                  }}
                  className="apple-field font-semibold text-center"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="dr-e" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Sampai Halaman
                </label>
                <input
                  id="dr-e"
                  type="number"
                  min={drillStart}
                  max={drillModalRes.pageCount || 2000}
                  value={drillEnd}
                  onChange={(e) => setDrillEnd(Math.max(drillStart, Number(e.target.value) || drillStart))}
                  className="apple-field font-semibold text-center"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button type="button" onClick={() => setDrillModalRes(null)} className="apple-btn apple-btn--tinted flex-1">
                Batal
              </button>
              <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
                <Zap size={17} />
                <span>Generate Varian 1 (Maks 10 Soal)</span>
              </button>
            </div>
          </form>
        ) : null}
      </AppleSheet>

      {/* BUILT-IN PDF / IMAGE VIEWER */}
      <AppleSheet
        open={Boolean(viewerRes)}
        onClose={closeViewer}
        wide
        title={viewerRes?.title || 'Baca E-Modul'}
        subtitle={viewerRes?.fileName}
      >
        {viewerLoading ? (
          <div className="py-12 text-center space-y-2">
            <Loader2 size={24} className="animate-spin mx-auto" style={{ color: 'var(--accent)' }} />
            <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
              Memuat dokumen...
            </p>
          </div>
        ) : viewerError ? (
          <div className="space-y-3 py-2">
            <div className="rounded-[12px] p-3.5 text-[0.875rem]" style={{ background: '#fff3e2', color: 'var(--orange-text)' }}>
              {viewerError}
            </div>
            {viewerRes?.driveWebLink ? (
              <a
                href={viewerRes.driveWebLink}
                target="_blank"
                rel="noopener noreferrer"
                className="apple-btn apple-btn--prominent no-underline w-full"
              >
                <ExternalLink size={16} />
                <span>Buka di Google Drive</span>
              </a>
            ) : null}
          </div>
        ) : viewerUrl ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <a
                href={viewerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="apple-btn apple-btn--tinted !min-h-[36px] !px-3.5 !text-[0.8125rem] no-underline"
              >
                <ExternalLink size={15} />
                <span>Buka Layar Penuh</span>
              </a>
            </div>
            {viewerMime.startsWith('image/') ? (
              <img
                src={viewerUrl}
                alt={viewerRes?.title || 'Soal'}
                className="w-full max-h-[68dvh] object-contain rounded-[14px]"
                style={{ background: 'var(--fill-2)' }}
              />
            ) : (
              <iframe
                src={viewerUrl}
                title={viewerRes?.title || 'PDF'}
                className="w-full h-[68dvh] rounded-[14px] border-0"
                style={{ background: 'var(--fill-2)' }}
              />
            )}
          </div>
        ) : null}
      </AppleSheet>
    </div>
  );
};
