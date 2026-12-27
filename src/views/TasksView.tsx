import React, { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { daysBetween, formatIndonesianDate, formatShortDate } from '../lib/logicalDate';
import type { TaskCategory, TaskPriority } from '../types/models';
import { AppleSheet } from '../components/AppleSheet';

type TasksSubTab = 'todo' | 'tryouts';

export const TasksView: React.FC = () => {
  const {
    logicalToday,
    tasks,
    tryoutDays,
    addTask,
    toggleTask,
    deleteTask,
    addTryoutDay,
    removeTryoutDay,
  } = useApp();

  const [subTab, setSubTab] = useState<TasksSubTab>('todo');
  const [filterMode, setFilterMode] = useState<'active' | 'done'>('active');

  // Add Task Sheet
  const [taskSheetOpen, setTaskSheetOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('UTBK');
  const [priority, setPriority] = useState<TaskPriority>('P1');
  const [dueDate, setDueDate] = useState(logicalToday);
  const [notes, setNotes] = useState('');

  // Add Tryout Day Form
  const [toDate, setToDate] = useState(logicalToday);
  const [toLabel, setToLabel] = useState('Full Tryout SNBT');

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => (filterMode === 'active' ? !t.done : t.done))
      .sort((a, b) => a.priority.localeCompare(b.priority));
  }, [tasks, filterMode]);

  const sortedTryouts = useMemo(
    () => Object.values(tryoutDays).sort((a, b) => a.date.localeCompare(b.date)),
    [tryoutDays]
  );

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addTask({ title, category, priority, dueDate, notes });
    setTitle('');
    setNotes('');
    setTaskSheetOpen(false);
  };

  const handleAddTryout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toDate) return;
    await addTryoutDay(toDate, toLabel);
    setToLabel('Full Tryout SNBT');
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-bold tracking-tight m-0">Tasks &amp; Tryout</h1>
          <p className="text-[0.875rem] m-0 mt-0.5" style={{ color: 'var(--label-2)' }}>
            To-do harian + jadwal Tryout untuk auto-skip kuota drill
          </p>
        </div>
        {subTab === 'todo' ? (
          <button
            type="button"
            onClick={() => setTaskSheetOpen(true)}
            className="apple-btn apple-btn--prominent !px-3.5"
          >
            <Plus size={18} />
            <span className="hidden sm:inline">Tambah Tugas</span>
          </button>
        ) : null}
      </header>

      <div className="apple-segmented" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'todo'}
          aria-pressed={subTab === 'todo'}
          onClick={() => setSubTab('todo')}
        >
          Smart To-Do ({tasks.filter((t) => !t.done).length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'tryouts'}
          aria-pressed={subTab === 'tryouts'}
          onClick={() => setSubTab('tryouts')}
        >
          Kalender Tryout ({sortedTryouts.length})
        </button>
      </div>

      {subTab === 'todo' ? (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFilterMode('active')}
              className="min-h-[36px] px-4 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer"
              style={{
                background: filterMode === 'active' ? 'var(--accent-fill)' : 'var(--bg-cell)',
                color: filterMode === 'active' ? '#ffffff' : 'var(--label)',
              }}
            >
              Aktif ({tasks.filter((t) => !t.done).length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('done')}
              className="min-h-[36px] px-4 rounded-full border-0 text-[0.8125rem] font-semibold cursor-pointer"
              style={{
                background: filterMode === 'done' ? 'var(--accent-fill)' : 'var(--bg-cell)',
                color: filterMode === 'done' ? '#ffffff' : 'var(--label)',
              }}
            >
              Selesai ({tasks.filter((t) => t.done).length})
            </button>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="apple-card text-center py-8 space-y-2">
              <p className="font-semibold m-0">
                {filterMode === 'active' ? 'Tidak ada tugas aktif!' : 'Belum ada tugas yang diselesaikan'}
              </p>
              <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
                Tambahkan tugas UTBK, PKL ALTO, atau RPL sekolah agar kepalamu tetap tenang.
              </p>
            </div>
          ) : (
            <div className="apple-list">
              {filteredTasks.map((t) => {
                const diff = t.dueDate ? daysBetween(logicalToday, t.dueDate) : null;
                return (
                  <div key={t.id} className="apple-list-row">
                    <button
                      type="button"
                      onClick={() => toggleTask(t.id)}
                      className="flex items-start gap-3 min-w-0 flex-1 border-0 bg-transparent p-0 text-left cursor-pointer"
                      style={{ color: 'var(--label)' }}
                    >
                      {t.done ? (
                        <CheckCircle2 size={21} style={{ color: 'var(--green)' }} className="shrink-0 mt-0.5" />
                      ) : (
                        <Circle size={21} style={{ color: 'var(--label-3)' }} className="shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className={`font-medium text-[0.9375rem] ${t.done ? 'line-through opacity-55' : ''}`}>
                          {t.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[0.75rem]" style={{ color: 'var(--label-2)' }}>
                          <span
                            className="font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              background:
                                t.priority === 'P0'
                                  ? 'rgba(255,59,48,0.14)'
                                  : t.priority === 'P1'
                                    ? 'rgba(255,149,0,0.14)'
                                    : 'var(--fill-2)',
                              color:
                                t.priority === 'P0'
                                  ? 'var(--red-text)'
                                  : t.priority === 'P1'
                                    ? 'var(--orange-text)'
                                    : 'var(--label-2)',
                            }}
                          >
                            {t.priority}
                          </span>
                          <span>{t.category}</span>
                          {t.dueDate && !t.done && diff !== null ? (
                            <span
                              style={{
                                color: diff < 0 ? 'var(--red-text)' : diff === 0 ? 'var(--orange-text)' : 'var(--label-2)',
                                fontWeight: diff <= 0 ? 600 : 400,
                              }}
                            >
                              · {diff < 0 ? `Lewat ${Math.abs(diff)}h` : diff === 0 ? 'Hari ini' : formatShortDate(t.dueDate)}
                            </span>
                          ) : null}
                        </div>
                        {t.notes ? (
                          <p className="text-[0.8125rem] m-0 mt-1" style={{ color: 'var(--label-2)' }}>
                            {t.notes}
                          </p>
                        ) : null}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTask(t.id)}
                      aria-label={`Hapus ${t.title}`}
                      className="border-0 bg-transparent p-2 cursor-pointer shrink-0"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* KALENDER TRYOUT DAY */
        <div className="space-y-4">
          <form onSubmit={handleAddTryout} className="apple-card space-y-3">
            <div className="flex items-center gap-2 font-semibold text-[1rem]">
              <CalendarDays size={18} style={{ color: 'var(--orange)' }} />
              <span>Tandai Tanggal Tryout</span>
            </div>
            <p className="text-[0.875rem] m-0" style={{ color: 'var(--label-2)' }}>
              Setiap tanggal yang ditandai sebagai <strong>Tryout Day</strong> otomatis meliburkan kuota drill harian dan me-rebalance target bukumu menuju 28 Februari!
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="apple-field"
                required
              />
              <input
                type="text"
                placeholder="Nama Tryout (mis. TO ALTO #1)"
                value={toLabel}
                onChange={(e) => setToLabel(e.target.value)}
                className="apple-field"
                required
              />
            </div>
            <button type="submit" className="apple-btn apple-btn--prominent w-full">
              <Plus size={18} />
              <span>Tandai Sebagai Tryout Day</span>
            </button>
          </form>

          <section>
            <div className="apple-section-label">Daftar Tryout Terjadwal ({sortedTryouts.length})</div>
            {sortedTryouts.length === 0 ? (
              <div className="apple-card text-center py-6 text-[0.875rem]" style={{ color: 'var(--label-2)' }}>
                Belum ada Tryout Day terjadwal. Minggu selalu otomatis jadi hari Evaluasi!
              </div>
            ) : (
              <div className="apple-list">
                {sortedTryouts.map((to) => (
                  <div key={to.date} className="apple-list-row">
                    <div>
                      <div className="font-semibold text-[0.9375rem]">{to.label}</div>
                      <div className="text-[0.8125rem]" style={{ color: 'var(--label-2)' }}>
                        {formatIndonesianDate(to.date)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTryoutDay(to.date)}
                      aria-label={`Hapus Tryout ${to.date}`}
                      className="border-0 bg-transparent p-2 cursor-pointer"
                      style={{ color: 'var(--label-2)' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <AppleSheet
        open={taskSheetOpen}
        onClose={() => setTaskSheetOpen(false)}
        title="Tambah Tugas Baru"
      >
        <form onSubmit={handleAddTask} className="space-y-3.5">
          <div>
            <label htmlFor="tk-title" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Nama Tugas
            </label>
            <input
              id="tk-title"
              type="text"
              placeholder="mis. Kumpulkan laporan PKL minggu ini"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="apple-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="tk-cat" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Kategori
              </label>
              <select
                id="tk-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="apple-field"
              >
                <option value="UTBK">UTBK</option>
                <option value="PKL ALTO">PKL ALTO</option>
                <option value="RPL / Sekolah">RPL / Sekolah</option>
                <option value="Personal">Personal</option>
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="tk-prio" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
                Prioritas
              </label>
              <select
                id="tk-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="apple-field"
              >
                <option value="P0">P0 — Urgent</option>
                <option value="P1">P1 — Penting</option>
                <option value="P2">P2 — Normal</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="tk-due" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Deadline
            </label>
            <input
              id="tk-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="apple-field"
            />
          </div>
          <div>
            <label htmlFor="tk-notes" className="block text-[0.8125rem] font-medium mb-1" style={{ color: 'var(--label-2)' }}>
              Catatan (Opsional)
            </label>
            <textarea
              id="tk-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="apple-field !py-2.5"
            />
          </div>
          <div className="flex gap-2.5 pt-1">
            <button type="button" onClick={() => setTaskSheetOpen(false)} className="apple-btn apple-btn--tinted flex-1">
              Batal
            </button>
            <button type="submit" className="apple-btn apple-btn--prominent flex-[2]">
              Simpan Tugas
            </button>
          </div>
        </form>
      </AppleSheet>
    </div>
  );
};
