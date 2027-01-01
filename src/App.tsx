import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { isFirebaseConfigured } from './lib/firebase';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { HomeView, type PendingResourceDrill } from './views/HomeView';
import { BankSoalView } from './views/BankSoalView';
import { SettingsView } from './views/SettingsView';
import type { NavTab } from './types/models';

const MainApp: React.FC = () => {
  const { user, authLoading, usingLocalFallback } = useApp();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [autoMicroStart, setAutoMicroStart] = useState<boolean>(false);
  const [pendingResourceDrill, setPendingResourceDrill] = useState<PendingResourceDrill | null>(null);

  // Detect `/?quick=microstart` deep link from iPhone Web Push / Telegram Bot!
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('quick') === 'microstart') {
      setActiveTab('home');
      setAutoMicroStart(true);
      // Clean URL without reloading
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center">
        <div className="text-[0.9375rem] font-medium" style={{ color: 'var(--label-2)' }}>
          Memuat Faisal&apos;s Productivity Assistant...
        </div>
      </div>
    );
  }

  if (isFirebaseConfigured && !user && !usingLocalFallback) {
    return <AuthGate />;
  }

  return (
    <AppShell activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'home' ? (
        <HomeView
          onNavigate={setActiveTab}
          autoMicroStart={autoMicroStart}
          onConsumedMicroStart={() => setAutoMicroStart(false)}
          pendingResourceDrill={pendingResourceDrill}
          onConsumedResourceDrill={() => setPendingResourceDrill(null)}
        />
      ) : null}
      {activeTab === 'bank' ? (
        <BankSoalView
          onStartResourceDrill={(req) => {
            setPendingResourceDrill(req);
            setActiveTab('home');
          }}
        />
      ) : null}
      {activeTab === 'settings' ? <SettingsView /> : null}
    </AppShell>
  );
};

export function App() {
  return (
    <AppProvider>
      <MainApp />
    </AppProvider>
  );
}

export default App;
