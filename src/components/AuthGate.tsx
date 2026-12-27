import React from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AuthGate: React.FC = () => {
  const { signInGoogle, continueLocalMode, authError } = useApp();

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-5">
      <div className="apple-card max-w-[420px] w-full p-7 text-center space-y-5">
        <div
          className="w-16 h-16 rounded-[18px] mx-auto flex items-center justify-center"
          style={{ background: 'var(--accent-fill)', color: '#ffffff' }}
        >
          <Sparkles size={30} strokeWidth={2} />
        </div>

        <div>
          <h1 className="text-[1.5rem] font-semibold tracking-tight m-0">
            Faisal&apos;s Productivity Assistant
          </h1>
          <p className="text-[0.9375rem] mt-2 m-0" style={{ color: 'var(--label-2)' }}>
            Partner belajar UTBK 2027 dengan Dual-Track Pacer, AI 4-Level Mastery Ladder, dan Reward Wallet.
          </p>
        </div>

        {authError ? (
          <div
            className="rounded-[14px] p-3 text-[0.875rem] text-left"
            style={{ background: 'rgba(255, 59, 48, 0.12)', color: 'var(--red-text)' }}
          >
            {authError}
          </div>
        ) : null}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={signInGoogle}
            className="apple-btn apple-btn--prominent w-full"
          >
            Masuk dengan Google (faisalworkwithai@gmail.com)
          </button>
          <button
            type="button"
            onClick={continueLocalMode}
            className="apple-btn apple-btn--plain w-full text-[0.875rem]"
          >
            Lanjutkan di Mode Lokal (Tanpa Sync)
          </button>
        </div>

        <div
          className="flex items-center justify-center gap-1.5 text-[0.75rem] pt-1"
          style={{ color: 'var(--label-2)' }}
        >
          <ShieldCheck size={14} />
          <span>Terkunci khusus akun pemilik via Firestore Security Rules</span>
        </div>
      </div>
    </div>
  );
};
