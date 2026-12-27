import type { SubtesCode, SyllabusTopic } from '../types/models';

export interface SubtesMeta {
  code: SubtesCode;
  name: string;
  shortName: string;
  colorVar: string;
}

export const SUBTES_LIST: SubtesMeta[] = [
  { code: 'PM', name: 'Penalaran Matematika', shortName: 'Pen. Matematika', colorVar: 'var(--accent)' },
  { code: 'PK', name: 'Pengetahuan Kuantitatif', shortName: 'Kuantitatif', colorVar: 'var(--indigo)' },
  { code: 'PU', name: 'Penalaran Umum', shortName: 'Pen. Umum', colorVar: 'var(--purple)' },
  { code: 'PPU', name: 'Pengetahuan & Pemahaman Umum', shortName: 'PPU', colorVar: 'var(--orange)' },
  { code: 'PBM', name: 'Pemahaman Bacaan & Menulis', shortName: 'PBM', colorVar: 'var(--teal)' },
  { code: 'LBI', name: 'Literasi Bahasa Indonesia', shortName: 'Lit. Indonesia', colorVar: 'var(--green)' },
  { code: 'LBE', name: 'Literasi Bahasa Inggris', shortName: 'Lit. Inggris', colorVar: 'var(--red)' },
];

export const SUBTES_MAP: Record<SubtesCode, SubtesMeta> = Object.fromEntries(
  SUBTES_LIST.map((s) => [s.code, s])
) as Record<SubtesCode, SubtesMeta>;

export const WORKOUT_PRESETS = [
  { label: 'Push-up & Plank', duration: 10 },
  { label: 'Full-Body Stretching', duration: 15 },
  { label: 'Jogging / Jalan Cepat', duration: 20 },
  { label: 'Skipping / HIIT Ringan', duration: 12 },
];

