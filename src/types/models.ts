export type SubtesCode = 'PM' | 'PK' | 'PU' | 'PPU' | 'PBM' | 'LBI' | 'LBE';

export type DayMode =
  | 'pkl_bimbel'
  | 'pkl_regular'
  | 'full_free'
  | 'tryout_day'
  | 'sunday_eval'
  | 'low_energy';

export type MasteryStatus = 'not_started' | 'concept' | 'drilling' | 'mastered';
export type TaskCategory = 'UTBK' | 'PKL ALTO' | 'RPL / Sekolah' | 'Personal';
export type TaskPriority = 'P0' | 'P1' | 'P2';
export type NavTab = 'today' | 'drill' | 'library' | 'tasks' | 'settings';

export interface DayModeQuotaDefaults {
  pkl_bimbel: number;
  pkl_regular: number;
  full_free: number;
  tryout_day: number;
  sunday_eval: number;
  low_energy: number;
}

export interface UserProfile {
  displayName: string;
  email: string;
  targetPtn: string;
  targetScore: number;
  targetFinishDate: string; // YYYY-MM-DD (default 2027-02-28)
  utbkDate: string;         // YYYY-MM-DD (default 2027-04-21)
  sleepCutoff: string;      // HH:mm (default 00:30)
  rewardMinutesPerSoal: number;   // default 3
  milestoneSoal: number;          // default 20
  milestoneBonusMinutes: number;  // default 30 (20*3+30 = 90m; editable to 60 -> 120m!)
  ladderBonusMinutes: number;     // default 15
  workoutBonusMinutes: number;    // default 20
  readingBonusMinutes: number;    // default 15
  dayModeDefaults: DayModeQuotaDefaults;
  syllabusSeeded: boolean;
  updatedAt: string;
}

export interface ActiveRewardTimer {
  running: boolean;
  startedAt: number | null; // epoch ms
  baseUsedSeconds: number;
}

export interface WorkoutState {
  done: boolean;
  type: string;
  durationMinutes: number;
}

export interface ReadingState {
  done: boolean;
  pages: number;
  targetPages: number;
  bookTitle: string;
  note: string;
}

export interface DailyLog {
  logicalDate: string; // YYYY-MM-DD (04:00 WIB boundary)
  dayMode: DayMode;
  targetSoal: number;
  completedSoal: number;
  earnedRewardMinutes: number;
  usedRewardMinutes: number;
  milestoneAwarded: boolean;
  allClearUnlocked: boolean;
  activeTimer: ActiveRewardTimer;
  workout: WorkoutState;
  reading: ReadingState;
  tryoutChecklist?: {
    simulationDone: boolean;
    scoreLogged: boolean;
    mistakesCaptured: boolean;
  };
  evalChecklist?: {
    mistakesReviewed: boolean;
    weakRedrilled: boolean;
    nextWeekPlanned: boolean;
  };
  updatedAt: string;
}

export interface DrillSession {
  id: string;
  logicalDate: string;
  subtes: SubtesCode;
  topicId?: string;
  topicName: string;
  bookId?: string;
  source: string;
  totalSoal: number;
  correctSoal: number;
  durationMinutes: number;
  fromAiLadder: boolean;
  notes?: string;
  createdAt: string;
}

export interface LadderOption {
  label: 'A' | 'B' | 'C' | 'D' | 'E';
  text: string;
}

export interface LadderQuestion {
  level: 1 | 2 | 3 | 4;
  levelLabel: string;
  isRemedial: boolean;
  questionMarkdown: string;
  options: LadderOption[];
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  hint: string;
  explanationMarkdown: string;
  conceptTag: string;
}

export interface LadderAttempt {
  level: 1 | 2 | 3 | 4;
  isRemedial: boolean;
  questionMarkdown: string;
  selectedOption: 'A' | 'B' | 'C' | 'D' | 'E';
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  isCorrect: boolean;
  markedUnsure: boolean;
  passed: boolean;
  explanationMarkdown: string;
  answeredAt: string;
}

export interface MasteryLadder {
  id: string;
  subtes: SubtesCode;
  topicName: string;
  sourceSummary: string;
  originalQuestionMd: string;
  coreConceptMd: string;
  currentLevel: 1 | 2 | 3 | 4;
  status: 'active' | 'mastered';
  currentQuestion: LadderQuestion | null;
  attempts: LadderAttempt[];
  needsSundayReview: boolean;
  createdAt: string;
  updatedAt: string;
  masteredAt?: string;
}

export type BookUnitType = 'soal' | 'halaman' | 'bab';

export interface BookModule {
  id: string;
  title: string;
  subtes: SubtesCode | 'ALL';
  unitType: BookUnitType;
  totalUnits: number;
  completedUnits: number;
  targetDate: string; // YYYY-MM-DD
  status: 'active' | 'completed';
  resourceUrl?: string; // Google Drive / Notion / ALTO / online PDF URL
  fileName?: string;    // Uploaded local PDF/document file name
  fileSizeKb?: number;  // Uploaded local file size in KB
  hasLocalFile?: boolean; // True when actual PDF blob is stored locally in IndexedDB
  createdAt: string;
  updatedAt: string;
}

export interface SyllabusTopic {
  id: string;
  subtes: SubtesCode;
  chapterName: string;
  priority: 'wajib' | 'penting' | 'pendukung';
  masteryStatus: MasteryStatus;
  videoUrl: string;
  aiNotes: string;
  order: number;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD or ''
  done: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface TryoutDay {
  date: string; // YYYY-MM-DD
  label: string;
  evaluated: boolean;
  notes: string;
  createdAt: string;
}
