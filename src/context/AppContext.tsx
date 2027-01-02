import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import {
  detectAutoDayType,
  getLogicalDate,
  getWeekId,
} from '../lib/logicalDate';
import {
  clearDriveAccessToken,
  deleteFileFromDrive,
  fetchSilentServerDriveToken,
  getDriveAccessToken,
  saveDriveAccessToken,
} from '../lib/googleDrive';
import { clearAllModuleFiles, deleteModuleFile } from '../lib/pdfStore';
import type {
  AutoDayType,
  BankResource,
  DailyProgress,
  MistakeItem,
  MistakeSource,
  QuizQuestion,
  QuizSession,
  SubtesCode,
  TryoutDay,
  UserProfile,
  WebPushSubRecord,
  WeeklyPlan,
} from '../types/models';

const LOCAL_STORE_V2_KEY = 'fpa_v2_state';
const ALLOWED_EMAIL = 'faisalworkwithai@gmail.com';

function cleanForFirestore<T extends object>(obj: T, stripId = true): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (stripId && k === 'id') continue;
    if (k === 'lastExecutionId') continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export function createDefaultProfile(
  email = ALLOWED_EMAIL,
  displayName = 'Faisal'
): UserProfile {
  return {
    displayName,
    email,
    targetPtn: 'PTN Impian 2027',
    targetScore: 700,
    targetFinishDate: '2027-02-28',
    utbkDate: '2027-04-21',
    defaultDailyTarget: 50,
    cooldownMinutes: 120,
    activeHourStart: 6,
    activeHourEnd: 23,
    parentWhyAnchor: {
      headline: 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.',
      reasons: [
        'Orang tua sudah kerja keras & berdoa buat masa depanku — jangan cuma nangis nonton reels tanpa aksi.',
        'Setiap 10 soal hari ini adalah langkah nyata keluar dari rasa kosong dan penyesalan.',
        'April 2027 sebentar lagi: lebih baik capek sekarang daripada nyesel pas buka pengumuman.',
      ],
      tone: 'balanced',
    },
    telegramChatId: '',
    webPushSubscriptions: [],
    lastActiveAt: '',
    lastNudgeAt: '',
    recentNudgeSnippets: [],
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyDailyProgress(
  logicalDate: string,
  targetSoal: number
): DailyProgress {
  return {
    logicalDate,
    weekId: getWeekId(logicalDate),
    targetSoal,
    completedSoal: 0,
    correctSoal: 0,
    overdriveSoal: 0,
    cooldownEndsAt: null,
    cooldownBypassed: false,
    subtesStats: {},
    updatedAt: new Date().toISOString(),
  };
}

interface LocalBundleV2 {
  profile: UserProfile;
  dailyProgress: Record<string, DailyProgress>;
  quizSessions: QuizSession[];
  mistakes: MistakeItem[];
  weeklyPlans: Record<string, WeeklyPlan>;
  resources: BankResource[];
  tryoutDays: Record<string, TryoutDay>;
}

function makeFreshBundle(): LocalBundleV2 {
  const profile = createDefaultProfile();
  return {
    profile,
    dailyProgress: {},
    quizSessions: [],
    mistakes: [],
    weeklyPlans: {},
    resources: [],
    tryoutDays: {},
  };
}

function loadLocalBundle(): LocalBundleV2 {
  try {
    const raw = localStorage.getItem(LOCAL_STORE_V2_KEY);
    if (!raw) return makeFreshBundle();
    const parsed = JSON.parse(raw) as Partial<LocalBundleV2>;
    const fresh = makeFreshBundle();
    return {
      profile: {
        ...fresh.profile,
        ...(parsed.profile ?? {}),
        parentWhyAnchor: {
          ...fresh.profile.parentWhyAnchor,
          ...(parsed.profile?.parentWhyAnchor ?? {}),
        },
      },
      dailyProgress: parsed.dailyProgress ?? {},
      quizSessions: parsed.quizSessions ?? [],
      mistakes: parsed.mistakes ?? [],
      weeklyPlans: parsed.weeklyPlans ?? {},
      resources: parsed.resources ?? [],
      tryoutDays: parsed.tryoutDays ?? {},
    };
  } catch {
    return makeFreshBundle();
  }
}

interface AppContextValue {
  mode: 'cloud' | 'local';
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  cloudSyncStatus: 'idle' | 'connected' | 'error';
  cloudSyncError: string | null;
  cloudDocKeys: string[];
  usingLocalFallback: boolean;
  driveAccessToken: string | null;

  signInGoogle: () => Promise<string | null>;
  connectGoogleDrive: () => Promise<string | null>;
  signOutUser: () => Promise<void>;
  continueLocalMode: () => void;
  getIdToken: () => Promise<string | null>;

  logicalToday: string;
  currentWeekId: string;
  autoDayType: AutoDayType;
  profile: UserProfile;
  todayProgress: DailyProgress;
  todayFocusSubtes: SubtesCode[];
  todayFocusNote: string;
  dailyProgress: Record<string, DailyProgress>;
  quizSessions: QuizSession[];
  mistakes: MistakeItem[];
  weeklyPlans: Record<string, WeeklyPlan>;
  resources: BankResource[];
  tryoutDays: Record<string, TryoutDay>;
  tryoutDateSet: Set<string>;

  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  saveQuizSession: (session: QuizSession) => Promise<void>;
  recordQuizAnswer: (
    session: QuizSession,
    question: QuizQuestion,
    selectedOption: 'A' | 'B' | 'C' | 'D' | 'E'
  ) => Promise<QuizSession>;
  overrideQuestionKey: (
    session: QuizSession,
    questionId: string,
    verifiedOption: 'A' | 'B' | 'C' | 'D' | 'E',
    correctedExplanationMd: string
  ) => Promise<QuizSession>;
  bypassCooldownOverdrive: () => Promise<void>;
  saveTryoutToday: (score: number | undefined, note: string) => Promise<void>;

  addManualMistake: (input: {
    subtes: SubtesCode;
    topicName: string;
    source: MistakeSource;
    sourceLabel: string;
    questionMarkdown: string;
    coreConceptMd: string;
    correctAnswerNote: string;
    userNote: string;
  }) => Promise<MistakeItem>;
  toggleMistakeReviewed: (id: string) => Promise<void>;
  incrementMistakeEscalated: (id: string) => Promise<void>;
  deleteMistake: (id: string) => Promise<void>;

  saveWeeklyPlan: (plan: WeeklyPlan) => Promise<void>;

  addResource: (
    input: Omit<BankResource, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<BankResource>;
  updateResource: (
    id: string,
    patch: Partial<Omit<BankResource, 'id' | 'createdAt'>>
  ) => Promise<void>;
  deleteResource: (id: string) => Promise<void>;

  addTryoutDay: (dateIso: string, label: string, notes?: string) => Promise<void>;
  removeTryoutDay: (dateIso: string) => Promise<void>;

  saveWebPushSubscription: (sub: WebPushSubRecord) => Promise<void>;
  removeWebPushSubscription: (endpoint: string) => Promise<void>;

  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => Promise<void>;
  resetAllLocalData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'connected' | 'error'>('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudDocKeys, setCloudDocKeys] = useState<string[]>([]);
  const [usingLocalFallback, setUsingLocalFallback] = useState<boolean>(!isFirebaseConfigured);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() => getDriveAccessToken());

  const [logicalToday, setLogicalToday] = useState<string>(() => getLogicalDate());
  const [bundle, setBundle] = useState<LocalBundleV2>(() => loadLocalBundle());

  const isCloud = Boolean(isFirebaseConfigured && user && db && !usingLocalFallback);

  // Auto-rollover logical date at 04:00 WIB
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getLogicalDate();
      setLogicalToday((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Persist local state when offline / pre-Firebase
  useEffect(() => {
    if (!isCloud) {
      try {
        localStorage.setItem(LOCAL_STORE_V2_KEY, JSON.stringify(bundle));
      } catch {
        // ignore quota errors
      }
    }
  }, [bundle, isCloud]);

  // Firebase Auth listener + Redirect Result handler locked strictly to faisalworkwithai@gmail.com
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }

    // Capture Google OAuth + Drive 5 TB token when returning from signInWithRedirect
    void getRedirectResult(auth)
      .then((result) => {
        if (result) {
          const cred = GoogleAuthProvider.credentialFromResult(result);
          if (cred?.accessToken) {
            saveDriveAccessToken(cred.accessToken);
            setDriveAccessToken(cred.accessToken);
          }
        }
      })
      .catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Gagal menyelesaikan login Google.');
      });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.email && fbUser.email.toLowerCase() !== ALLOWED_EMAIL) {
        setAuthError(
          `Akun ${fbUser.email} tidak diizinkan. Aplikasi ini dikunci khusus untuk ${ALLOWED_EMAIL}.`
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

  // Real-Time Firestore Listeners when signed into Cloud Mode
  useEffect(() => {
    if (!isCloud || !user || !db) {
      setCloudSyncStatus('idle');
      setCloudSyncError(null);
      setCloudDocKeys([]);
      return;
    }
    const uid = user.uid;
    const firestore = db;
    const unsubs: Array<() => void> = [];

    // 1. User Profile
    unsubs.push(
      onSnapshot(
        doc(firestore, 'users', uid),
        async (snap) => {
          setCloudSyncStatus('connected');
          setCloudSyncError(null);
          if (snap.exists()) {
            const rawObj = snap.data() as Record<string, unknown>;
            setCloudDocKeys(Object.keys(rawObj));
            const data = rawObj as Partial<UserProfile>;
            const defaults = createDefaultProfile(
              (user.email || ALLOWED_EMAIL).toLowerCase(),
              user.displayName || 'Faisal'
            );
            setBundle((prev) => ({
              ...prev,
              profile: {
                ...defaults,
                ...data,
                parentWhyAnchor: {
                  ...defaults.parentWhyAnchor,
                  ...(data.parentWhyAnchor ?? {}),
                },
              },
            }));
          } else {
            const initial = createDefaultProfile(
              (user.email || ALLOWED_EMAIL).toLowerCase(),
              user.displayName || 'Faisal'
            );
            try {
              await setDoc(doc(firestore, 'users', uid), cleanForFirestore(initial, false));
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Gagal inisialisasi profil Firestore.';
              setCloudSyncStatus('error');
              setCloudSyncError(`Init write: ${msg}`);
              console.error('Failed to initialize Firestore user profile:', err);
            }
          }
        },
        (err) => {
          setCloudSyncStatus('error');
          setCloudSyncError(`Read: ${err.message}`);
          console.error('Firestore profile listener error:', err);
        }
      )
    );

    // 2. Daily Progress
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'dailyProgress'), (snap) => {
        const map: Record<string, DailyProgress> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as DailyProgress;
        });
        setBundle((prev) => ({ ...prev, dailyProgress: map }));
      })
    );

    // 3. Quiz Sessions
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'quizSessions'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as QuizSession), id: d.id }))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setBundle((prev) => ({ ...prev, quizSessions: items }));
      })
    );

    // 4. Mistakes
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'mistakes'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as MistakeItem), id: d.id }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBundle((prev) => ({ ...prev, mistakes: items }));
      })
    );

    // 5. Weekly Plans
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'weeklyPlans'), (snap) => {
        const map: Record<string, WeeklyPlan> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as WeeklyPlan;
        });
        setBundle((prev) => ({ ...prev, weeklyPlans: map }));
      })
    );

    // 6. Bank Resources
    unsubs.push(
      onSnapshot(collection(firestore, 'users', uid, 'resources'), (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as BankResource), id: d.id }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setBundle((prev) => ({ ...prev, resources: items }));
      })
    );

    // 7. Tryout Days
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

  const currentWeekId = useMemo(() => getWeekId(logicalToday), [logicalToday]);
  const tryoutDateSet = useMemo(() => new Set(Object.keys(bundle.tryoutDays)), [bundle.tryoutDays]);
  const autoDayType = useMemo(
    () => detectAutoDayType(logicalToday, tryoutDateSet),
    [logicalToday, tryoutDateSet]
  );

  // Pull today's focus & target automatically from locked WeeklyPlan if present!
  const todayPlannedDay = useMemo(() => {
    const activePlan = bundle.weeklyPlans[currentWeekId];
    if (!activePlan) return null;
    return activePlan.dailyTargets.find((d) => d.dateIso === logicalToday) ?? null;
  }, [bundle.weeklyPlans, currentWeekId, logicalToday]);

  const todayTargetSoal = useMemo(() => {
    if (autoDayType !== 'drill') return 0;
    return todayPlannedDay?.targetSoal ?? bundle.profile.defaultDailyTarget;
  }, [autoDayType, todayPlannedDay, bundle.profile.defaultDailyTarget]);

  const todayProgress = useMemo<DailyProgress>(() => {
    const existing = bundle.dailyProgress[logicalToday];
    if (existing) {
      return {
        ...existing,
        targetSoal: existing.targetSoal || todayTargetSoal,
      };
    }
    return createEmptyDailyProgress(logicalToday, todayTargetSoal);
  }, [bundle.dailyProgress, logicalToday, todayTargetSoal]);

  const persistDailyProgress = useCallback(
    async (next: DailyProgress) => {
      const updated = { ...next, updatedAt: new Date().toISOString() };
      setBundle((prev) => ({
        ...prev,
        dailyProgress: { ...prev.dailyProgress, [updated.logicalDate]: updated },
      }));
      if (isCloud && user && db) {
        await setDoc(
          doc(db, 'users', user.uid, 'dailyProgress', updated.logicalDate),
          cleanForFirestore(updated, false)
        );
      }
    },
    [isCloud, user]
  );

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const prevProfile = bundle.profile;
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      const rawFinish = String(patch.targetFinishDate ?? prevProfile.targetFinishDate ?? '2027-02-28').trim();
      const rawUtbk = String(patch.utbkDate ?? prevProfile.utbkDate ?? '2027-04-21').trim();
      const rawAnchor = patch.parentWhyAnchor ?? prevProfile.parentWhyAnchor;
      const rawSubs = patch.webPushSubscriptions ?? prevProfile.webPushSubscriptions ?? [];
      const cleanSubs: WebPushSubRecord[] = rawSubs
        .filter((s) => s && typeof s.endpoint === 'string' && typeof s.p256dh === 'string' && typeof s.auth === 'string')
        .slice(-10)
        .map((s) => ({
          endpoint: s.endpoint.trim(),
          p256dh: s.p256dh.trim(),
          auth: s.auth.trim(),
          deviceLabel: String(s.deviceLabel || 'Device').trim().slice(0, 100),
          createdAt: typeof s.createdAt === 'string' && s.createdAt.length >= 19 ? s.createdAt : new Date().toISOString(),
        }));

      const merged: UserProfile = {
        displayName:
          (patch.displayName ?? prevProfile.displayName ?? user?.displayName ?? 'Faisal')
            .trim()
            .slice(0, 100) || 'Faisal',
        email: (user?.email || patch.email || prevProfile.email || ALLOWED_EMAIL).toLowerCase(),
        targetPtn: String(patch.targetPtn ?? prevProfile.targetPtn ?? 'PTN Impian 2027').trim().slice(0, 120),
        targetScore: Math.max(0, Math.min(1000, Math.round(Number(patch.targetScore ?? prevProfile.targetScore) || 700))),
        targetFinishDate: dateRe.test(rawFinish) ? rawFinish : '2027-02-28',
        utbkDate: dateRe.test(rawUtbk) ? rawUtbk : '2027-04-21',
        defaultDailyTarget: Math.max(
          1,
          Math.min(500, Math.round(Number(patch.defaultDailyTarget ?? prevProfile.defaultDailyTarget) || 50))
        ),
        cooldownMinutes: Math.max(
          0,
          Math.min(1440, Math.round(Number(patch.cooldownMinutes ?? prevProfile.cooldownMinutes) || 120))
        ),
        activeHourStart: Math.max(
          0,
          Math.min(24, Math.round(Number(patch.activeHourStart ?? prevProfile.activeHourStart ?? 6)))
        ),
        activeHourEnd: Math.max(
          0,
          Math.min(24, Math.round(Number(patch.activeHourEnd ?? prevProfile.activeHourEnd ?? 23)))
        ),
        parentWhyAnchor: {
          headline: String(rawAnchor?.headline || 'Bikin orang tua tersenyum bangga pas pengumuman SNBT 2027.')
            .trim()
            .slice(0, 300),
          reasons: Array.isArray(rawAnchor?.reasons)
            ? rawAnchor.reasons.map((r) => String(r).trim().slice(0, 300)).filter(Boolean).slice(0, 10)
            : [],
          tone:
            rawAnchor?.tone === 'strict' ||
            rawAnchor?.tone === 'brutal' ||
            rawAnchor?.tone === 'heartfelt' ||
            rawAnchor?.tone === 'balanced'
              ? rawAnchor.tone
              : 'balanced',
        },
        telegramChatId: String(patch.telegramChatId ?? prevProfile.telegramChatId ?? '').trim().slice(0, 64),
        webPushSubscriptions: cleanSubs,
        lastActiveAt:
          typeof (patch.lastActiveAt ?? prevProfile.lastActiveAt) === 'string' &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(patch.lastActiveAt ?? prevProfile.lastActiveAt))
            ? String(patch.lastActiveAt ?? prevProfile.lastActiveAt).slice(0, 40)
            : '',
        lastNudgeAt:
          typeof (patch.lastNudgeAt ?? prevProfile.lastNudgeAt) === 'string' &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(patch.lastNudgeAt ?? prevProfile.lastNudgeAt))
            ? String(patch.lastNudgeAt ?? prevProfile.lastNudgeAt).slice(0, 40)
            : '',
        recentNudgeSnippets: Array.isArray(patch.recentNudgeSnippets ?? prevProfile.recentNudgeSnippets)
          ? (patch.recentNudgeSnippets ?? prevProfile.recentNudgeSnippets)
              .map((s) => String(s).slice(0, 500))
              .slice(-20)
          : [],
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({ ...prev, profile: merged }));
      if (isCloud && user && db) {
        try {
          await new Promise<void>((resolve, reject) => {
            const timer = window.setTimeout(
              () =>
                reject(
                  new Error(
                    'Timeout menyimpan ke Firestore (12 dtk). Koneksi iPhone ke server Firestore terhambat — pastikan Wi-Fi normal dan tidak memakai VPN/Private DNS blokir.'
                  )
                ),
              12000
            );
            // Full clean write (no merge: true) so stale/server-only keys can never trip hasOnly rules
            setDoc(doc(db!, 'users', user.uid), merged)
              .then(() => {
                window.clearTimeout(timer);
                resolve();
              })
              .catch((err) => {
                window.clearTimeout(timer);
                reject(err);
              });
          });
          setCloudSyncStatus('connected');
          setCloudSyncError(null);
        } catch (err) {
          setBundle((prev) => ({ ...prev, profile: prevProfile }));
          throw err;
        }
      }
    },
    [bundle.profile, isCloud, user]
  );

  const signInGoogle = useCallback(async (): Promise<string | null> => {
    if (!auth) return null;
    setAuthError(null);

    // If popup API is blocked/overridden (e.g. extension, in-app browser, or iOS standalone PWA), use redirect directly
    const canPopup = typeof window !== 'undefined' && typeof window.open === 'function';
    if (!canPopup) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (cred?.accessToken) {
        saveDriveAccessToken(cred.accessToken);
        setDriveAccessToken(cred.accessToken);
        return cred.accessToken;
      }
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const code = (err as { code?: string })?.code || '';
      const shouldFallbackRedirect =
        msg.includes('window.open') ||
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request';

      if (shouldFallbackRedirect) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return null;
        } catch (redirErr) {
          setAuthError(redirErr instanceof Error ? redirErr.message : 'Gagal login redirect Google.');
          return null;
        }
      }
      setAuthError(msg || 'Gagal masuk dengan Google.');
      return null;
    }
  }, []);

  const refreshDriveTokenSilently = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    const cached = getDriveAccessToken();
    if (cached) {
      setDriveAccessToken(cached);
      return cached;
    }
    try {
      const idToken = await user.getIdToken();
      const res = await fetchSilentServerDriveToken(idToken);
      if (res.accessToken) {
        setDriveAccessToken(res.accessToken);
        return res.accessToken;
      }
    } catch {
      // silent fallback
    }
    return null;
  }, [user]);

  // Auto-keep Google Drive 5 TB connected silently across refreshes, tabs & sessions for faisalworkwithai@gmail.com
  useEffect(() => {
    if (!isCloud || !user) return;
    void refreshDriveTokenSilently();

    const intervalId = window.setInterval(() => {
      void refreshDriveTokenSilently();
    }, 45 * 60_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshDriveTokenSilently();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isCloud, user, refreshDriveTokenSilently]);

  const connectGoogleDrive = useCallback(async (): Promise<string | null> => {
    const silent = await refreshDriveTokenSilently();
    if (silent) return silent;
    if (auth) {
      return signInGoogle();
    }
    return null;
  }, [refreshDriveTokenSilently, signInGoogle]);

  const signOutUser = useCallback(async () => {
    clearDriveAccessToken();
    setDriveAccessToken(null);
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

  const saveQuizSession = useCallback(
    async (session: QuizSession) => {
      const updated = { ...session, updatedAt: new Date().toISOString() };
      setBundle((prev) => {
        const exists = prev.quizSessions.some((s) => s.id === updated.id);
        return {
          ...prev,
          quizSessions: exists
            ? prev.quizSessions.map((s) => (s.id === updated.id ? updated : s))
            : [updated, ...prev.quizSessions],
        };
      });
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'quizSessions', updated.id), cleanForFirestore(updated));
      }
    },
    [isCloud, user]
  );

  const addManualMistake = useCallback(
    async (input: {
      subtes: SubtesCode;
      topicName: string;
      source: MistakeSource;
      sourceLabel: string;
      questionMarkdown: string;
      coreConceptMd: string;
      correctAnswerNote: string;
      userNote: string;
    }): Promise<MistakeItem> => {
      const now = new Date().toISOString();
      const id = `mst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: MistakeItem = {
        id,
        logicalDate: logicalToday,
        weekId: currentWeekId,
        subtes: input.subtes,
        topicName: input.topicName.trim() || `Soal ${input.subtes}`,
        source: input.source,
        sourceLabel: input.sourceLabel.trim() || 'Input Manual',
        questionMarkdown: input.questionMarkdown.trim(),
        coreConceptMd: input.coreConceptMd.trim(),
        correctAnswerNote: input.correctAnswerNote.trim(),
        userNote: input.userNote.trim(),
        reviewed: false,
        escalatedCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      setBundle((prev) => ({ ...prev, mistakes: [item, ...prev.mistakes] }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'mistakes', id), cleanForFirestore(item));
      }

      // Also reflect manual external mistake in subtes weakness stats so Sunday Radar sees it immediately!
      if (input.source !== 'web_quiz') {
        const curStat = todayProgress.subtesStats[input.subtes] ?? { total: 0, correct: 0 };
        await persistDailyProgress({
          ...todayProgress,
          subtesStats: {
            ...todayProgress.subtesStats,
            [input.subtes]: { total: curStat.total + 1, correct: curStat.correct },
          },
        });
      }
      return item;
    },
    [logicalToday, currentWeekId, isCloud, user, todayProgress, persistDailyProgress]
  );

  const recordQuizAnswer = useCallback(
    async (
      session: QuizSession,
      question: QuizQuestion,
      selectedOption: 'A' | 'B' | 'C' | 'D' | 'E'
    ): Promise<QuizSession> => {
      const nowIso = new Date().toISOString();
      const alreadyAnswered = Boolean(session.answers[question.id]);
      const isCorrect = selectedOption === question.correctOption;

      const nextAnswers = {
        ...session.answers,
        [question.id]: {
          questionId: question.id,
          selectedOption,
          isCorrect,
          answeredAt: nowIso,
        },
      };

      const answeredCount = Object.keys(nextAnswers).length;
      const updatedSession: QuizSession = {
        ...session,
        answers: nextAnswers,
        completed: answeredCount >= session.questions.length,
        updatedAt: nowIso,
      };
      await saveQuizSession(updatedSession);

      // Update Daily Progress + Cooldown trigger + LastActiveAt (only on first answer for this question)
      if (!alreadyAnswered) {
        const target = todayProgress.targetSoal || bundle.profile.defaultDailyTarget;
        const nextCompleted = todayProgress.completedSoal + 1;
        const nextCorrect = todayProgress.correctSoal + (isCorrect ? 1 : 0);
        const nextOverdrive =
          target > 0 && nextCompleted > target ? nextCompleted - target : todayProgress.overdriveSoal;

        // Trigger Cooldown Countdown automatically right when daily target is hit (unless already bypassed/triggered)
        let nextCooldownEndsAt = todayProgress.cooldownEndsAt;
        if (
          autoDayType === 'drill' &&
          target > 0 &&
          todayProgress.completedSoal < target &&
          nextCompleted >= target &&
          !todayProgress.cooldownBypassed &&
          !todayProgress.cooldownEndsAt
        ) {
          nextCooldownEndsAt = Date.now() + bundle.profile.cooldownMinutes * 60_000;
        }

        const prevSub = todayProgress.subtesStats[question.subtes] ?? { total: 0, correct: 0 };
        await persistDailyProgress({
          ...todayProgress,
          targetSoal: target,
          completedSoal: nextCompleted,
          correctSoal: nextCorrect,
          overdriveSoal: nextOverdrive,
          cooldownEndsAt: nextCooldownEndsAt,
          subtesStats: {
            ...todayProgress.subtesStats,
            [question.subtes]: {
              total: prevSub.total + 1,
              correct: prevSub.correct + (isCorrect ? 1 : 0),
            },
          },
        });

        // Stamp lastActiveAt so hourly accountability bot knows Faisal is actively drilling!
        await updateProfile({ lastActiveAt: nowIso });

        // Automatically capture wrong answers into Mistakes for Sunday Evaluation!
        if (!isCorrect) {
          await addManualMistake({
            subtes: question.subtes,
            topicName: question.topicName,
            source: 'web_quiz',
            sourceLabel: session.resourceTitle
              ? `${session.resourceTitle}${session.sectionLabel ? ` (${session.sectionLabel})` : ''}`
              : session.prompt.slice(0, 60) || 'AI Drill',
            questionMarkdown: question.originalQuestionMd || question.questionMarkdown,
            coreConceptMd: question.explanationMarkdown.slice(0, 500),
            correctAnswerNote: `Kunci: ${question.correctOption} (Kamu pilih ${selectedOption})`,
            userNote: '',
          });
        }
      }

      return updatedSession;
    },
    [
      saveQuizSession,
      todayProgress,
      bundle.profile.defaultDailyTarget,
      bundle.profile.cooldownMinutes,
      autoDayType,
      persistDailyProgress,
      updateProfile,
      addManualMistake,
    ]
  );

  const overrideQuestionKey = useCallback(
    async (
      session: QuizSession,
      questionId: string,
      verifiedOption: 'A' | 'B' | 'C' | 'D' | 'E',
      correctedExplanationMd: string
    ): Promise<QuizSession> => {
      const nextQuestions = session.questions.map((q) =>
        q.id === questionId
          ? {
              ...q,
              correctOption: verifiedOption,
              explanationMarkdown: correctedExplanationMd,
              verifiedKey: true,
            }
          : q
      );

      const prevAnswer = session.answers[questionId];
      const nextAnswers = { ...session.answers };
      if (prevAnswer) {
        nextAnswers[questionId] = {
          ...prevAnswer,
          isCorrect: prevAnswer.selectedOption === verifiedOption,
        };
      }

      const updated: QuizSession = {
        ...session,
        questions: nextQuestions,
        answers: nextAnswers,
        updatedAt: new Date().toISOString(),
      };
      await saveQuizSession(updated);
      return updated;
    },
    [saveQuizSession]
  );

  const bypassCooldownOverdrive = useCallback(async () => {
    await persistDailyProgress({
      ...todayProgress,
      cooldownBypassed: true,
      cooldownEndsAt: null,
    });
  }, [todayProgress, persistDailyProgress]);

  const saveTryoutToday = useCallback(
    async (score: number | undefined, note: string) => {
      await persistDailyProgress({
        ...todayProgress,
        tryoutScore: score,
        tryoutNote: note.trim(),
      });
      const existingTo = bundle.tryoutDays[logicalToday];
      if (existingTo) {
        const updatedTo: TryoutDay = {
          ...existingTo,
          score,
          notes: note.trim(),
        };
        setBundle((prev) => ({
          ...prev,
          tryoutDays: { ...prev.tryoutDays, [logicalToday]: updatedTo },
        }));
        if (isCloud && user && db) {
          await setDoc(
            doc(db, 'users', user.uid, 'tryoutDays', logicalToday),
            cleanForFirestore(updatedTo, false)
          );
        }
      }
    },
    [todayProgress, persistDailyProgress, bundle.tryoutDays, logicalToday, isCloud, user]
  );

  const toggleMistakeReviewed = useCallback(
    async (id: string) => {
      const target = bundle.mistakes.find((m) => m.id === id);
      if (!target) return;
      const updated: MistakeItem = {
        ...target,
        reviewed: !target.reviewed,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        mistakes: prev.mistakes.map((m) => (m.id === id ? updated : m)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'mistakes', id), cleanForFirestore(updated));
      }
    },
    [bundle.mistakes, isCloud, user]
  );

  const incrementMistakeEscalated = useCallback(
    async (id: string) => {
      const target = bundle.mistakes.find((m) => m.id === id);
      if (!target) return;
      const updated: MistakeItem = {
        ...target,
        escalatedCount: target.escalatedCount + 1,
        reviewed: true,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        mistakes: prev.mistakes.map((m) => (m.id === id ? updated : m)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'mistakes', id), cleanForFirestore(updated));
      }
    },
    [bundle.mistakes, isCloud, user]
  );

  const deleteMistake = useCallback(
    async (id: string) => {
      setBundle((prev) => ({ ...prev, mistakes: prev.mistakes.filter((m) => m.id !== id) }));
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'mistakes', id));
      }
    },
    [isCloud, user]
  );

  const saveWeeklyPlan = useCallback(
    async (plan: WeeklyPlan) => {
      const updated = { ...plan, updatedAt: new Date().toISOString() };
      setBundle((prev) => ({
        ...prev,
        weeklyPlans: { ...prev.weeklyPlans, [updated.weekId]: updated },
      }));
      if (isCloud && user && db) {
        await setDoc(
          doc(db, 'users', user.uid, 'weeklyPlans', updated.weekId),
          cleanForFirestore(updated, false)
        );
      }
    },
    [isCloud, user]
  );

  const addResource = useCallback(
    async (
      input: Omit<BankResource, 'id' | 'createdAt' | 'updatedAt'>
    ): Promise<BankResource> => {
      const now = new Date().toISOString();
      const id = `res_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: BankResource = {
        ...input,
        id,
        createdAt: now,
        updatedAt: now,
      };
      setBundle((prev) => ({ ...prev, resources: [item, ...prev.resources] }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'resources', id), cleanForFirestore(item));
      }
      return item;
    },
    [isCloud, user]
  );

  const updateResource = useCallback(
    async (id: string, patch: Partial<Omit<BankResource, 'id' | 'createdAt'>>) => {
      const target = bundle.resources.find((r) => r.id === id);
      if (!target) return;
      const updated: BankResource = {
        ...target,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setBundle((prev) => ({
        ...prev,
        resources: prev.resources.map((r) => (r.id === id ? updated : r)),
      }));
      if (isCloud && user && db) {
        await setDoc(doc(db, 'users', user.uid, 'resources', id), cleanForFirestore(updated));
      }
    },
    [bundle.resources, isCloud, user]
  );

  const deleteResource = useCallback(
    async (id: string) => {
      const target = bundle.resources.find((r) => r.id === id);
      setBundle((prev) => ({ ...prev, resources: prev.resources.filter((r) => r.id !== id) }));
      await deleteModuleFile(id);
      if (target?.driveFileId && driveAccessToken) {
        await deleteFileFromDrive(target.driveFileId, driveAccessToken);
      }
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'resources', id));
      }
    },
    [bundle.resources, driveAccessToken, isCloud, user]
  );

  const addTryoutDay = useCallback(
    async (dateIso: string, label: string, notes = '') => {
      const item: TryoutDay = {
        date: dateIso,
        label: label.trim() || 'Tryout UTBK-SNBT',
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
    },
    [isCloud, user]
  );

  const removeTryoutDay = useCallback(
    async (dateIso: string) => {
      setBundle((prev) => {
        const next = { ...prev.tryoutDays };
        delete next[dateIso];
        return { ...prev, tryoutDays: next };
      });
      if (isCloud && user && db) {
        await deleteDoc(doc(db, 'users', user.uid, 'tryoutDays', dateIso));
      }
    },
    [isCloud, user]
  );

  const saveWebPushSubscription = useCallback(
    async (sub: WebPushSubRecord) => {
      const filtered = bundle.profile.webPushSubscriptions.filter((s) => s.endpoint !== sub.endpoint);
      await updateProfile({ webPushSubscriptions: [...filtered, sub] });
    },
    [bundle.profile.webPushSubscriptions, updateProfile]
  );

  const removeWebPushSubscription = useCallback(
    async (endpoint: string) => {
      const filtered = bundle.profile.webPushSubscriptions.filter((s) => s.endpoint !== endpoint);
      await updateProfile({ webPushSubscriptions: filtered });
    },
    [bundle.profile.webPushSubscriptions, updateProfile]
  );

  const exportBackupJson = useCallback(() => JSON.stringify(bundle, null, 2), [bundle]);

  const importBackupJson = useCallback(async (jsonText: string) => {
    const parsed = JSON.parse(jsonText) as Partial<LocalBundleV2>;
    if (!parsed || !parsed.profile) throw new Error('File backup V2 tidak valid.');
    const fresh = makeFreshBundle();
    setBundle({
      profile: {
        ...fresh.profile,
        ...parsed.profile,
        parentWhyAnchor: {
          ...fresh.profile.parentWhyAnchor,
          ...(parsed.profile.parentWhyAnchor ?? {}),
        },
      },
      dailyProgress: parsed.dailyProgress ?? {},
      quizSessions: parsed.quizSessions ?? [],
      mistakes: parsed.mistakes ?? [],
      weeklyPlans: parsed.weeklyPlans ?? {},
      resources: parsed.resources ?? [],
      tryoutDays: parsed.tryoutDays ?? {},
    });
  }, []);

  const resetAllLocalData = useCallback(async () => {
    await clearAllModuleFiles();
    const fresh = makeFreshBundle();
    setBundle(fresh);
    try {
      localStorage.setItem(LOCAL_STORE_V2_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  const value: AppContextValue = {
    mode: isCloud ? 'cloud' : 'local',
    user,
    authLoading,
    authError,
    cloudSyncStatus,
    cloudSyncError,
    cloudDocKeys,
    usingLocalFallback,
    driveAccessToken,
    signInGoogle,
    connectGoogleDrive,
    signOutUser,
    continueLocalMode,
    getIdToken,
    logicalToday,
    currentWeekId,
    autoDayType,
    profile: bundle.profile,
    todayProgress,
    todayFocusSubtes: todayPlannedDay?.focusSubtes ?? [],
    todayFocusNote: todayPlannedDay?.focusNote ?? '',
    dailyProgress: bundle.dailyProgress,
    quizSessions: bundle.quizSessions,
    mistakes: bundle.mistakes,
    weeklyPlans: bundle.weeklyPlans,
    resources: bundle.resources,
    tryoutDays: bundle.tryoutDays,
    tryoutDateSet,
    updateProfile,
    saveQuizSession,
    recordQuizAnswer,
    overrideQuestionKey,
    bypassCooldownOverdrive,
    saveTryoutToday,
    addManualMistake,
    toggleMistakeReviewed,
    incrementMistakeEscalated,
    deleteMistake,
    saveWeeklyPlan,
    addResource,
    updateResource,
    deleteResource,
    addTryoutDay,
    removeTryoutDay,
    saveWebPushSubscription,
    removeWebPushSubscription,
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
