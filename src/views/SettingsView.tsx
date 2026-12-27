import React, { useState } from 'react';
import { Cloud, CloudOff, Download, KeyRound, LogIn, LogOut, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isFirebaseConfigured } from '../lib/firebase';
import { getLocalGeminiKey, setLocalGeminiKey } from '../lib/aiClient';

export const SettingsView: React.FC = () => {
  const {
    mode,
    user,
    profile,
    updateProfile,
    signInGoogle,
    signOutUser,
    exportBackupJson,
  } = useApp();

  const [targetPtn, setTargetPtn] = useState(profile.targetPtn);
  const [targetScore, setTargetScore] = useState(profile.targetScore);
  const [targetFinishDate, setTargetFinishDate] = useState(profile.targetFinishDate);
  const [utbkDate, setUtbkDate] = useState(profile.utbkDate);
  const [sleepCutoff, setSleepCutoff] = useState(profile.sleepCutoff);

  const [minsPerSoal, setMinsPerSoal] = useState(profile.rewardMinutesPerSoal);
  const [milestoneSoal, setMilestoneSoal] = useState(profile.milestoneSoal);
  const [milestoneBonus, setMilestoneBonus] = useState(profile.milestoneBonusMinutes);
  const [workoutBonus, setWorkoutBonus] = useState(profile.workoutBonusMinutes);
  const [readingBonus, setReadingBonus] = useState(profile.readingBonusMinutes);

  const [quotaBimbel, setQuotaBimbel] = useState(profile.dayModeDefaults.pkl_bimbel);
  const [quotaRegular, setQuotaRegular] = useState(profile.dayModeDefaults.pkl_regular);
  const [quotaFree, setQuotaFree] = useState(profile.dayModeDefaults.full_free);
  const [quotaLow, setQuotaLow] = useState(profile.dayModeDefaults.low_energy);

  const [localGeminiKey, setLocalGeminiKeyInput] = useState(() => getLocalGeminiKey());
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      targetPtn: targetPtn.trim() || 'PTN Impian 2027',
      targetScore: Math.max(400, Math.min(1000, targetScore)),
      targetFinishDate,
      utbkDate,
      sleepCutoff,
      rewardMinutesPerSoal: Math.max(1, Math.min(15, minsPerSoal)),
      milestoneSoal: Math.max(5, Math.min(100, milestoneSoal)),
      milestoneBonusMinutes: Math.max(0, Math.min(180, milestoneBonus)),
      workoutBonusMinutes: Math.max(0, Math.min(60, workoutBonus)),
      readingBonusMinutes: Math.max(0, Math.min(60, readingBonus)),
      dayModeDefaults: {
        ...profile.dayModeDefaults,
        pkl_bimbel: Math.max(10, quotaBimbel),
        pkl_regular: Math.max(10, quotaRegular),
        full_free: Math.max(10, quotaFree),
        low_energy: Math.max(5, quotaLow),
      },
    });
    setLocalGeminiKey(localGeminiKey);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `faisal-productivity-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const preview20SoalMins = milestoneSoal * minsPerSoal + milestoneBonus;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Settings</h1>
          <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
            Kustomisasi target UTBK, rate reward hiburan, dan jam cut-off begadang
          </p>
        </div>
        <button type="submit" className="apple-btn apple-btn--prominent !px-4">
          <Save size={17} />
          <span>{savedNotice ? 'Tersimpan!' : 'Simpan'}</span>
        </button>
      </header>

      {/* Account & Sync Status */}
      <section>
        <div className="apple-section-label">Sinkronisasi Cloud (iPhone ↔ Laptop)</div>
        <div className="apple-list">
          <div className="apple-list-row">
            <div className="flex items-center gap-3 min-w-0">
              {mode === 'cloud' ? (
                <Cloud size={20} style={{ color: 'var(--green)' }} />
              ) : (
                <CloudOff size={20} style={{ color: 'var(--orange)' }} />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-[0.9375rem]">
                  {mode === 'cloud' ? `Tersambung: ${user?.email}` : 'Mode Lokal (Browser Storage)'}
                </div>
                <div className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                  {mode === 'cloud'
                    ? 'Firestore Spark Real-Time Sync aktif.'
                    : isFirebaseConfigured
                      ? 'Login Google untuk sinkronisasi otomatis ke iPhone.'
                      : 'Isi .env Firebase & deploy ke Vercel untuk sync lintas perangkat.'}
                </div>
              </div>
            </div>
            {isFirebaseConfigured ? (
              mode === 'cloud' ? (
                <button type="button" onClick={signOutUser} className="apple-btn apple-btn--tinted !min-h-[36px] !px-3">
                  <LogOut size={15} />
                  <span>Keluar</span>
                </button>
              ) : (
                <button type="button" onClick={signInGoogle} className="apple-btn apple-btn--prominent !min-h-[36px] !px-3">
                  <LogIn size={15} />
                  <span>Masuk</span>
                </button>
              )
            ) : null}
          </div>
        </div>
      </section>

      {/* Local Dev Gemini Key (Super easy to find right near the top!) */}
      <section>
        <div className="apple-section-label">🔑 Gemini API Key (Untuk Tes AI di Lokal / Tanpa Server)</div>
        <div className="apple-card space-y-2.5">
          <div className="flex items-start gap-2 text-[0.875rem]" style={{ color: 'var(--label-2)' }}>
            <KeyRound size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--accent-text)' }} />
            <span>
              Tempel Gemini API Key dari <strong>Google AI Studio</strong> di sini lalu klik tombol <strong>Simpan</strong> di kanan atas untuk langsung pakai AI 4-Level Mastery Ladder. Saat hosting di Vercel, key disimpan lebih aman di <strong>Vercel Environment Variables (<code>GEMINI_API_KEY</code>)</strong>.
            </span>
          </div>
          <input
            type="password"
            placeholder="AIzaSy... (tempel Gemini API Key di sini lalu klik Simpan)"
            value={localGeminiKey}
            onChange={(e) => setLocalGeminiKeyInput(e.target.value)}
            className="apple-field"
          />
          {localGeminiKey.trim() ? (
            <div className="text-[0.8125rem] font-semibold" style={{ color: 'var(--green-text)' }}>
              ✓ Gemini API Key lokal terdeteksi — siap dipakai di tab Drill!
            </div>
          ) : null}
        </div>
      </section>

      {/* Target UTBK & Pola Begadang */}
      <section>
        <div className="apple-section-label">Target UTBK &amp; Jam Tidur</div>
        <div className="apple-card space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-ptn" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Target PTN &amp; Jurusan
              </label>
              <input
                id="st-ptn"
                type="text"
                value={targetPtn}
                onChange={(e) => setTargetPtn(e.target.value)}
                className="apple-field"
              />
            </div>
            <div>
              <label htmlFor="st-score" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Target Skor UTBK
              </label>
              <input
                id="st-score"
                type="number"
                value={targetScore}
                onChange={(e) => setTargetScore(Number(e.target.value) || 700)}
                className="apple-field font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="st-feb" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Target Tamat Buku/Materi
              </label>
              <input
                id="st-feb"
                type="date"
                value={targetFinishDate}
                onChange={(e) => setTargetFinishDate(e.target.value)}
                className="apple-field"
              />
            </div>
            <div>
              <label htmlFor="st-utbk" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Tanggal Perkiraan UTBK
              </label>
              <input
                id="st-utbk"
                type="date"
                value={utbkDate}
                onChange={(e) => setUtbkDate(e.target.value)}
                className="apple-field"
              />
            </div>
            <div>
              <label htmlFor="st-sleep" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Soft Cut-Off Begadang (WIB)
              </label>
              <input
                id="st-sleep"
                type="time"
                value={sleepCutoff}
                onChange={(e) => setSleepCutoff(e.target.value)}
                className="apple-field font-semibold"
              />
            </div>
          </div>
          <p className="text-[0.8125rem] m-0" style={{ color: 'var(--label-2)' }}>
            Hari logis otomatis berganti jam <strong>04:00 WIB</strong>, sehingga belajar jam 23:00–01:00 tetap dihitung pada hari yang sama.
          </p>
        </div>
      </section>

      {/* Reward Economy Rates */}
      <section>
        <div className="apple-section-label">Ekonomi Reward Hiburan</div>
        <div className="apple-card space-y-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="rw-soal" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Menit / 1 Soal
              </label>
              <input
                id="rw-soal"
                type="number"
                step="0.5"
                min={1}
                max={15}
                value={minsPerSoal}
                onChange={(e) => setMinsPerSoal(Number(e.target.value) || 3)}
                className="apple-field font-semibold"
              />
            </div>
            <div>
              <label htmlFor="rw-ms" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Milestone (Soal)
              </label>
              <input
                id="rw-ms"
                type="number"
                min={5}
                max={100}
                value={milestoneSoal}
                onChange={(e) => setMilestoneSoal(Number(e.target.value) || 20)}
                className="apple-field font-semibold"
              />
            </div>
            <div>
              <label htmlFor="rw-mb" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Bonus Milestone (Mnt)
              </label>
              <input
                id="rw-mb"
                type="number"
                min={0}
                max={180}
                value={milestoneBonus}
                onChange={(e) => setMilestoneBonus(Number(e.target.value) || 0)}
                className="apple-field font-semibold"
              />
            </div>
            <div>
              <label htmlFor="rw-wo" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Bonus Workout (Mnt)
              </label>
              <input
                id="rw-wo"
                type="number"
                min={0}
                max={60}
                value={workoutBonus}
                onChange={(e) => setWorkoutBonus(Number(e.target.value) || 0)}
                className="apple-field font-semibold"
              />
            </div>
            <div>
              <label htmlFor="rw-rd" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Bonus Baca Buku (Mnt)
              </label>
              <input
                id="rw-rd"
                type="number"
                min={0}
                max={60}
                value={readingBonus}
                onChange={(e) => setReadingBonus(Number(e.target.value) || 0)}
                className="apple-field font-semibold"
              />
            </div>
          </div>
          <div className="rounded-[12px] p-3 text-[0.875rem]" style={{ background: 'var(--fill-2)' }}>
            Simulasi saat ini: menyelesaikan <strong>{milestoneSoal} soal pagi</strong> langsung membuka{' '}
            <strong>{preview20SoalMins} menit</strong> ({(preview20SoalMins / 60).toFixed(1)} jam) hiburan! (Ubah Bonus Milestone ke <strong>60 mnt</strong> jika ingin tepat 2 jam.)
          </div>
        </div>
      </section>

      {/* Default Day-Mode Quotas */}
      <section>
        <div className="apple-section-label">Kuota Default per Day Mode</div>
        <div className="apple-card grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="q-bm" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              PKL + Bimbel
            </label>
            <input
              id="q-bm"
              type="number"
              value={quotaBimbel}
              onChange={(e) => setQuotaBimbel(Number(e.target.value) || 40)}
              className="apple-field font-semibold text-center"
            />
          </div>
          <div>
            <label htmlFor="q-rg" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              PKL 9-to-5
            </label>
            <input
              id="q-rg"
              type="number"
              value={quotaRegular}
              onChange={(e) => setQuotaRegular(Number(e.target.value) || 50)}
              className="apple-field font-semibold text-center"
            />
          </div>
          <div>
            <label htmlFor="q-fr" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Full Free / Libur
            </label>
            <input
              id="q-fr"
              type="number"
              value={quotaFree}
              onChange={(e) => setQuotaFree(Number(e.target.value) || 60)}
              className="apple-field font-semibold text-center"
            />
          </div>
          <div>
            <label htmlFor="q-lw" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Low-Energy
            </label>
            <input
              id="q-lw"
              type="number"
              value={quotaLow}
              onChange={(e) => setQuotaLow(Number(e.target.value) || 25)}
              className="apple-field font-semibold text-center"
            />
          </div>
        </div>
      </section>

      {/* Backup Export */}
      <section>
        <div className="apple-section-label">Data &amp; Backup</div>
        <div className="apple-list">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="apple-list-row cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Download size={19} style={{ color: 'var(--accent-text)' }} />
              <span className="font-medium">Ekspor Seluruh Data sebagai JSON</span>
            </div>
            <span className="text-[0.875rem] font-medium" style={{ color: 'var(--accent-text)' }}>
              Unduh
            </span>
          </button>
        </div>
      </section>
    </form>
  );
};
