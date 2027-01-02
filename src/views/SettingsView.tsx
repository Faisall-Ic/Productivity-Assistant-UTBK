import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Heart,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isFirebaseConfigured } from '../lib/firebase';
import {
  checkAiConnection,
  getLocalGeminiKey,
  sendTestNotification,
  setLocalGeminiKey,
} from '../lib/aiClient';
import {
  isIosSafariNonStandalone,
  subscribeWebPush,
} from '../lib/webPushClient';
import { formatIndonesianDate } from '../lib/logicalDate';
import type { NudgeTone } from '../types/models';
import { AppleSheet } from '../components/AppleSheet';

export const SettingsView: React.FC = () => {
  const {
    mode,
    user,
    cloudSyncStatus,
    cloudSyncError,
    cloudDocKeys,
    logicalToday,
    profile,
    todayProgress,
    tryoutDays,
    driveAccessToken,
    getIdToken,
    updateProfile,
    signInGoogle,
    connectGoogleDrive,
    signOutUser,
    addTryoutDay,
    removeTryoutDay,
    saveWebPushSubscription,
    removeWebPushSubscription,
    exportBackupJson,
    importBackupJson,
    resetAllLocalData,
  } = useApp();

  // Profile & Cooldown fields
  const [targetPtn, setTargetPtn] = useState(profile.targetPtn);
  const [targetScore, setTargetScore] = useState(profile.targetScore);
  const [targetFinishDate, setTargetFinishDate] = useState(profile.targetFinishDate);
  const [utbkDate, setUtbkDate] = useState(profile.utbkDate);
  const [defaultDailyTarget, setDefaultDailyTarget] = useState(profile.defaultDailyTarget);
  const [cooldownMinutes, setCooldownMinutes] = useState(profile.cooldownMinutes);
  const [activeHourStart, setActiveHourStart] = useState(profile.activeHourStart);
  const [activeHourEnd, setActiveHourEnd] = useState(profile.activeHourEnd);

  // Personal Parent "Why" Anchor
  const [anchorHeadline, setAnchorHeadline] = useState(profile.parentWhyAnchor.headline);
  const [anchorReasonsText, setAnchorReasonsText] = useState(
    profile.parentWhyAnchor.reasons.join('\n')
  );
  const [anchorTone, setAnchorTone] = useState<NudgeTone>(profile.parentWhyAnchor.tone);

  // Telegram & Local AI
  const [telegramChatId, setTelegramChatId] = useState(profile.telegramChatId);
  const [localGeminiKey, setLocalGeminiKeyInput] = useState(() => getLocalGeminiKey());

  // Tryout date quick-add
  const [toDate, setToDate] = useState(logicalToday);
  const [toLabel, setToLabel] = useState('Tryout SNBT');

  // Interactive statuses
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushStep, setPushStep] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [notifyTestLoading, setNotifyTestLoading] = useState(false);
  const [notifyTestFeedback, setNotifyTestFeedback] = useState<string | null>(null);
  const [aiChecking, setAiChecking] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTargetPtn(profile.targetPtn);
    setTargetScore(profile.targetScore);
    setTargetFinishDate(profile.targetFinishDate);
    setUtbkDate(profile.utbkDate);
    setDefaultDailyTarget(profile.defaultDailyTarget);
    setCooldownMinutes(profile.cooldownMinutes);
    setActiveHourStart(profile.activeHourStart);
    setActiveHourEnd(profile.activeHourEnd);
    setAnchorHeadline(profile.parentWhyAnchor.headline);
    setAnchorReasonsText(profile.parentWhyAnchor.reasons.join('\n'));
    setAnchorTone(profile.parentWhyAnchor.tone);
    setTelegramChatId(profile.telegramChatId);
  }, [profile]);

  const sortedTryouts = useMemo(
    () => Object.values(tryoutDays).sort((a, b) => a.date.localeCompare(b.date)),
    [tryoutDays]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    const reasons = anchorReasonsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);

    try {
      await updateProfile({
        targetPtn: targetPtn.trim() || 'PTN Impian 2027',
        targetScore: Math.max(400, Math.min(1000, targetScore)),
        targetFinishDate,
        utbkDate,
        defaultDailyTarget: Math.max(10, Math.min(200, defaultDailyTarget)),
        cooldownMinutes: Math.max(15, Math.min(480, cooldownMinutes)),
        activeHourStart: Math.max(0, Math.min(23, activeHourStart)),
        activeHourEnd: Math.max(0, Math.min(23, activeHourEnd)),
        telegramChatId: telegramChatId.trim(),
        parentWhyAnchor: {
          headline:
            anchorHeadline.trim() ||
            'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.',
          reasons: reasons.length > 0 ? reasons : profile.parentWhyAnchor.reasons,
          tone: anchorTone,
        },
      });
      setLocalGeminiKey(localGeminiKey);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan ke Cloud.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnableWebPush = async () => {
    setPushLoading(true);
    setPushStatus(null);
    let currentStep = '1/4 Memeriksa izin notifikasi...';
    const updateStep = (s: string) => {
      currentStep = s;
      setPushStep(s);
    };
    updateStep(currentStep);
    let subDebug = '';
    try {
      const sub = await subscribeWebPush(undefined, updateStep);
      subDebug = `endpoint=${sub.endpoint.slice(0, 32)}..., len=${sub.endpoint.length}, p256=${sub.p256dh.length}, auth=${sub.auth.length}`;
      updateStep('4/4 Menyimpan perangkat ke Firestore...');
      await saveWebPushSubscription(sub);
      setPushStep(null);
      setPushStatus(`✓ Notifikasi Web Push aktif di perangkat "${sub.deviceLabel}"!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan Web Push.';
      const diag = `[v2.8 · step=${currentStep} · email=${user?.email || 'none'} · sync=${cloudSyncStatus}${cloudSyncError ? ` (${cloudSyncError})` : ''} · keys=${cloudDocKeys.length > 0 ? cloudDocKeys.join(',') : 'none'}${subDebug ? ` · ${subDebug}` : ''}]`;
      setPushStep(null);
      setPushStatus(`${msg} ${diag}`);
    } finally {
      setPushLoading(false);
    }
  };

  const handleSendTestNotify = async () => {
    setNotifyTestLoading(true);
    setNotifyTestFeedback(null);
    try {
      const token = await getIdToken();
      const res = await sendTestNotification(
        {
          telegramChatId: telegramChatId.trim(),
          webPushSubscriptions: profile.webPushSubscriptions,
          todayCount: todayProgress.completedSoal,
          targetCount: todayProgress.targetSoal || defaultDailyTarget,
          utbkDate,
          anchorHeadline,
          anchorReasons: anchorReasonsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          tone: anchorTone,
        },
        token
      );
      const parts: string[] = [];
      if (res.telegram.attempted) {
        parts.push(
          res.telegram.ok
            ? 'Telegram: ✓ Terkirim'
            : `Telegram: ✗ ${res.telegram.error || 'Gagal'}`
        );
      }
      if (res.webPush.attempted > 0) {
        parts.push(
          `iPhone/Web Push: ${res.webPush.delivered}/${res.webPush.attempted} terkirim`
        );
      }
      if (parts.length === 0) {
        parts.push('Belum ada Telegram Chat ID atau Web Push device terdaftar.');
      }
      setNotifyTestFeedback(`${parts.join(' · ')} — Preview: "${res.preview.pushTitle}: ${res.preview.pushBody}"`);
    } catch (err) {
      setNotifyTestFeedback(err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.');
    } finally {
      setNotifyTestLoading(false);
    }
  };

  const handleTestAi = async () => {
    setAiChecking(true);
    try {
      setLocalGeminiKey(localGeminiKey);
      const token = await getIdToken();
      const res = await checkAiConnection(token);
      setAiStatus({ ok: res.ok, message: res.message });
    } finally {
      setAiChecking(false);
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `faisal-utbk-v2-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupFeedback('Backup JSON berhasil diunduh.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
      setBackupFeedback('Backup JSON berhasil dipulihkan!');
    } catch (err) {
      setBackupFeedback(err instanceof Error ? err.message : 'File backup JSON tidak valid.');
    }
  };

  const handleConfirmReset = async () => {
    await resetAllLocalData();
    setResetConfirmOpen(false);
    setBackupFeedback('Semua data lokal & file PDF berhasil di-reset bersih ke 0.');
  };

  return (
    <>
      <form onSubmit={handleSave} className="space-y-6">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Settings</h1>
            <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
              Cloud Sync, Jangkar Orang Tua, Notifikasi iPhone + Telegram, &amp; Jadwal Tryout
            </p>
          </div>
          <button type="submit" disabled={saving} className="apple-btn apple-btn--prominent !px-4 shrink-0">
            {saving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
            <span>{saving ? 'Menyimpan...' : savedNotice ? 'Tersimpan!' : 'Simpan'}</span>
          </button>
        </header>

        {saveError ? (
          <div
            className="rounded-[12px] p-3 text-[0.8125rem] font-medium"
            style={{ background: '#ffeceb', color: 'var(--red-text)' }}
          >
            Gagal menyimpan ke Firestore: {saveError}
          </div>
        ) : null}

        {/* 1. CLOUD SYNC & GOOGLE DRIVE 5 TB */}
        <section>
          <div className="apple-section-label">Akun Google (Cloud Sync &amp; Drive 5 TB)</div>
          <div className="apple-list">
            <div className="apple-list-row">
              <div className="flex items-center gap-3 min-w-0">
                {mode === 'cloud' ? (
                  <Cloud size={20} style={{ color: 'var(--green)' }} className="shrink-0" />
                ) : (
                  <CloudOff size={20} style={{ color: 'var(--orange)' }} className="shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-[0.9375rem]">
                    {mode === 'cloud'
                      ? `${user?.email} ${driveAccessToken ? '· Drive 5 TB Aktif' : ''}`
                      : 'Mode Lokal (Belum Konek Firebase)'}
                  </div>
                  <div className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                    {mode === 'cloud'
                      ? cloudSyncStatus === 'error'
                        ? `⚠ Firestore ditolak (${cloudSyncError || 'permission-denied'}) — cek tab Rules di Firebase Console.`
                        : 'Firestore Spark & sinkronisasi iPhone ↔ Laptop aktif (v2.8).'
                      : isFirebaseConfigured
                        ? 'Masuk dengan faisalworkwithai@gmail.com untuk sinkronisasi + Drive 5 TB.'
                        : 'Tambahkan env VITE_FIREBASE_* di Vercel untuk mengaktifkan sinkronisasi cloud & notifikasi tiap jam.'}
                  </div>
                </div>
              </div>
              {isFirebaseConfigured ? (
                mode === 'cloud' ? (
                  <div className="flex gap-2 shrink-0">
                    {!driveAccessToken ? (
                      <button
                        type="button"
                        onClick={connectGoogleDrive}
                        className="apple-btn apple-btn--prominent !min-h-[36px] !px-3 !text-[0.8125rem]"
                      >
                        Konek Drive
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={signOutUser}
                      className="apple-btn apple-btn--tinted !min-h-[36px] !px-3"
                    >
                      <LogOut size={15} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={signInGoogle}
                    className="apple-btn apple-btn--prominent !min-h-[36px] !px-3 shrink-0"
                  >
                    <LogIn size={15} />
                    <span>Masuk</span>
                  </button>
                )
              ) : null}
            </div>
          </div>
        </section>

        {/* 2. PERSONAL "WHY" ANCHOR (ORANG TUA & PTN) */}
        <section>
          <div className="apple-section-label">❤️ Jangkar Hati (Dipakai Bot Saat Menegur &amp; Menyadarkanmu)</div>
          <div className="apple-card space-y-3.5">
            <div className="flex items-start gap-2 text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
              <Heart size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--red)' }} />
              <span>
                Tulis tujuan aslimu dengan jujur. Saat kamu idle/kosong berjam-jam, AI akan meramu teguran memakai kalimatmu sendiri + angka soal aslimu hari itu (tidak pernah klise!).
              </span>
            </div>

            <div>
              <label htmlFor="why-head" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Kalimat Utama (Orang Tua &amp; PTN)
              </label>
              <input
                id="why-head"
                type="text"
                value={anchorHeadline}
                onChange={(e) => setAnchorHeadline(e.target.value)}
                className="apple-field font-medium"
              />
            </div>

            <div>
              <label htmlFor="why-list" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Alasan Pribadi (1 baris = 1 alasan)
              </label>
              <textarea
                id="why-list"
                rows={4}
                value={anchorReasonsText}
                onChange={(e) => setAnchorReasonsText(e.target.value)}
                className="apple-field !py-2.5 text-[0.875rem]"
              />
            </div>

            <div>
              <label htmlFor="why-tone" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Gaya Teguran Notifikasi
              </label>
              <select
                id="why-tone"
                value={anchorTone}
                onChange={(e) => setAnchorTone(e.target.value as NudgeTone)}
                className="apple-field"
              >
                <option value="brutal">Brutal / Tampar Kasar — Bahasa Kasar Biar Melek &amp; Langsung Gerak</option>
                <option value="strict">Keras &amp; Strict — Tegur Langsung Tanpa Basa-Basi</option>
                <option value="balanced">Campuran — Tegas Realistis + Menyentuh Hati Orang Tua</option>
                <option value="heartfelt">Menyentuh Hati — Hangat, Jujur, &amp; Mengingatkan Ortu</option>
              </select>
            </div>
          </div>
        </section>

        {/* 3. SMART HOURLY NOTIFICATIONS (iPHONE WEB PUSH + TELEGRAM BOT) */}
        <section>
          <div className="apple-section-label">🔔 Notifikasi Tiap Jam (iPhone Web Push + Telegram Bot)</div>
          <div className="apple-card space-y-4">
            {/* iPhone Web Push */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[0.9375rem]">
                  <Smartphone size={17} style={{ color: 'var(--accent)' }} />
                  <span>iPhone / Browser Web Push ({profile.webPushSubscriptions.length} perangkat)</span>
                </div>
                <button
                  type="button"
                  disabled={pushLoading}
                  onClick={handleEnableWebPush}
                  className="apple-btn apple-btn--tinted !min-h-[36px] !px-3.5 !text-[0.8125rem]"
                >
                  {pushLoading ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
                  <span>Aktifkan di Perangkat Ini</span>
                </button>
              </div>
              {isIosSafariNonStandalone() ? (
                <p className="text-[0.75rem] m-0" style={{ color: 'var(--orange-text)' }}>
                  Tip iPhone: ketuk tombol <strong>Share → Add to Home Screen</strong> di Safari dulu, lalu buka ikon <strong>Faisal UTBK</strong> dari layar utama agar Web Push iOS muncul di Lock Screen!
                </p>
              ) : null}
              {pushStep ? (
                <p className="text-[0.8125rem] font-medium m-0" style={{ color: 'var(--label-2)' }}>
                  {pushStep}
                </p>
              ) : null}
              {pushStatus ? (
                <p className="text-[0.8125rem] font-medium m-0" style={{ color: 'var(--accent-text)' }}>
                  {pushStatus}
                </p>
              ) : null}
              {profile.webPushSubscriptions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {profile.webPushSubscriptions.map((sub) => (
                    <span
                      key={sub.endpoint}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[0.75rem] font-semibold"
                      style={{ background: '#e7f9ec', color: 'var(--green-text)' }}
                    >
                      <span>{sub.deviceLabel}</span>
                      <button
                        type="button"
                        onClick={() => removeWebPushSubscription(sub.endpoint)}
                        className="border-0 bg-transparent p-0 cursor-pointer"
                        style={{ color: 'var(--red-text)' }}
                        aria-label="Hapus perangkat push"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div style={{ borderTop: '0.5px solid var(--separator)' }} className="pt-3.5 space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-[0.9375rem]">
                <Send size={16} style={{ color: 'var(--accent)' }} />
                <span>Telegram Bot AI Gemini (Chat Bebas, Foto Soal, /tampar &amp; /status!)</span>
              </div>
              <div className="min-w-0">
                <label htmlFor="tg-chat" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Telegram Chat ID (ketik <code>/start</code> ke bot kamu untuk dapat angkanya)
                </label>
                <input
                  id="tg-chat"
                  type="text"
                  inputMode="numeric"
                  placeholder="mis. 123456789"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  className="apple-field font-semibold"
                />
              </div>

              <button
                type="button"
                disabled={notifyTestLoading}
                onClick={handleSendTestNotify}
                className="apple-btn apple-btn--tinted w-full"
              >
                {notifyTestLoading ? <Loader2 size={16} className="animate-spin" /> : <Bell size={16} />}
                <span>Kirim Tes Notif ke iPhone &amp; Telegram Sekarang</span>
              </button>

              {notifyTestFeedback ? (
                <div
                  className="rounded-[12px] p-3 text-[0.8125rem]"
                  style={{ background: '#f1f6ff', color: 'var(--accent-text)' }}
                >
                  {notifyTestFeedback}
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* 4. TARGET HARIAN, COOLDOWN & JAM AKTIF */}
        <section>
          <div className="apple-section-label">Target Harian, Cooldown &amp; Jam Cek Tiap Jam</div>
          <div className="apple-card space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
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
              <div className="min-w-0">
                <label htmlFor="st-utbk" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Tanggal UTBK
                </label>
                <input
                  id="st-utbk"
                  type="date"
                  value={utbkDate}
                  onChange={(e) => setUtbkDate(e.target.value)}
                  className="apple-field"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="min-w-0">
                <label htmlFor="st-tgt" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Target Soal/Hari
                </label>
                <input
                  id="st-tgt"
                  type="number"
                  min={10}
                  max={200}
                  value={defaultDailyTarget}
                  onChange={(e) => setDefaultDailyTarget(Number(e.target.value) || 50)}
                  className="apple-field text-center font-semibold"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="st-cd" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Cooldown (Mnt)
                </label>
                <input
                  id="st-cd"
                  type="number"
                  min={15}
                  max={480}
                  value={cooldownMinutes}
                  onChange={(e) => setCooldownMinutes(Number(e.target.value) || 120)}
                  className="apple-field text-center font-semibold"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="st-h1" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Cek Mulai (WIB)
                </label>
                <input
                  id="st-h1"
                  type="number"
                  min={0}
                  max={23}
                  value={activeHourStart}
                  onChange={(e) => setActiveHourStart(Number(e.target.value) || 6)}
                  className="apple-field text-center font-semibold"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="st-h2" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                  Cek Selesai (WIB)
                </label>
                <input
                  id="st-h2"
                  type="number"
                  min={0}
                  max={23}
                  value={activeHourEnd}
                  onChange={(e) => setActiveHourEnd(Number(e.target.value) || 23)}
                  className="apple-field text-center font-semibold"
                />
              </div>
            </div>
            <p className="text-[0.8125rem] m-0" style={{ color: 'var(--label-2)' }}>
              Reset hari logis jam <strong>04:00 WIB</strong>. Cooldown default <strong>120 menit (2 jam)</strong> setelah target soal lunas, selalu bisa ditembus dengan tombol <strong>Lanjut Gas (Overdrive)</strong>.
            </p>
          </div>
        </section>

        {/* 5. JADWAL TRYOUT (AUTO-SWITCH HOME KE MODE TRYOUT) */}
        <section>
          <div className="apple-section-label">📅 Jadwal Tryout (Home Otomatis Berubah di Tanggal Ini)</div>
          <div className="apple-card space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="apple-field"
              />
              <input
                type="text"
                placeholder="Nama TO (mis. TO ALTO #2)"
                value={toLabel}
                onChange={(e) => setToLabel(e.target.value)}
                className="apple-field"
              />
              <button
                type="button"
                onClick={() => {
                  if (toDate) void addTryoutDay(toDate, toLabel);
                }}
                className="apple-btn apple-btn--tinted"
              >
                <Plus size={16} />
                <span>Tandai Tryout</span>
              </button>
            </div>

            {sortedTryouts.length > 0 ? (
              <div className="apple-list" style={{ background: 'var(--fill-2)' }}>
                {sortedTryouts.map((to) => (
                  <div key={to.date} className="apple-list-row">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CalendarDays size={16} style={{ color: 'var(--orange)' }} className="shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-[0.875rem] truncate">{to.label}</div>
                        <div className="text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                          {formatIndonesianDate(to.date)}
                          {to.score ? ` · Skor: ${to.score}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTryoutDay(to.date)}
                      aria-label={`Hapus Tryout ${to.date}`}
                      className="border-0 bg-transparent p-1.5 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        {/* 6. KONEKSI AI (VERCEL / LOKAL) */}
        <section>
          <div className="apple-section-label">🔑 Koneksi Gemini AI</div>
          <div className="apple-card space-y-3">
            <div className="flex items-start gap-2 text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
              <KeyRound size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--accent-text)' }} />
              <span>
                Di Vercel live, AI otomatis memakai <code>GEMINI_API_KEY</code> server. Kolom di bawah hanya opsional untuk tes lokal tanpa server.
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                autoComplete="off"
                placeholder="Opsional: AIzaSy... (hanya untuk tes lokal)"
                value={localGeminiKey}
                onChange={(e) => setLocalGeminiKeyInput(e.target.value)}
                className="apple-field flex-1"
              />
              <button
                type="button"
                disabled={aiChecking}
                onClick={handleTestAi}
                className="apple-btn apple-btn--tinted shrink-0"
              >
                {aiChecking ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                <span>Tes Koneksi AI</span>
              </button>
            </div>
            {aiStatus ? (
              <div
                className="rounded-[12px] p-3 text-[0.8125rem] font-medium flex items-start gap-2"
                style={{
                  background: aiStatus.ok ? '#e7f9ec' : '#ffeceb',
                  color: aiStatus.ok ? 'var(--green-text)' : 'var(--red-text)',
                }}
              >
                {aiStatus.ok ? <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> : null}
                <span>{aiStatus.message}</span>
              </div>
            ) : null}
          </div>
        </section>

        {/* 7. DATA & BACKUP */}
        <section>
          <div className="apple-section-label">Data &amp; Backup</div>
          <div className="apple-list">
            <button type="button" onClick={handleDownloadBackup} className="apple-list-row cursor-pointer">
              <div className="flex items-center gap-3">
                <Download size={18} style={{ color: 'var(--accent-text)' }} />
                <span className="font-medium">Ekspor Seluruh Data sebagai JSON</span>
              </div>
              <span className="text-[0.875rem] font-medium" style={{ color: 'var(--accent-text)' }}>
                Unduh
              </span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="apple-list-row cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Upload size={18} style={{ color: 'var(--accent-text)' }} />
                <span className="font-medium">Impor / Pulihkan Backup JSON</span>
              </div>
              <span className="text-[0.875rem] font-medium" style={{ color: 'var(--accent-text)' }}>
                Pilih File
              </span>
            </button>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="apple-list-row cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <RotateCcw size={18} style={{ color: 'var(--red-text)' }} />
                <span className="font-medium" style={{ color: 'var(--red-text)' }}>
                  Reset Semua Data Lokal ke 0 (Bersih)
                </span>
              </div>
              <span className="text-[0.875rem] font-medium" style={{ color: 'var(--red-text)' }}>
                Reset
              </span>
            </button>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportBackup}
            className="hidden"
          />
          {backupFeedback ? (
            <p className="text-[0.8125rem] mt-2 px-2 font-medium" style={{ color: 'var(--accent-text)' }}>
              {backupFeedback}
            </p>
          ) : null}
        </section>
      </form>

      <AppleSheet
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        title="Reset Semua Data Lokal?"
        subtitle="Semua progres, sesi kuis, bank salah, dan file lokal di perangkat ini akan dihapus bersih ke 0."
      >
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            autoFocus
            onClick={() => setResetConfirmOpen(false)}
            className="apple-btn apple-btn--tinted flex-1"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirmReset}
            className="apple-btn apple-btn--destructive flex-1"
          >
            Ya, Reset Bersih
          </button>
        </div>
      </AppleSheet>
    </>
  );
};
