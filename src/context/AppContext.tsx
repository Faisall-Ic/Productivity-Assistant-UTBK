import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { buildInitialSyllabus } from '../data/syllabusSeed';
import { getDefaultDayMode, getLogicalDate } from '../lib/logicalDate';
import {
  computeRemainingRewardSeconds,
  createDefaultProfile,
  createEmptyDailyLog,
} from '../lib/pacer';
import { clearAllModuleFiles, deleteModuleFile } from '../lib/pdfStore';
import type {
  BookModule,
  DailyLog,
  DayMode,
  DrillSession,
  MasteryLadder,
  SubtesCode,
  SyllabusTopic,
  TaskCategory,
  TaskItem,
  TaskPriority,
  TryoutDay,
  UserProfile,
} from '../types/models';

const LOCAL_STORE_KEY = 'fpa_local_state_v1';
const DUMMY_CLEANUP_FLAG = 'fpa_dummy_cleaned_v1';
const ALLOWED_EMAIL = 'faisalworkwithai@gmail.com';
const LEGACY_DUMMY_BOOK_IDS = new Set(['book_alto_paket', 'book_pm_pk']);
const LEGACY_DUMMY_TASK_IDS = new Set(['task_starter_1', 'task_starter_2', 'task_starter_3']);

function cleanForFirestore<T extends object>(obj: T, stripId = true): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (stripId && k === 'id') continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

interface LocalBundle {
  profile: UserProfile;
  dailyLogs: Record<string, DailyLog>;
  drillSessions: DrillSession[];
  masteryLadders: MasteryLadder[];
  books: BookModule[];
  syllabus: SyllabusTopic[];
  tasks: TaskItem[];
  tryoutDays: Record<string, TryoutDay>;
}

function makeStarterBundle(): LocalBundle {
  const today = getLogicalDate();
  const profile = createDefaultProfile();
  profile.syllabusSeeded = true;
  const mode = getDefaultDayMode(today, new Set());
  return {
    profile,
    dailyLogs: {
      [today]: createEmptyDailyLog(today, mode, profile),
    },
    drillSessions: [],
    masteryLadders: [],
    books: [],
    syllabus: buildInitialSyllabus(),
    tasks: [],
    tryoutDays: {},
  };
}

function loadLocalBundle(): LocalBundle {
  try {
    const raw = localStorage.getItem(LOCAL_STORE_KEY);
    if (!raw) return makeStarterBundle();
    const parsed = JSON.parse(raw) as Partial<LocalBundle>;
    const fallback = makeStarterBundle();

    let books = parsed.books ?? [];
    let tasks = parsed.tasks ?? [];

    // One-time cleanup: strip untouched legacy dummy books/tasks from earlier V1 preview
    if (!localStorage.getItem(DUMMY_CLEANUP_FLAG)) {
      books = books.filter(
        (b) => !(LEGACY_DUMMY_BOOK_IDS.has(b.id) && (b.completedUnits ?? 0) === 0)
      );
      tasks = tasks.filter((t) => !LEGACY_DUMMY_TASK_IDS.has(t.id));
      localStorage.setItem(DUMMY_CLEANUP_FLAG, '1');
    }

    return {
      profile: { ...fallback.profile, ...(parsed.profile ?? {}) },
      dailyLogs: parsed.dailyLogs ?? fallback.dailyLogs,
      drillSessions: parsed.drillSessions ?? [],
      masteryLadders: parsed.masteryLadders ?? [],
      books,
      syllabus: parsed.syllabus && parsed.syllabus.length > 0 ? parsed.syllabus : fallback.syllabus,
      tasks,
      tryoutDays: parsed.tryoutDays ?? {},
    };
  } catch {
    return makeStarterBundle();
  }
}

export interface LogDrillInput {
  subtes: SubtesCode;
  topicName: string;
  topicId?: string;
  bookId?: string;
  source: string;
  totalSoal: number;
  correctSoal: number;
  durationMinutes: number;
  fromAiLadder?: boolean;
  notes?: string;
}

interface AppContextValue {
  mode: 'cloud' | 'local';
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  usingLocalFallback: boolean;
  signInGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  continueLocalMode: () => void;
  getIdToken: () => Promise<string | null>;

