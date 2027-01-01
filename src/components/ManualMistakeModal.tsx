import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, ClipboardPaste, Loader2, Sparkles, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBTES_LIST } from '../data/subtes';
import { compressQuestionImage } from '../lib/imageUtils';
import { callAiV2, type AnalyzeMistakeResponse } from '../lib/aiClient';
import type { MistakeSource, SubtesCode } from '../types/models';
import { AppleSheet } from './AppleSheet';

interface ManualMistakeModalProps {
  open: boolean;
  onClose: () => void;
  defaultSource?: MistakeSource;
  defaultSourceLabel?: string;
}

export const ManualMistakeModal: React.FC<ManualMistakeModalProps> = ({
  open,
  onClose,
  defaultSource = 'manual_external',
  defaultSourceLabel = 'Drill Luar Web / Buku / ALTO',
}) => {
  const { getIdToken, addManualMistake } = useApp();

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [mistakeText, setMistakeText] = useState('');
  const [sourceLabel, setSourceLabel] = useState(defaultSourceLabel);
  const [hintSubtes, setHintSubtes] = useState<SubtesCode | ''>('');
  const [userNote, setUserNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSourceLabel(defaultSourceLabel);
    const onPaste = async (e: ClipboardEvent) => {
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
              setError(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Gagal membaca screenshot.');
            }
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, defaultSourceLabel]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const comp = await compressQuestionImage(file);
      setImagePreview(comp.previewUrl);
      setImageBase64(comp.base64);
      setImageMime(comp.mimeType);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca gambar.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageBase64 && !mistakeText.trim()) {
      setError('Foto soal atau tempel teks soal yang salah dulu ya.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const analyzed = await callAiV2<AnalyzeMistakeResponse>(
        {
          action: 'analyze_mistake',
          imageBase64: imageBase64 || undefined,
          imageMimeType: imageBase64 ? imageMime : undefined,
          mistakeText: mistakeText.trim() || undefined,
          hintSubtes: hintSubtes || undefined,
        },
        token
      );

      await addManualMistake({
        subtes: analyzed.subtes,
        topicName: analyzed.topicName,
        source: defaultSource,
        sourceLabel: sourceLabel.trim() || defaultSourceLabel,
        questionMarkdown: analyzed.questionMarkdown,
        coreConceptMd: analyzed.coreConceptMd,
        correctAnswerNote: analyzed.correctAnswerNote,
        userNote: userNote.trim(),
      });

      setImagePreview(null);
      setImageBase64(null);
      setMistakeText('');
      setUserNote('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis soal salah.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppleSheet
      open={open}
      onClose={onClose}
      title="Input Soal Salah (Luar Web)"
      subtitle="Foto / Ctrl+V screenshot soal dari Tryout, ALTO, atau buku — AI otomatis baca & masukkan ke Radar Kelemahan"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div
          className="rounded-[14px] p-3.5 text-center space-y-2.5"
          style={{ background: '#f1f6ff', border: '1px dashed rgba(0,110,230,0.35)' }}
        >
          {imagePreview ? (
            <div className="space-y-2">
              <img
                src={imagePreview}
                alt="Pratinjau soal salah"
                className="max-h-48 mx-auto rounded-[10px] object-contain"
              />
              <button
                type="button"
                onClick={() => {
                  setImagePreview(null);
                  setImageBase64(null);
                }}
                className="border-0 bg-transparent cursor-pointer text-[0.8125rem] font-semibold"
                style={{ color: 'var(--red-text)' }}
              >
                Hapus Foto
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="apple-btn apple-btn--tinted !bg-white !min-h-[40px]"
                >
                  <Camera size={16} />
                  <span>Foto Kamera</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="apple-btn apple-btn--tinted !bg-white !min-h-[40px]"
                >
                  <Upload size={16} />
                  <span>Pilih Gambar</span>
                </button>
              </div>
              <p className="text-[0.75rem] m-0 flex items-center justify-center gap-1" style={{ color: 'var(--label-2)' }}>
                <ClipboardPaste size={13} />
                <span>Atau langsung tekan Ctrl+V screenshot di laptop</span>
              </p>
            </>
          )}
          <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleImagePick} className="hidden" />
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />
        </div>

        <div>
          <label htmlFor="mm-text" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
            Teks Soal (Opsional jika sudah foto)
          </label>
          <textarea
            id="mm-text"
            rows={3}
            placeholder="Tempel teks soal di sini..."
            value={mistakeText}
            onChange={(e) => setMistakeText(e.target.value)}
            className="apple-field !py-2.5"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="mm-sub" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Subtes (Auto-Detect)
            </label>
            <select
              id="mm-sub"
              value={hintSubtes}
              onChange={(e) => setHintSubtes(e.target.value as SubtesCode | '')}
              className="apple-field"
            >
              <option value="">Deteksi otomatis AI</option>
              {SUBTES_LIST.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.shortName}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="mm-src" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Sumber Soal
            </label>
            <input
              id="mm-src"
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              className="apple-field"
            />
          </div>
        </div>

        <div>
          <label htmlFor="mm-note" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
            Kenapa Tadi Salah? (Opsional)
          </label>
          <input
            id="mm-note"
            type="text"
            placeholder="mis. ketuker rumus permutasi dan kombinasi"
            value={userNote}
            onChange={(e) => setUserNote(e.target.value)}
            className="apple-field"
          />
        </div>

        {error ? (
          <div
            className="rounded-[12px] p-3 text-[0.8125rem] flex items-start gap-2"
            style={{ background: '#ffeceb', color: 'var(--red-text)' }}
          >
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="apple-btn apple-btn--tinted flex-1">
            Batal
          </button>
          <button type="submit" disabled={loading} className="apple-btn apple-btn--prominent flex-[2]">
            {loading ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
            <span>{loading ? 'AI Menganalisis...' : 'Simpan ke Radar Kelemahan'}</span>
          </button>
        </div>
      </form>
    </AppleSheet>
  );
};
