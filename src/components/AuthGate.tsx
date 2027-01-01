import React from 'react';
import { Flame, LogIn, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AuthGate: React.FC = () => {
  const { signInGoogle, continueLocalMode, authError } = useApp();

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-5">
      <div className="apple-card max-w-md w-full text-center space-y-5 py-8 px-6">
        <div
          className="w-16 h-16 rounded-[18px] mx-auto flex items-center justify-center"
          style={{ background: 'var(--accent-fill)', color: '#ffffff' }}
        >
          <Flame size={34} strokeWidth={2.1} />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-[1.5rem] font-bold tracking-tight m-0">
            Faisal&apos;s Productivity Assistant
          </h1>
          <p className="text-[0.9375rem] m-0" style={{ color: 'var(--label-2)' }}>
            Masuk dengan akun Google <strong>faisalworkwithai@gmail.com</strong> untuk menyinkronkan Drill AI, Bank Soal Drive 5 TB, dan Notifikasi iPhone.
          </p>
        </div>

        {authError ? (
          <div
            className="rounded-[14px] p-3 text-[0.875rem] text-left"
            style={{ background: '#ffeceb', color: 'var(--red-text)' }}
          >
            {authError}
          </div>
        ) : null}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => signInGoogle()}
            className="apple-btn apple-btn--prominent w-full"
          >
            <LogIn size={18} />
            <span>Masuk dengan Google + Drive 5 TB</span>
          </button>

          <button
            type="button"
            onClick={continueLocalMode}
            className="apple-btn apple-btn--tinted w-full"
          >
            Lanjutkan di Mode Lokal (Offline)
          </button>
        </div>

        <div
          className="flex items-center justify-center gap-1.5 text-[0.75rem]"
          style={{ color: 'var(--label-2)' }}
        >
          <ShieldCheck size={14} style={{ color: 'var(--green)' }} />
          <span>Aplikasi pribadi — terkunci eksklusif untuk faisalworkwithai@gmail.com</span>
        </div>
      </div>
    </div>
  );
};
