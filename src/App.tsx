import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { isFirebaseConfigured } from './lib/firebase';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { TodayView } from './views/TodayView';
import { DrillView } from './views/DrillView';
import { LibraryView } from './views/LibraryView';
import { TasksView } from './views/TasksView';
import { SettingsView } from './views/SettingsView';
import type { NavTab } from './types/models';

const MainApp: React.FC = () => {
  const { user, authLoading, usingLocalFallback } = useApp();
  const [activeTab, setActiveTab] = useState<NavTab>('today');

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
      {activeTab === 'today' ? <TodayView onNavigate={setActiveTab} /> : null}
      {activeTab === 'drill' ? <DrillView /> : null}
      {activeTab === 'library' ? <LibraryView /> : null}
      {activeTab === 'tasks' ? <TasksView /> : null}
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
