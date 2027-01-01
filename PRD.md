# Product Requirements Document (PRD) V2
## Faisal's Productivity Assistant — UTBK-SNBT 2027 AI Drill & Accountability Partner

| Metadata | Detail |
| :--- | :--- |
| **Versi Dokumen** | V2.0 (Major Redesign — Lean AI-Native Pivot) |
| **Pemilik & Pengguna Tunggal** | Faisal (`faisalworkwithai@gmail.com`) |
| **Tanggal** | 2 Januari 2027 |
| **Target Kritis** | Tamat Materi/E-Modul: **28 Februari 2027** · UTBK-SNBT: **April 2027** |
| **Budget & Infrastruktur** | **\$0 / 100% Gratis** (Vercel Hobby + Vercel Schedules + Firebase Spark + Google Drive Pro 5 TB + Gemini API + Telegram Bot API) |
| **Referensi Metodologi PRD** | *Problem-First 1-Pager* (Lenny Rachitsky), *4 Product Risks* (Marty Cagan), & *AI-Native Prompt Contracts / Failure Modes / Evals* |

---

## 1. Esensi Masalah & Kenapa V1 Direvisi Total *(Problem Space — Written in Stone)*

### 1.1 Deskripsi Singkat
**Faisal's Productivity Assistant V2** adalah web app PWA (iPhone & Laptop) berbasis AI yang berfungsi sebagai **Arena Drill UTBK 1-Klik + Brankas E-Modul 7 Subtes + Partner Teguran Real-Time** yang otomatis menyesuaikan isi halaman dengan hari berjalan (Senin–Sabtu Drill, Minggu Evaluasi, Hari Tryout) tanpa konfigurasi manual.

### 1.2 Masalah Nyata yang Dihadapi Faisal Saat Ini
1. **Beban Administrasi Membunuh Aksi (*Friction Overload*)**:
   Di V1, terlalu banyak fitur pelacakan non-inti (atur mode hari manual, workout, baca buku, to-do list, silabus 49 bab, reward wallet manual). Alih-alih langsung mengerjakan soal, Faisal justru lelah mengurus dashboard.
2. **E-Book & Bank Soal Terpisah dari AI**:
   Faisal memiliki koleksi e-modul PDF & foto soal UTBK (dan ke depan akan membeli e-book berukuran besar ratusan MB), tetapi di V1 AI tidak bisa langsung diperintah dengan bahasa natural seperti *"buka e-book ALTO bagian PK 4, generate soalnya"* atau *"buatkan 10 soal PU, 5 diantaranya HOTS"*.
3. **Jebakan Emosi Tanpa Jembatan Aksi (*The Reels-to-Empty Loop*)**:
   Belakangan ini produktivitas menurun karena sifat *moodyan* yang bisa berubah setiap jam. Saat melihat konten tentang membanggakan orang tua, Faisal sering tersentuh hingga menangis dan ingin produktif — namun **10 menit kemudian kembali kosong dan tidak mengerjakan apa pun**, karena tidak ada pemicu tegas real-time yang langsung mengantarkan tangannya ke **Soal #1** dalam 1 sentuhan.
4. **Evaluasi Mingguan Tidak Terstruktur**:
   Soal yang salah (baik di dalam web maupun di buku/Tryout luar web) tidak otomatis dirangkum di Hari Minggu menjadi peta kelemahan + strategi konkret minggu depan.

### 1.3 Kenapa Harus Dipecahkan Sekarang?
Sekarang sudah **2 Januari 2027**. Tersisa kurang dari **8 minggu** menuju target tamat materi (28 Feb 2027) dan **~3,5 bulan** menuju UTBK-SNBT April 2027. Setiap hari kosong tanpa soal langsung menggerus peluang lolos PTN impian.

---

## 2. Kriteria Keberhasilan *(Outcome Metrics & Guardrails)*

| Tipe Metrik | Target Konkret | Cara Mengukur |
| :--- | :--- | :--- |
| **North Star (Aksi Nyata)** | **≥ 40–50 soal/hari** di minimal 5 dari 6 hari kerja (Senin–Sabtu) | Log sesi drill otomatis di Firestore |
| **Time-to-First-Question** | **< 10 detik** dari buka app / tap notif sampai soal #1 tampil siap klik A–E | Uji UX langsung di iPhone Safari PWA |
| **Anti-Empty Conversion** | Saat notif teguran di-tap → **≥ 1 sesi Micro-Start (3 soal)** selesai | Tracking sesi dengan `source: "nudge_microstart"` |
| **Sunday Strategy Loop** | Setiap Hari Minggu: **1 Rencana Mingguan terkunci** + review soal salah | Dokumen `weeklyPlans/{weekId}` di Firestore |
| **Guardrail (Anti-Burnout & Anti-Spam)** | **0 notifikasi** saat jam tidur (`00:30–05:59 WIB`), saat sedang aktif drill (`< 45 mnt`), atau saat Cooldown setelah target tercapai | Audit log eksekusi `api/cron-nudge` |
| **Guardrail (Akurasi AI)** | **100% JSON valid** (0 crash parse) + tombol 1-klik cek ulang jika kunci mencurigakan | Automated schema check + user flag rate |

