import type { SubtesCode } from '../types/models';

export interface SubtesMeta {
  code: SubtesCode;
  name: string;
  shortName: string;
  colorVar: string;
  pastelBg: string;
  textColor: string;
}

export const SUBTES_LIST: SubtesMeta[] = [
  {
    code: 'PM',
    name: 'Penalaran Matematika',
    shortName: 'Matematika',
    colorVar: 'var(--accent)',
    pastelBg: '#e8f2ff',
    textColor: '#005ec4',
  },
  {
    code: 'PK',
    name: 'Pengetahuan Kuantitatif',
    shortName: 'Kuantitatif',
    colorVar: 'var(--indigo)',
    pastelBg: '#f0edff',
    textColor: '#4644ba',
  },
  {
    code: 'PU',
    name: 'Penalaran Umum',
    shortName: 'Penalaran Umum',
    colorVar: 'var(--orange)',
    pastelBg: '#fff3e2',
    textColor: '#b25000',
  },
  {
    code: 'PPU',
    name: 'Pengetahuan & Pemahaman Umum',
    shortName: 'Pemahaman Umum',
    colorVar: 'var(--teal)',
    pastelBg: '#e5f8fa',
    textColor: '#006f78',
  },
  {
    code: 'PBM',
    name: 'Pemahaman Bacaan & Menulis',
    shortName: 'Bacaan & Menulis',
    colorVar: 'var(--purple)',
    pastelBg: '#f6ebff',
    textColor: '#7b2da8',
  },
  {
    code: 'LBI',
    name: 'Literasi Bahasa Indonesia',
    shortName: 'Literasi B. Indo',
    colorVar: 'var(--green)',
    pastelBg: '#e7f9ec',
    textColor: '#167930',
  },
  {
    code: 'LBE',
    name: 'Literasi Bahasa Inggris',
    shortName: 'Literasi B. Inggris',
    colorVar: 'var(--red)',
    pastelBg: '#ffeceb',
    textColor: '#c9211a',
  },
];

export const SUBTES_MAP: Record<SubtesCode, SubtesMeta> = Object.fromEntries(
  SUBTES_LIST.map((item) => [item.code, item])
) as Record<SubtesCode, SubtesMeta>;

export const SUBTES_CODES: SubtesCode[] = SUBTES_LIST.map((s) => s.code);