const RAW_SYLLABUS: Array<[SubtesCode, string, 'wajib' | 'penting' | 'pendukung']> = [
  // PM (7)
  ['PM', 'Aritmetika Sosial, Diskon, Bunga & Perbandingan', 'wajib'],
  ['PM', 'Peluang, Kaidah Pencacahan, Permutasi & Kombinasi', 'wajib'],
  ['PM', 'Statistika Deskriptif, Grafik & Interpretasi Data', 'wajib'],
  ['PM', 'Geometri Bangun Datar, Luas & Bangun Ruang', 'wajib'],
  ['PM', 'Aljabar Terapan, SPLDV/SPLTV & Fungsi Kuadrat', 'wajib'],
  ['PM', 'Barisan, Deret Aritmetika/Geometri & Pertumbuhan', 'penting'],
  ['PM', 'Trigonometri Dasar, Jarak-Kecepatan & Laju Perubahan', 'penting'],
  // PK (7)
  ['PK', 'Operasi Bilangan, Sifat Bilangan, Faktor & KPK/FPB', 'wajib'],
  ['PK', 'Aljabar, Eksponen, Akar & Pertidaksamaan', 'wajib'],
  ['PK', 'Fungsi, Komposisi Fungsi & Fungsi Invers', 'wajib'],
  ['PK', 'Persamaan Garis Lurus, Gradien & Sistem Persamaan', 'wajib'],
  ['PK', 'Geometri Sudut, Segitiga, Pythagoras & Lingkaran', 'wajib'],
  ['PK', 'Matriks, Transformasi Geometri & Statistika Dasar', 'penting'],
  ['PK', 'Tipe Soal Kecukupan Data (Data Sufficiency 1 & 2)', 'wajib'],
  // PU (7)
  ['PU', 'Penalaran Deduktif: Silogisme, Modus Ponens & Tollens', 'wajib'],
  ['PU', 'Ekuivalensi, Negasi & Logika Pernyataan Majemuk', 'wajib'],
  ['PU', 'Penalaran Induktif: Generalisasi, Analogi & Sebab-Akibat', 'wajib'],
  ['PU', 'Evaluasi Kualitas Argumen (Memperkuat / Memperlemah)', 'wajib'],
  ['PU', 'Pola Bilangan, Deret Angka & Pola Huruf', 'penting'],
  ['PU', 'Penalaran Kuantitatif Cepat: Persentase, Rasio & Estimasi', 'wajib'],
  ['PU', 'Kesesuaian Pernyataan dengan Data Tabel / Grafik', 'penting'],
  // PPU (7)
  ['PPU', 'Ide Pokok, Topik & Sikap/Tujuan Penulis', 'wajib'],
  ['PPU', 'Makna Kata: Denotasi, Konotasi, Asosiasi & Semantik', 'wajib'],
  ['PPU', 'Hubungan Antarparagraf & Kepaduan Gagasan', 'wajib'],
  ['PPU', 'Kalimat Inti, Struktur S-P-O-K-Pel & Pola Kalimat Sama', 'wajib'],
  ['PPU', 'Imbuhan (Afiksasi), Bentuk Kata & Frasa Bertingkat/Setara', 'penting'],
  ['PPU', 'Bahasa Hipotetis / Bahasa Panda (Pola Sandi Bahasa)', 'wajib'],
  ['PPU', 'Analogi Kata & Klasifikasi Makna Kontekstual', 'pendukung'],
  // PBM (7)
  ['PBM', 'EYD V: Huruf Kapital, Huruf Miring & Penulisan Kata', 'wajib'],
  ['PBM', 'Tanda Baca (Koma, Titik Koma, Hubung, Pisah, Petik)', 'wajib'],
  ['PBM', 'Kata Baku vs Tidak Baku & Kata Serapan KBBI', 'wajib'],
  ['PBM', 'Kalimat Efektif, Kehematan & Ketepatan Diksi', 'wajib'],
  ['PBM', 'Konjungsi Intrakalimat vs Antarkalimat', 'wajib'],
  ['PBM', 'Kepaduan Paragraf, Kalimat Sumbang & Penggabungan Kalimat', 'penting'],
  ['PBM', 'Penentuan Judul Teks & Perbaikan Struktur Kalimat', 'penting'],
  // LBI (7)
  ['LBI', 'Menemukan Informasi Tersurat & Detail Spesifik Teks Panjang', 'wajib'],
  ['LBI', 'Menarik Simpulan & Informasi Tersirat (Inferensi)', 'wajib'],
  ['LBI', 'Analisis Fakta vs Opini & Keberpihakan Penulis', 'wajib'],
  ['LBI', 'Evaluasi Bukti, Argumen & Relevansi Pernyataan', 'wajib'],
  ['LBI', 'Membandingkan Gagasan Dua Teks Berbeda', 'wajib'],
  ['LBI', 'Membaca Teks Infografis, Data & Teks Sains Populer', 'penting'],
  ['LBI', 'Analisis Teks Sastra, Cerpen & Makna Simbolis', 'penting'],
  // LBE (7)
  ['LBE', 'Main Idea, Topic & Purpose of the Passage', 'wajib'],
  ['LBE', 'Specific Information, Reference & Detailed Questions', 'wajib'],
  ['LBE', 'Inference, Implied Meaning & Predicting Next Paragraph', 'wajib'],
  ['LBE', 'Vocabulary in Context & Synonym/Antonym Precision', 'wajib'],
  ['LBE', "Author's Tone, Attitude & Audience Analysis", 'penting'],
  ['LBE', 'Paragraph Organization, Restatement & Coherence', 'penting'],
  ['LBE', 'Paired Passages & Forum/Thread Multi-Opinion Analysis', 'wajib'],
];

export function buildInitialSyllabus(): SyllabusTopic[] {
  const now = new Date().toISOString();
  return RAW_SYLLABUS.map(([subtes, chapterName, priority], idx) => ({
    id: `${subtes.toLowerCase()}_${String((idx % 7) + 1).padStart(2, '0')}`,
    subtes,
    chapterName,
    priority,
    masteryStatus: 'not_started',
    videoUrl: '',
    aiNotes: '',
    order: idx + 1,
    updatedAt: now,
  }));
}
