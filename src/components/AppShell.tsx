import React from 'react';
import {
  BookOpen,
  CalendarCheck,
  CheckSquare,
  Cloud,
  CloudOff,
  Flame,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { NavTab } from '../types/models';
import { useApp } from '../context/AppContext';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}> = [
  { id: 'today', label: 'Today', icon: CalendarCheck },
  { id: 'drill', label: 'Drill', icon: Sparkles },
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ activeTab, onSelectTab, children }) => {
  const { mode, todayLog, profile } = useApp();
  const pct =
    todayLog.targetSoal > 0
      ? Math.min(100, Math.round((todayLog.completedSoal / todayLog.targetSoal) * 100))
      : 100;

  return (
    <div className="app-shell">
      {/* Desktop Left Glass Sidebar (>=900px) */}
      <aside className="app-sidebar apple-glass" aria-label="Navigasi utama">
        <div className="px-2 pb-5">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent-fill)', color: '#ffffff' }}
            >
              <Flame size={19} strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="text-[0.9375rem] font-semibold leading-tight truncate">
                Faisal&apos;s Assistant
              </div>
              <div className="text-[0.75rem] truncate" style={{ color: 'var(--label-2)' }}>
                {profile.targetPtn}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="sidebar-btn"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4" style={{ borderTop: '0.5px solid var(--separator)' }}>
          <div className="px-2.5 py-2 rounded-[12px]" style={{ background: 'var(--fill-2)' }}>
            <div className="flex items-center justify-between text-[0.75rem] font-medium">
              <span style={{ color: 'var(--label-2)' }}>Progress Hari Ini</span>
              <span>
                {todayLog.completedSoal}/{todayLog.targetSoal}
              </span>
            </div>
            <div className="h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ background: 'var(--fill)' }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  background: todayLog.allClearUnlocked ? 'var(--green)' : 'var(--accent)',
                }}
              />
            </div>
            <div
              className="flex items-center gap-1.5 text-[0.75rem] mt-2"
              style={{ color: 'var(--label-2)' }}
            >
              {mode === 'cloud' ? <Cloud size={13} /> : <CloudOff size={13} />}
              <span>{mode === 'cloud' ? 'Cloud Sync Aktif' : 'Mode Lokal (Offline Ready)'}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Scroll Area */}
      <main className="app-main">{children}</main>

      {/* Mobile Floating Liquid Glass Tab Bar (<900px, Apple HIG iOS style) */}
      <nav className="app-tabbar apple-glass" aria-label="Navigasi bawah">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="app-tab"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