  logicalToday: string;
  profile: UserProfile;
  todayLog: DailyLog;
  dailyLogs: Record<string, DailyLog>;
  drillSessions: DrillSession[];
  masteryLadders: MasteryLadder[];
  books: BookModule[];
  syllabus: SyllabusTopic[];
  tasks: TaskItem[];
  tryoutDays: Record<string, TryoutDay>;
  tryoutDateSet: Set<string>;

  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  setDayMode: (newMode: DayMode) => Promise<void>;
  logDrillSession: (input: LogDrillInput) => Promise<void>;
  startRewardTimer: () => Promise<void>;
  pauseRewardTimer: () => Promise<void>;
  toggleWorkout: (type?: string, durationMinutes?: number, forceDone?: boolean) => Promise<void>;
  saveReading: (pages: number, bookTitle: string, note: string) => Promise<void>;
  toggleTryoutChecklist: (key: 'simulationDone' | 'scoreLogged' | 'mistakesCaptured') => Promise<void>;
  toggleEvalChecklist: (key: 'mistakesReviewed' | 'weakRedrilled' | 'nextWeekPlanned') => Promise<void>;

  saveMasteryLadder: (ladder: MasteryLadder) => Promise<void>;
  toggleLadderSundayReview: (ladderId: string) => Promise<void>;
  deleteMasteryLadder: (ladderId: string) => Promise<void>;

