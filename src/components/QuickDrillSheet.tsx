import React, { useEffect, useState } from 'react';
import { AppleSheet } from './AppleSheet';
import { SUBTES_LIST } from '../data/syllabusSeed';
import { useApp } from '../context/AppContext';
import type { SubtesCode } from '../types/models';

interface QuickDrillSheetProps {
  open: boolean;
  onClose: () => void;
  defaultDuration?: number;
}

export const QuickDrillSheet: React.FC<QuickDrillSheetProps> = ({
  open,
  onClose,
  defaultDuration = 40,
}) => {
  const { books, profile, logDrillSession } = useApp();
  const activeBooks = books.filter((b) => b.status === 'active');

  const [subtes, setSubtes] = useState<SubtesCode>('PM');
  const [totalSoal, setTotalSoal] = useState<number>(20);
  const [correctSoal, setCorrectSoal] = useState<number>(15);
  const [durationMinutes, setDurationMinutes] = useState<number>(defaultDuration);
  const [bookId, setBookId] = useState<string>(activeBooks[0]?.id ?? '');
  const [topicName, setTopicName] = useState<string>('');
  const [source, setSource] = useState<string>('Modul ALTO / Buku');
  const [saving, setSaving] = useState(false);

  // Keep selected book synchronized whenever user adds/deletes books in Library
  useEffect(() => {
    if (!open) return;
    if (bookId && !activeBooks.some((b) => b.id === bookId)) {
      setBookId(activeBooks[0]?.id ?? '');
    } else if (!bookId && activeBooks.length > 0) {
      setBookId(activeBooks[0].id);
    }
  }, [open, activeBooks, bookId]);

  const previewReward = totalSoal * profile.rewardMinutesPerSoal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalSoal < 1) return;
    setSaving(true);
    try {
      await logDrillSession({
        subtes,
        topicName: topicName.trim() || `Drill ${subtes}`,
        bookId: bookId || undefined,
        source,
        totalSoal,
        correctSoal: Math.min(correctSoal, totalSoal),
        durationMinutes,
        fromAiLadder: false,
      });
      setTopicName('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppleSheet
      open={open}
      onClose={onClose}
      title="Catat Sesi Drill"
      subtitle={`Otomatis menambah progres harian, buku terpilih, dan +${previewReward} mnt Reward Wallet`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[0.8125rem] font-medium mb-2" style={{ color: 'var(--label-2)' }}>
            SUBTES UTBK
          </label>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
            {SUBTES_LIST.map((s) => {
              const active = subtes === s.code;
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => setSubtes(s.code)}
                  className="min-h-[40px] rounded-[11px] border-0 font-semibold text-[0.875rem] cursor-pointer transition-colors"
                  style={{
                    background: active ? 'var(--accent-fill)' : 'var(--fill-2)',
                    color: active ? '#ffffff' : 'var(--label)',
                  }}
                >
                  {s.code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="min-w-0">
            <label htmlFor="qd-total" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Total Soal
            </label>
            <input
              id="qd-total"
              type="number"
              min={1}
              max={200}
              value={totalSoal}
              onChange={(e) => {
                const v = Math.max(1, Number(e.target.value) || 0);
                setTotalSoal(v);
                if (correctSoal > v) setCorrectSoal(v);
              }}
              className="apple-field text-center font-semibold"
              required
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="qd-correct" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Benar
            </label>
            <input
              id="qd-correct"
              type="number"
              min={0}
              max={totalSoal}
              value={correctSoal}
              onChange={(e) => setCorrectSoal(Math.max(0, Math.min(totalSoal, Number(e.target.value) || 0)))}
              className="apple-field text-center font-semibold"
              required
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="qd-dur" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Durasi (mnt)
            </label>
            <input
              id="qd-dur"
              type="number"
              min={1}
              max={300}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Math.max(1, Number(e.target.value) || 1))}
              className="apple-field text-center font-semibold"
              required
            />
          </div>
        </div>

        <div className="flex gap-2">
          {[10, 20, 30, 50].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setTotalSoal(preset);
                setCorrectSoal(Math.round(preset * 0.75));
              }}
              className="flex-1 min-h-[36px] rounded-[10px] border-0 text-[0.8125rem] font-medium cursor-pointer"
              style={{ background: 'var(--fill-2)', color: 'var(--accent-text)' }}
            >
              {preset} soal
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="qd-book" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
            Sinkron ke Buku / E-Modul (Dual-Track)
          </label>
          <select
            id="qd-book"
            value={bookId}
            onChange={(e) => setBookId(e.target.value)}
            className="apple-field"
          >
            <option value="">Tidak ditautkan ke buku tertentu</option>
            {activeBooks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title} ({b.completedUnits}/{b.totalUnits} {b.unitType})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="qd-topic" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Bab / Topik
            </label>
            <input
              id="qd-topic"
              type="text"
              placeholder="mis. Permutasi & Kombinasi"
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              className="apple-field"
            />
          </div>
          <div>
            <label htmlFor="qd-src" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Sumber
            </label>
            <input
              id="qd-src"
              type="text"
              placeholder="ALTO / Wangsite / Tryout"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="apple-field"
            />
          </div>
        </div>

        <div className="pt-1 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn--tinted flex-1"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="apple-btn apple-btn--prominent flex-[2]"
          >
            {saving ? 'Menyimpan...' : `Simpan (+${previewReward} mnt)`}
          </button>
        </div>
      </form>
    </AppleSheet>
  );
};