---

## 3. Batasan Ketat: Apa yang TIDAK Kita Bangun *(Explicit Non-Goals)*

- **TIDAK ADA** pemilih Mode Hari manual di halaman utama (hari Minggu, Senin–Sabtu, dan Hari Tryout dideteksi otomatis).
- **TIDAK ADA** pelacak Workout Pagi, Baca Buku Malam, Smart To-Do umum, Silabus 49 Bab manual, maupun Reward Wallet timer game yang rumit.
- **TIDAK ADA** penyimpanan file PDF raksasa di server Vercel atau Firebase Storage berbayar (seluruh file besar disimpan di **Google Drive Pro 5 TB** milik Faisal sendiri).
- **TIDAK ADA** sistem multi-user / sosial / leaderboard publik — aplikasi dikunci penuh untuk 1 pemilik (`faisalworkwithai@gmail.com`).

---

## 4. Analisis 4 Risiko Produk *(Marty Cagan Risk Check)*

| Risiko | Potensi Kegagalan | Mitigasi dalam Desain V2 |
| :--- | :--- | :--- |
| **1. Value Risk** | Faisal kebal/bosan dengan notif motivasi klise dan berhenti membuka app. | Notifikasi diramu AI memakai **data real-time asli** (`0/50 soal`, subtes merah) + **tulisan pribadi tentang orang tua**, plus tombol **1-tap langsung ke 3 Soal Pemanasan** (memecah *Reels-to-Empty Loop*). |
| **2. Usability Risk** | Layar penuh menu & form saat sedang mager. | Hanya **3 menu utama** (`Home`, `Bank Soal`, `Settings`). Home = langsung Prompt Bar + Kuis 1-per-1 pilihan ganda gaya Gemini. |
| **3. Feasibility Risk** | Vercel punya limit body **4,5 MB**; iPhone Safari membatasi Web Push jika bukan PWA. | 1) PDF disimpan di **Google Drive 5 TB** + diekstrak **hanya halaman bab terpilih** via `pdf.js` (`< 1 MB` per request). 2) Notif tiap jam memakai **Vercel Schedules** (Hobby mendukung hingga per-15 menit gratis) + dikirim ganda ke **iPhone Web Push & Telegram Bot**. |
| **4. Sustainability / Security Risk** | Kunci API bocor atau biaya cloud membengkak. | Single-owner Firebase Auth (`faisalworkwithai@gmail.com`), seluruh API key & token bot tersimpan di Vercel Secret Env Vars, `firestore.rules` diperketat via spesialis. |

---

## 5. Arsitektur Pengalaman & Navigasi (3 Tab Utama — Cheerful Light Apple HIG)

1. **Home** *(Otomatis berubah sesuai hari — reset logis 04:00 WIB)*:
   - **Senin–Sabtu**: Arena Drill + AI Command Bar + Kuis 1-per-1 Pilihan Ganda + Cooldown 2 Jam & Tombol Overdrive.
   - **Hari Tryout**: Mode Tryout (input skor TO + tangkap soal salah via foto/paste).
   - **Hari Minggu**: Ruang Evaluasi Minggu (Radar Kelemahan 7 Subtes + Input Manual Salah Luar Web + AI Weekly Strategist + Berburu/Tambah Source Soal).
2. **Bank Soal** *(Dipecah rapi 7 Subtes `PM, PK, PU, PPU, PBM, LBI, LBE`)*:
   - Upload & pilih PDF besar / foto langsung ke **Google Drive Pro 5 TB** (`drive.file`).
   - Smart Chapter Index (auto-deteksi Daftar Isi & edit nomor halaman bab) + `pdf.js` On-Demand Page Slicing.
3. **Settings**:
   - Akun Google & Google Drive, Personal "Why" Anchor (catatan pribadi tentang orang tua & gaya teguran), aktivasi iPhone Web Push + Telegram Bot, durasi Cooldown (default 2 jam), jadwal Tryout, dan Backup JSON.

---

## 6. Spesifikasi Fitur & Kontrak AI