  addBook: (book: Omit<BookModule, 'id' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<BookModule>;
  updateBook: (
    bookId: string,
    patch: Partial<
      Pick<
        BookModule,
        | 'title'
        | 'subtes'
        | 'unitType'
        | 'totalUnits'
        | 'completedUnits'
        | 'targetDate'
        | 'resourceUrl'
        | 'fileName'
        | 'fileSizeKb'
        | 'hasLocalFile'
      >
    >
  ) => Promise<void>;
  updateBookProgress: (bookId: string, completedUnits: number) => Promise<void>;
  deleteBook: (bookId: string) => Promise<void>;

  updateSyllabusTopic: (
    topicId: string,
    patch: Partial<Pick<SyllabusTopic, 'masteryStatus' | 'videoUrl' | 'aiNotes'>>
  ) => Promise<void>;

  addTask: (input: { title: string; category: TaskCategory; priority: TaskPriority; dueDate: string; notes: string }) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;

  addTryoutDay: (dateIso: string, label: string, notes?: string) => Promise<void>;
  removeTryoutDay: (dateIso: string) => Promise<void>;

  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => Promise<void>;
  resetAllLocalData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [usingLocalFallback, setUsingLocalFallback] = useState<boolean>(!isFirebaseConfigured);

  const [logicalToday, setLogicalToday] = useState<string>(() => getLogicalDate());
  const [bundle, setBundle] = useState<LocalBundle>(() => loadLocalBundle());

  const isCloud = Boolean(isFirebaseConfigured && user && db && !usingLocalFallback);

  // Check logical date rollover every 60 seconds (handles 04:00 WIB transition cleanly!)
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getLogicalDate();
      setLogicalToday((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Persist local bundle when in local mode
  useEffect(() => {
    if (!isCloud) {
      try {
        localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(bundle));
      } catch {
        // ignore quota errors
      }
    }
  }, [bundle, isCloud]);

  // Firebase Auth listener
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.email && fbUser.email.toLowerCase() !== ALLOWED_EMAIL) {
        setAuthError(
          `Akun ${fbUser.email} tidak diizinkan. Aplikasi pribadi ini terkunci khusus untuk ${ALLOWED_EMAIL}.`
        );
        await signOut(auth!);
        setUser(null);
      } else {
        setAuthError(null);
        setUser(fbUser);
        if (fbUser) setUsingLocalFallback(false);
      }
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Firestore Real-Time Listeners when signed in (Cloud Mode)
  const seededRef = useRef(false);
  useEffect(() => {
    if (!isCloud || !user || !db) return;
    const uid = user.uid;
    const firestore = db;

    const unsubs: Array<() => void> = [];

    // 1. Profile
    unsubs.push(
      onSnapshot(doc(firestore, 'users', uid), async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setBundle((prev) => ({ ...prev, profile: { ...createDefaultProfile(user.email || ALLOWED_EMAIL, user.displayName || 'Faisal'), ...data } }));
          if (!data.syllabusSeeded && !seededRef.current) {
            seededRef.current = true;
            const batch = writeBatch(firestore);
            for (const topic of buildInitialSyllabus()) {
              batch.set(doc(firestore, 'users', uid, 'syllabus', topic.id), cleanForFirestore(topic));
            }
            batch.set(doc(firestore, 'users', uid), { syllabusSeeded: true }, { merge: true });
            await batch.commit();
          }
        } else if (!seededRef.current) {
          seededRef.current = true;
          const initial = createDefaultProfile(user.email || ALLOWED_EMAIL, user.displayName || 'Faisal');
          initial.syllabusSeeded = true;
          const batch = writeBatch(firestore);
          batch.set(doc(firestore, 'users', uid), cleanForFirestore(initial, false));
          for (const topic of buildInitialSyllabus()) {
            batch.set(doc(firestore, 'users', uid, 'syllabus', topic.id), cleanForFirestore(topic));
          }
          await batch.commit();
        }
      })
    );

    // 2. Daily Logs
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'dailyLogs'), (snap) => {
        const logs: Record<string, DailyLog> = {};
        snap.forEach((d) => {
          logs[d.id] = d.data() as DailyLog;
        });
        setBundle((prev) => ({ ...prev, dailyLogs: logs }));
      })
    );

    // 3. Drill Sessions
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'drillSessions'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as DrillSession), id: d.id }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBundle((prev) => ({ ...prev, drillSessions: items }));
      })
    );

    // 4. Mastery Ladders
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'masteryLadders'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as MasteryLadder), id: d.id }))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setBundle((prev) => ({ ...prev, masteryLadders: items }));
      })
    );

    // 5. Books
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'books'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as BookModule), id: d.id }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        setBundle((prev) => ({ ...prev, books: items }));
      })
    );

    // 6. Syllabus
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'syllabus'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as SyllabusTopic), id: d.id }))
          .sort((a, b) => a.order - b.order);
        if (items.length > 0) {
          setBundle((prev) => ({ ...prev, syllabus: items }));
        }
      })
    );

    // 7. Tasks
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'tasks'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as TaskItem), id: d.id }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBundle((prev) => ({ ...prev, tasks: items }));
      })
    );

    // 8. Tryout Days
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'tryoutDays'), (snap) => {
        const map: Record<string, TryoutDay> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as TryoutDay;
        });
        setBundle((prev) => ({ ...prev, tryoutDays: map }));
      })
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [isCloud, user]);

  const tryoutDateSet = useMemo(() => new Set(Object.keys(bundle.tryoutDays)), [bundle.tryoutDays]);

  const todayLog = useMemo<DailyLog>(() => {
    const existing = bundle.dailyLogs[logicalToday];
    if (existing) return existing;
    const defaultMode = getDefaultDayMode(logicalToday, tryoutDateSet);
    return createEmptyDailyLog(logicalToday, defaultMode, bundle.profile);
  }, [bundle.dailyLogs, logicalToday, tryoutDateSet, bundle.profile]);

  const persistDailyLog = useCallback(
    async (nextLog: DailyLog) => {
      const updated = { ...nextLog, updatedAt: new Date().toISOString() };
      setBundle((prev) => ({
        ...prev,
        dailyLogs: { ...prev.dailyLogs, [updated.logicalDate]: updated },
      }));
      if (isCloud && user && db) {
        await setDoc(
          doc(db, 'users', user.uid, 'dailyLogs', updated.logicalDate),
          cleanForFirestore(updated, false)
        );
      }
    },
    [isCloud, user]
  );

  const signInGoogle = useCallback(async () => {
    if (!auth) return;
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal login dengan Google.');
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (auth) await signOut(auth);
    setUser(null);
  }, []);

  const continueLocalMode = useCallback(() => {
    setUsingLocalFallback(true);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const next: UserProfile = {
        ...bundle.profile,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({ ...prev, profile: next }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid), cleanForFirestore(next, false), { merge: true });
      }
    },
    [bundle.profile, isCloud, user]
  );

  const setDayMode = useCallback(
    async (newMode: DayMode) => {
      const newTarget = bundle.profile.dayModeDefaults[newMode];
      const allClearUnlocked = newTarget > 0 && todayLog.completedSoal >= newTarget;
      await persistDailyLog({
        ...todayLog,
        dayMode: newMode,
        targetSoal: newTarget,
        allClearUnlocked,
      });
    },
    [bundle.profile.dayModeDefaults, todayLog, persistDailyLog]
  );

  const logDrillSession = useCallback(
    async (input: LogDrillInput) => {
      const now = new Date().toISOString();
      const id = `drill_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const session: DrillSession = {
        id,
        logicalDate: logicalToday,
        subtes: input.subtes,
        topicId: input.topicId,
        topicName: input.topicName.trim() || `Latihan ${input.subtes}`,
        bookId: input.bookId || undefined,
        source: input.source.trim() || 'Mandiri',
        totalSoal: Math.max(1, Math.round(input.totalSoal)),
        correctSoal: Math.min(Math.max(0, Math.round(input.correctSoal)), Math.max(1, Math.round(input.totalSoal))),
        durationMinutes: Math.max(1, Math.round(input.durationMinutes)),
        fromAiLadder: Boolean(input.fromAiLadder),
        notes: input.notes?.trim() || '',
        createdAt: now,
      };

      // 1. Update drill sessions list
      setBundle((prev) => ({ ...prev, drillSessions: [session, ...prev.drillSessions] }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'drillSessions', id), cleanForFirestore(session));
      }

      // 2. Update Today's Daily Log (Dual-Track + Reward Wallet + Milestone + All Clear!)
      const newCompleted = todayLog.completedSoal + session.totalSoal;
      let addedReward = session.totalSoal * bundle.profile.rewardMinutesPerSoal;
      let milestoneAwarded = todayLog.milestoneAwarded;

      if (!milestoneAwarded && newCompleted >= bundle.profile.milestoneSoal) {
        addedReward += bundle.profile.milestoneBonusMinutes;
        milestoneAwarded = true;
      }
      if (session.fromAiLadder) {
        addedReward += bundle.profile.ladderBonusMinutes;
      }

      const allClearUnlocked =
        todayLog.targetSoal > 0 && newCompleted >= todayLog.targetSoal;

      await persistDailyLog({
        ...todayLog,
        completedSoal: newCompleted,
        earnedRewardMinutes: Math.round((todayLog.earnedRewardMinutes + addedReward) * 10) / 10,
        milestoneAwarded,
        allClearUnlocked,
      });

      // 3. Dual-Track Sync: Increment linked Book / E-Module progress!
      if (session.bookId) {
        const targetBook = bundle.books.find((b) => b.id === session.bookId);
        if (targetBook) {
          const delta = targetBook.unitType === 'soal' ? session.totalSoal : 1;
          const nextDone = Math.min(targetBook.totalUnits, targetBook.completedUnits + delta);
          const updatedBook: BookModule = {
            ...targetBook,
            completedUnits: nextDone,
            status: nextDone >= targetBook.totalUnits ? 'completed' : 'active',
            updatedAt: now,
          };
          setBundle((prev) => ({
            ...prev,
            books: prev.books.map((b) => (b.id === updatedBook.id ? updatedBook : b)),
          }));
          if (isCloud && user && db) {
            await setDoc(doc(db, 'users', user.uid, 'books', updatedBook.id), cleanForFirestore(updatedBook));
          }
        }
      }
    },
    [logicalToday, todayLog, bundle.profile, bundle.books, isCloud, user, persistDailyLog]
  );

  const startRewardTimer = useCallback(async () => {
    const { remainingSeconds, usedSeconds } = computeRemainingRewardSeconds(todayLog);
    if (remainingSeconds <= 0 && !todayLog.allClearUnlocked) return;
    if (todayLog.activeTimer.running) return;
    await persistDailyLog({
      ...todayLog,
      activeTimer: {
        running: true,
        startedAt: Date.now(),
        baseUsedSeconds: usedSeconds,
      },
    });
  }, [todayLog, persistDailyLog]);

  const pauseRewardTimer = useCallback(async () => {
    if (!todayLog.activeTimer.running) return;
    const { usedSeconds } = computeRemainingRewardSeconds(todayLog);
    await persistDailyLog({
      ...todayLog,
      usedRewardMinutes: Math.round((usedSeconds / 60) * 10) / 10,
      activeTimer: {
        running: false,
        startedAt: null,
        baseUsedSeconds: usedSeconds,
      },
    });
  }, [todayLog, persistDailyLog]);

  const toggleWorkout = useCallback(
    async (type?: string, durationMinutes?: number, forceDone?: boolean) => {
      const nextDone = forceDone !== undefined ? forceDone : !todayLog.workout.done;
      const bonusDelta =
        nextDone && !todayLog.workout.done
          ? bundle.profile.workoutBonusMinutes
          : !nextDone && todayLog.workout.done
            ? -bundle.profile.workoutBonusMinutes
            : 0;
      await persistDailyLog({
        ...todayLog,
        earnedRewardMinutes: Math.max(0, todayLog.earnedRewardMinutes + bonusDelta),
        workout: {
          done: nextDone,
          type: type ?? todayLog.workout.type,
          durationMinutes: durationMinutes ?? todayLog.workout.durationMinutes,
        },
      });
    },
    [todayLog, bundle.profile.workoutBonusMinutes, persistDailyLog]
  );

  const saveReading = useCallback(
    async (pages: number, bookTitle: string, note: string) => {
      const safePages = Math.max(0, Math.round(pages));
      const nowDone = safePages >= todayLog.reading.targetPages;
      const wasDone = todayLog.reading.done;
      const bonusDelta =
        nowDone && !wasDone
          ? bundle.profile.readingBonusMinutes
          : !nowDone && wasDone
            ? -bundle.profile.readingBonusMinutes
            : 0;

      await persistDailyLog({
        ...todayLog,
        earnedRewardMinutes: Math.max(0, todayLog.earnedRewardMinutes + bonusDelta),
        reading: {
          ...todayLog.reading,
          done: nowDone,
          pages: safePages,
          bookTitle: bookTitle.trim(),
          note: note.trim(),
        },
      });
    },
    [todayLog, bundle.profile.readingBonusMinutes, persistDailyLog]
  );

  const toggleTryoutChecklist = useCallback(
    async (key: 'simulationDone' | 'scoreLogged' | 'mistakesCaptured') => {
      const cur = todayLog.tryoutChecklist ?? {
        simulationDone: false,
        scoreLogged: false,
        mistakesCaptured: false,
      };
      const next = { ...cur, [key]: !cur[key] };
      const allDone = next.simulationDone && next.scoreLogged && next.mistakesCaptured;
      await persistDailyLog({
        ...todayLog,
        tryoutChecklist: next,
        allClearUnlocked: todayLog.dayMode === 'tryout_day' ? allDone : todayLog.allClearUnlocked,
      });
    },
    [todayLog, persistDailyLog]
  );

  const toggleEvalChecklist = useCallback(
    async (key: 'mistakesReviewed' | 'weakRedrilled' | 'nextWeekPlanned') => {
      const cur = todayLog.evalChecklist ?? {
        mistakesReviewed: false,
        weakRedrilled: false,
        nextWeekPlanned: false,
      };
      const next = { ...cur, [key]: !cur[key] };
      const allDone = next.mistakesReviewed && next.weakRedrilled && next.nextWeekPlanned;
      await persistDailyLog({
        ...todayLog,
        evalChecklist: next,
        allClearUnlocked: todayLog.dayMode === 'sunday_eval' ? allDone : todayLog.allClearUnlocked,
      });
    },
    [todayLog, persistDailyLog]
  );

  const saveMasteryLadder = useCallback(
    async (ladder: MasteryLadder) => {
      const updated = { ...ladder, updatedAt: new Date().toISOString() };
      setBundle((prev) => {
        const exists = prev.masteryLadders.some((l) => l.id === updated.id);
        return {
          ...prev,
          masteryLadders: exists
            ? prev.masteryLadders.map((l) => (l.id === updated.id ? updated : l))
            : [updated, ...prev.masteryLadders],
        };
      });
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'masteryLadders', updated.id), cleanForFirestore(updated));
      }
    },
    [isCloud, user]
  );

  const toggleLadderSundayReview = useCallback(
    async (ladderId: string) => {
      const found = bundle.masteryLadders.find((l) => l.id === ladderId);
      if (!found) return;
      await saveMasteryLadder({ ...found, needsSundayReview: !found.needsSundayReview });
    },
    [bundle.masteryLadders, saveMasteryLadder]
  );

  const deleteMasteryLadder = useCallback(
    async (ladderId: string) => {
      setBundle((prev) => ({
        ...prev,
        masteryLadders: prev.masteryLadders.filter((l) => l.id !== ladderId),
      }));
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'masteryLadders', ladderId));
      }
    },
    [isCloud, user]
  );

  const addBook = useCallback(
    async (input: Omit<BookModule, 'id' | 'createdAt' | 'updatedAt' | 'status'>): Promise<BookModule> => {
      const now = new Date().toISOString();
      const id = `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: BookModule = {
        ...input,
        id,
        status: input.completedUnits >= input.totalUnits ? 'completed' : 'active',
        createdAt: now,
        updatedAt: now,
      };
      setBundle((prev) => ({ ...prev, books: [...prev.books, item] }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'books', id), cleanForFirestore(item));
      }
      return item;
    },
    [isCloud, user]
  );

  const updateBook = useCallback(
    async (
      bookId: string,
      patch: Partial<
        Pick<
          BookModule,
          | 'title'
          | 'subtes'
          | 'unitType'
          | 'totalUnits'
          | 'completedUnits'
          | 'targetDate'
          | 'resourceUrl'
          | 'fileName'
          | 'fileSizeKb'
          | 'hasLocalFile'
        >
      >
    ) => {
      const target = bundle.books.find((b) => b.id === bookId);
      if (!target) return;
      const nextTotal = Math.max(1, Math.round(patch.totalUnits ?? target.totalUnits));
      const nextCompleted = Math.max(
        0,
        Math.min(nextTotal, Math.round(patch.completedUnits ?? target.completedUnits))
      );
      const updated: BookModule = {
        ...target,
        ...patch,
        totalUnits: nextTotal,
        completedUnits: nextCompleted,
        status: nextCompleted >= nextTotal ? 'completed' : 'active',
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        books: prev.books.map((b) => (b.id === bookId ? updated : b)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'books', bookId), cleanForFirestore(updated));
      }
    },
    [bundle.books, isCloud, user]
  );

  const updateBookProgress = useCallback(
    async (bookId: string, completedUnits: number) => {
      await updateBook(bookId, { completedUnits });
    },
    [updateBook]
  );

  const deleteBook = useCallback(
    async (bookId: string) => {
      setBundle((prev) => ({ ...prev, books: prev.books.filter((b) => b.id !== bookId) }));
      await deleteModuleFile(bookId);
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'books', bookId));
      }
    },
    [isCloud, user]
  );

  const updateSyllabusTopic = useCallback(
    async (
      topicId: string,
      patch: Partial<Pick<SyllabusTopic, 'masteryStatus' | 'videoUrl' | 'aiNotes'>>
    ) => {
      const target = bundle.syllabus.find((s) => s.id === topicId);
      if (!target) return;
      const updated: SyllabusTopic = {
        ...target,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        syllabus: prev.syllabus.map((s) => (s.id === topicId ? updated : s)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'syllabus', topicId), cleanForFirestore(updated));
      }
    },
    [bundle.syllabus, isCloud, user]
  );

  const addTask = useCallback(
    async (input: {
      title: string;
      category: TaskCategory;
      priority: TaskPriority;
      dueDate: string;
      notes: string;
    }) => {
      const now = new Date().toISOString();
      const id = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: TaskItem = {
        id,
        title: input.title.trim(),
        category: input.category,
        priority: input.priority,
        dueDate: input.dueDate,
        done: false,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      setBundle((prev) => ({ ...prev, tasks: [item, ...prev.tasks] }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'tasks', id), cleanForFirestore(item));
      }
    },
    [isCloud, user]
  );

  const toggleTask = useCallback(
    async (taskId: string) => {
      const target = bundle.tasks.find((t) => t.id === taskId);
      if (!target) return;
      const updated: TaskItem = {
        ...target,
        done: !target.done,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? updated : t)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'tasks', taskId), cleanForFirestore(updated));
      }
    },
    [bundle.tasks, isCloud, user]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      setBundle((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }));
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'tasks', taskId));
      }
    },
    [isCloud, user]
  );

  const addTryoutDay = useCallback(
    async (dateIso: string, label: string, notes = '') => {
      const item: TryoutDay = {
        date: dateIso,
        label: label.trim() || 'Tryout UTBK-SNBT',
        evaluated: false,
        notes: notes.trim(),
        createdAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        tryoutDays: { ...prev.tryoutDays, [dateIso]: item },
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'tryoutDays', dateIso), cleanForFirestore(item, false));
      }
      if (dateIso === logicalToday && todayLog.dayMode !== 'tryout_day') {
        await persistDailyLog({
          ...todayLog,
          dayMode: 'tryout_day',
          targetSoal: 0,
        });
      }
    },
    [isCloud, user, logicalToday, todayLog, persistDailyLog]
  );

  const removeTryoutDay = useCallback(
    async (dateIso: string) => {
      const remainingSet = new Set(Object.keys(bundle.tryoutDays).filter((d) => d !== dateIso));
      setBundle((prev) => {
        const next = { ...prev.tryoutDays };
        delete next[dateIso];
        return { ...prev, tryoutDays: next };
      });
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'tryoutDays', dateIso));
      }
      if (dateIso === logicalToday && todayLog.dayMode === 'tryout_day') {
        const restoredMode = getDefaultDayMode(logicalToday, remainingSet);
        const restoredTarget = bundle.profile.dayModeDefaults[restoredMode];
        await persistDailyLog({
          ...todayLog,
          dayMode: restoredMode,
          targetSoal: restoredTarget,
          allClearUnlocked: restoredTarget > 0 && todayLog.completedSoal >= restoredTarget,
        });
      }
    },
    [bundle.tryoutDays, bundle.profile.dayModeDefaults, isCloud, user, logicalToday, todayLog, persistDailyLog]
  );

  const exportBackupJson = useCallback(() => JSON.stringify(bundle, null, 2), [bundle]);

  const importBackupJson = useCallback(
    async (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as Partial<LocalBundle>;
      if (!parsed || !parsed.profile) throw new Error('File backup tidak valid.');
      const fresh = makeStarterBundle();
      setBundle({
        profile: { ...fresh.profile, ...parsed.profile },
        dailyLogs: parsed.dailyLogs ?? fresh.dailyLogs,
        drillSessions: parsed.drillSessions ?? [],
        masteryLadders: parsed.masteryLadders ?? [],
        books: parsed.books ?? [],
        syllabus: parsed.syllabus && parsed.syllabus.length > 0 ? parsed.syllabus : fresh.syllabus,
        tasks: parsed.tasks ?? [],
        tryoutDays: parsed.tryoutDays ?? {},
      });
    },
    []
  );

  const resetAllLocalData = useCallback(async () => {
    await clearAllModuleFiles();
    const fresh = makeStarterBundle();
    setBundle(fresh);
    try {
      localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(fresh));
      localStorage.setItem(DUMMY_CLEANUP_FLAG, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const value: AppContextValue = {
    mode: isCloud ? 'cloud' : 'local',
    user,
    authLoading,
    authError,
    usingLocalFallback,
    signInGoogle,
    signOutUser,
    continueLocalMode,
    getIdToken,
    logicalToday,
    profile: bundle.profile,
    todayLog,
    dailyLogs: bundle.dailyLogs,
    drillSessions: bundle.drillSessions,
    masteryLadders: bundle.masteryLadders,
    books: bundle.books,
    syllabus: bundle.syllabus,
    tasks: bundle.tasks,
    tryoutDays: bundle.tryoutDays,
    tryoutDateSet,
    updateProfile,
    setDayMode,
    logDrillSession,
    startRewardTimer,
    pauseRewardTimer,
    toggleWorkout,
    saveReading,
    toggleTryoutChecklist,
    toggleEvalChecklist,
    saveMasteryLadder,
    toggleLadderSundayReview,
    deleteMasteryLadder,
    addBook,
    updateBook,
    updateBookProgress,
    deleteBook,
    updateSyllabusTopic,
    addTask,
    toggleTask,
    deleteTask,
    addTryoutDay,
    removeTryoutDay,
    exportBackupJson,
    importBackupJson,
    resetAllLocalData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
