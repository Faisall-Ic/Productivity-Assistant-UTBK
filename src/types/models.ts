export type SubtesCode = 'PM' | 'PK' | 'PU' | 'PPU' | 'PBM' | 'LBI' | 'LBE';

export type NavTab = 'home' | 'bank' | 'settings';

export type AutoDayType = 'drill' | 'sunday_eval' | 'tryout';

export type NudgeTone = 'balanced' | 'strict' | 'brutal' | 'heartfelt';

export interface ParentWhyAnchor {
  headline: string;
  reasons: string[];
  tone: NudgeTone;
}

export interface WebPushSubRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel: string;
  createdAt: string;
}

export interface UserProfile {
  displayName: string;
  email: string;
  targetPtn: string;
  targetScore: number;
  targetFinishDate: string; // YYYY-MM-DD (default 2027-02-28)
  utbkDate: string;         // YYYY-MM-DD (default 2027-04-21)
  defaultDailyTarget: number; // default 50
  cooldownMinutes: number;    // default 120 (2 hours)
  activeHourStart: number;    // default 6 (06:00 WIB)
  activeHourEnd: number;      // default 23 (23:30 WIB)
  parentWhyAnchor: ParentWhyAnchor;
  telegramChatId: string;
  webPushSubscriptions: WebPushSubRecord[];
  lastActiveAt: string;
  lastNudgeAt: string;
  recentNudgeSnippets: string[];
  updatedAt: string;
}

export interface SubtesCounter {
  total: number;
  correct: number;
}

export interface DailyProgress {
  logicalDate: string; // YYYY-MM-DD (04:00 WIB boundary)
  weekId: string;      // Monday ISO date of the study week (Mon..Sun)
  targetSoal: number;
  completedSoal: number;
  correctSoal: number;
  overdriveSoal: number;
  cooldownEndsAt: number | null; // epoch ms
  cooldownBypassed: boolean;
  subtesStats: Partial<Record<SubtesCode, SubtesCounter>>;
  tryoutScore?: number;
  tryoutNote?: string;
  updatedAt: string;
}

export interface QuizOption {
  label: 'A' | 'B' | 'C' | 'D' | 'E';
  text: string;
}

export interface QuizQuestion {
  id: string;
  index: number; // 1-based display index
  subtes: SubtesCode;
  topicName: string;
  variantTag: string;
  escalationLevel?: 1 | 2 | 3;
  isHots: boolean;
  sourceQuestionNumber?: number;
  originalQuestionMd?: string;
  questionMarkdown: string;
  options: QuizOption[];
  correctOption: 'A' | 'B' | 'C' | 'D' | 'E';
  hint: string;
  explanationMarkdown: string;
  verifiedKey?: boolean;
}

export interface QuizAnswerRecord {
  questionId: string;
  selectedOption: 'A' | 'B' | 'C' | 'D' | 'E';
  isCorrect: boolean;
  answeredAt: string;
}

export type QuizSessionMode =
  | 'free'
  | 'ebook_phase1'
  | 'escalate_3level'
  | 'microstart'
  | 'mistake_redrill';

export interface QuizSession {
  id: string;
  logicalDate: string;
  weekId: string;
  prompt: string;
  mode: QuizSessionMode;
  subtes: SubtesCode | 'MIXED';
  resourceId?: string;
  resourceTitle?: string;
  sectionLabel?: string;
  questions: QuizQuestion[];
  answers: Record<string, QuizAnswerRecord>;
  currentIndex: number;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MistakeSource = 'web_quiz' | 'manual_external' | 'tryout';

export interface MistakeItem {
  id: string;
  logicalDate: string;
  weekId: string;
  subtes: SubtesCode;
  topicName: string;
  source: MistakeSource;
  sourceLabel: string;
  questionMarkdown: string;
  coreConceptMd: string;
  correctAnswerNote: string;
  userNote: string;
  reviewed: boolean;
  escalatedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyDayTarget {
  dayName: string; // Senin..Sabtu
  dateIso: string; // YYYY-MM-DD
  focusSubtes: SubtesCode[];
  targetSoal: number;
  focusNote: string;
}

export interface RecommendedSource {
  subtes: SubtesCode;
  topic: string;
  searchTip: string;
}

export interface WeeklyPlan {
  weekId: string;              // Target week Monday ISO (e.g. next Monday)
  generatedFromWeekId: string; // Source Sunday evaluation weekId
  diagnosisMd: string;
  strategyType: 'focused' | 'balanced';
  dailyTargets: WeeklyDayTarget[];
  recommendedSources: RecommendedSource[];
  locked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResourceSection {
  id: string;
  label: string;
  startPage: number;
  endPage: number;
}

export type ResourceStorage = 'google_drive' | 'local_indexeddb' | 'external_link';

export interface BankResource {
  id: string;
  title: string;
  subtes: SubtesCode | 'ALL';
  type: 'pdf' | 'image';
  storage: ResourceStorage;
  driveFileId?: string;
  driveWebLink?: string;
  externalUrl?: string;
  fileName?: string;
  fileSizeKb?: number;
  pageCount?: number;
  sections: ResourceSection[];
  createdAt: string;
  updatedAt: string;
}

export interface TryoutDay {
  date: string; // YYYY-MM-DD
  label: string;
  score?: number;
  notes: string;
  createdAt: string;
}