### 6.1 Alur 2-Fase Generate Soal & Eskalasi 3 Level
- **Prompt Bebas**: mis. *"cari soal latihan PU sebanyak 10 soal dan 5 diantaranya soal HOTS"* → AI generate 10 soal (5 standar + 5 HOTS) dengan verifikasi hitungan internal (`scratchpadVerification`).
- **Prompt dari E-Book — Fase 1 (Screening)**: mis. *"lihat e-book ALTO bagian PK 4"* → ambil halaman bab `PK 4` via `pdf.js` → AI generate **Varian 1 (Ubah Angka)** untuk seluruh soal di bagian itu (mis. 10 soal).
- **Prompt Lanjutan / Tombol Cepat — Fase 2 (Eskalasi 3 Level)**: mis. *"generate ulang nomor 3 dan 7 jadi 3 varian"* atau klik **`Eskalasi 3 Level`** di soal salah → AI tertanam permanen menghasilkan:
  1. **Level 1 (`Ubah Angka`)** — pola & rumus 100% sama.
  2. **Level 2 (`Ubah Sedikit`)** — ubah konteks / 1 syarat ringan.
  3. **Level 3 (`Ubah Banyak / HOTS`)** — modifikasi berat multi-langkah UTBK.
- **Kuis 1-per-1 Pilihan Ganda (Gaya Gemini Quiz)**: 1 soal di tengah layar, opsi A–E, KaTeX, Hint, Pembahasan step-by-step, Tanya AI lanjutan, tombol **"Kunci Aneh? Cek Ulang"**, dan `Soal Berikutnya ->`.

### 6.2 Sistem Jeda Cooldown & Overdrive
- Tembus target harian (mis. 50 soal) → notifikasi teguran berhenti otomatis + muncul **Countdown Istirahat 2:00:00** (dapat diubah di Settings).
- Tombol **`Lanjut Gas (Overdrive)`** selalu tersedia untuk menembus cooldown (menuju 80–100+ soal sehari).

### 6.3 Smart Hourly Accountability (`06:00–23:30 WIB` via Vercel Schedules)
- Berjalan setiap jam di `Asia/Jakarta` melalui private function `api/cron-nudge` (`@vercel/schedules`).
- **Anti-Spam Guard**: otomatis diam saat tidur (`00:00–05:59 WIB`), saat baru drill (`< 45 menit`), saat Cooldown, atau saat target sudah lunas.
- **Dual Delivery**: **iPhone PWA Web Push (VAPID)** + **Telegram Bot** (`@BotFather`) dengan deep-link `?quick=microstart` yang langsung membuka **3 Soal Pemanasan** dalam 1 klik + perintah darurat `/kosong` di Telegram.
- **No-AI Fallback**: jika Gemini limit/down, tetap kirim teguran personal berbasis data real-time dari template cadangan.

---

## 7. Struktur Data Firestore (`users/{uid}/...`)
- `users/{uid}` — profil, `parentWhyAnchor`, `cooldownMinutes`, `activeHours`, `telegramChatId`, `webPushSubscriptions[]`, `lastActiveAt`, `lastNudgeAt`.
- `users/{uid}/dailyProgress/{YYYY-MM-DD}` — `targetSoal`, `completedSoal`, `overdriveSoal`, `cooldownEndsAt`, `cooldownBypassed`, `subtesStats`, `isTryoutDay`.
- `users/{uid}/quizSessions/{sessionId}` — riwayat kuis & jawaban.
- `users/{uid}/mistakes/{mistakeId}` — soal salah otomatis & input manual luar web.
- `users/{uid}/weeklyPlans/{weekId}` — diagnosis AI, strategi mingguan, target harian Senin–Sabtu, rekomendasi source.
- `users/{uid}/resources/{resourceId}` — Bank Soal 7 Subtes + `driveFileId` + `sections[]` (`label`, `startPage`, `endPage`).
- `users/{uid}/tryoutDays/{YYYY-MM-DD}` — jadwal & skor Tryout.

---

## 8. Roadmap Implementasi 4 Fase
1. **Fase 1 — Fondasi Cloud & Rombak UI Ramping**: Setup Firebase Spark (`faisalworkwithai@gmail.com`) + `firestore.rules` baru + navigasi 3 tab + auto-detect hari + Cooldown 2 Jam & Overdrive.
2. **Fase 2 — Mesin Kuis AI & Prompt Bar (2-Fase)**: AI Command Bar natural + kuis 1-per-1 gaya Gemini + Fase 1 (10 soal Varian 1) + Fase 2 (Eskalasi 3 Level) + verifikasi kunci AI + auto-log Mistake Bank.
3. **Fase 3 — Bank Soal 7 Subtes + Google Drive 5 TB + Ruang Evaluasi Minggu**: Koneksi Google Drive 5 TB (`drive.file`), Smart Chapter Index, `pdf.js` On-Demand Page Slicing ke Gemini Vision, dan Ruang Evaluasi Minggu penuh (Radar Kelemahan + Input Manual Salah + AI Weekly Strategist + Cari Source Soal).
4. **Fase 4 — Smart Hourly Accountability (iPhone Web Push + Telegram Bot)**: Personal "Why" Anchor (orang tua), Telegram Bot interaktif (`/kosong`, `/status`, `/gas`), iPhone Web Push (VAPID), Vercel Schedules tiap jam (`06:00–23:30 WIB`) dengan anti-spam & deep-link 3 Soal Pemanasan.
