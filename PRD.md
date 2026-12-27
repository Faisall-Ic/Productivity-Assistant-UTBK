# PRD & Technical Architecture: Faisal's Productivity Assistant (UTBK 2027)

> **Owner**: Faisal (`faisalworkwithai@gmail.com`)  
> **Target Timeline**: Aktif mulai Desember 2026 · **Tamat Buku/E-Modul & Mastery 7 Subtes: 28 Februari 2027** · **Final Sprint s.d. UTBK April 2027**  
> **Platform**: Responsive Web App + iOS/Desktop **PWA** (*Add to Home Screen* di iPhone & Laptop)  
> **Biaya**: **Rp 0 (100% Gratis Selamanya, Tanpa Kartu Kredit)** — Firebase Spark + Vercel Hobby + Gemini API Free Tier  
> **Design Language**: Clean Minimalist Apple HIG (berdasarkan `dickwu/apple-design-skill`)

---

## 1. Latar Belakang & Visi Produk

Jadwal kaku (Google Calendar + Spreadsheet manual) memiliki *friction* tinggi saat energi/mood harian naik-turun: begitu satu slot meleset atau muncul jadwal Tryout mendadak, ritme langsung terasa gagal.

**Faisal's Productivity Assistant** adalah **partner asisten produktivitas pribadi** yang dinamis, adaptif terhadap mood & kondisi hari (PKL ALTO, Bimbel, Libur, Tryout, Evaluasi Minggu, pola tidur *night-owl* `23.00–01.00`), dan memadukan:
1. **Dual-Track Dynamic Drill Pacer** menuju target tamat buku/e-modul di **28 Februari 2027**.
2. **AI 4-Level Adaptive Mastery Ladder** (foto/screenshot soal mentok → AI generate 4 level soal makin sulit + remedial otomatis sampai benar-benar hatam).
3. **Hybrid Reward Wallet & Live Countdown Timer** (target drill & micro-habits membuka kuota menit hiburan *guilt-free*, bisa dipakai per blok atau ditabung sampai mode **All-Clear** di malam hari).
4. **Keseimbangan Harian** (*workout tipis* pagi, *baca buku* malam sebelum tidur, *smart to-do*, dan *soft sleep cut-off* `00.30`).

---

## 2. Profil Pengguna & Aturan Ritme Harian

| Parameter | Nilai Default (Bisa Diubah di Settings) |
| :--- | :--- |
| **Logical Day Boundary** | **`04:00 WIB`** *(Krusiall! Karena begadang sampai `23:00–01:00`, sesi belajar jam `00:30` masih terhitung sebagai progres hari yang sama, bukan ter-reset jam `00:00`!)* |
| **Jam Bangun & Tidur** | Bangun `05:40` (Subuh) / `~07:00` (hari PKL masuk `09:00`); target tidur `23:00–01:00` dengan **Soft Cut-Off Reminder** jam `00:30` (agar minimal ~5,5–6 jam tidur tetap terjaga sampai April, lalu switch ke mode sehat pasca-UTBK). |
| **Pola Hari Mingguan** | Sen & Rab: **PKL + Bimbel ALTO** (s.d. 20:00) · Sel, Kam, Jum: **PKL 9-to-5** (s.d. 17:00) · Sab: **Libur / Tryout** · Min: **Evaluasi & Bedah Mistake Bank (0 kuota drill baru)**. |
| **Kebiasaan Seimbang** | **Pagi**: Workout tipis-tipis (10–20 mnt) · **Malam sebelum tidur**: Baca buku fisik progresif (`2 → 10+ halaman/hari`). |
| **Perangkat Utama** | iPhone (Safari PWA — kamera langsung foto soal fisik) & Laptop Windows (Chrome/Edge — `Ctrl+V` screenshot e-modul/Tryout). |

---

## 3. Ruang Lingkup Fitur (V1 MVP vs V2)

### ✅ V1 — Siap Pakai Harian & Vibe-Code First
1. **Adaptive Today Command View** (Day-Mode otomatis + 3 blok fleksibel Pagi/Siang-Sore/Malam + 1-tap *Tryout Day* & *Low-Energy Mode*).
2. **Dual-Track Dynamic Drill Pacer** (kuota 40–60 soal/hari + Rak Buku/E-Modul + auto-skip Minggu & Tryout Day + *auto-rebalance* halus ke `28 Feb 2027`).
3. **AI 4-Level Adaptive Mastery Ladder** (Foto kamera iPhone / `Ctrl+V` screenshot / paste teks → Gemini Vision → kuis interaktif A–E + KaTeX math + Hint + tombol jujur *"Benar tapi masih ragu"* + remedial otomatis di level yang lemah).
4. **Hybrid Reward Wallet & Live Countdown Timer** (saldo menit hiburan sinkron antar-device + mode **All-Clear** saat 100% target tembus).
5. **Built-In Focus Timer** (Pomodoro 50/10, 25/5, atau Deep Flow tanpa keluar app).
6. **Micro-Habits & Smart To-Do** (Workout tipis pagi, Baca buku malam, To-Do lintas kategori UTBK/PKL/RPL/Personal).
7. **Library & Pre-Loaded 49 Bab Silabus 7 Subtes SNBT** + **Mistake Bank** (siap dipakai untuk evaluasi Minggu).
8. **Apple HIG Design System + PWA** (Auto Light/Dark system appearance, Liquid Glass navigation chrome, installable di iPhone).

### 🔜 V2 — Iterasi Setelah Dipakai 1–2 Minggu
- Grafik analitik tren skor Tryout 18 minggu & radar akurasi mendalam per sub-bab.
- Sinkronisasi dua arah dengan Google Calendar (jika masih dibutuhkan).
- Notifikasi pengingat pintar & ekspor laporan mingguan PDF/Markdown.

---

## 4. Spesifikasi Detail 5 Modul Utama (V1)

### Modul 1 — Adaptive Today Command View & Day-Mode Engine
Halaman beranda tidak berupa tabel kaku, melainkan **1 layar tenang** yang langsung menjawab *"Apa fokus paling penting sekarang?"*:

- **Header Ringkas**: Tanggal logis, countdown hari menuju **28 Feb (Tamat Materi)** & **April (UTBK)**, serta **Day-Mode Pill** (segmented/sheet switcher):
  - `PKL + Bimbel` (default Sen/Rab): target **40 soal**
  - `PKL Regular` (default Sel/Kam/Jum): target **50 soal**
  - `Full Free / Libur` (default Sab & libur): target **60 soal**
  - `Tryout Day` (1-tap override kapan saja): target drill **0 soal**, diganti checklist *Simulasi Tryout + Input Mistake Bank*
  - `Evaluasi Minggu` (default Minggu): target drill **0 soal**, fokus **Review Mistake Bank** + **AI Re-Drill** soal lemah + **Susun Rencana Minggu Depan**
  - `Low-Energy Mode` (1-tap penyelamat streak saat benar-benar drop): target turun ke **25 soal**
- **Progress Hero Card** (solid `--bg-cell`, Apple-clean):
  - Progress ring/bar **Drill Soal Hari Ini** (`20 / 50 soal`) + 2 micro-pills (**Workout Pagi** & **Baca Buku Malam**).
  - **Quick Action Prominent Button** (maks 1–2 tombol prominent per view): `Catat Drill` & `Bedah Soal (AI)`.
- **Reward Wallet Card** (selalu terlihat di atas):
  - Menampilkan saldo menit hiburan tersedia (misal `1 jam 30 mnt tersedia`), tombol **`Mulai Hiburan`** / **`Pause`**, dan live countdown timer.
  - Begitu target soal hari ini mencapai `100%` → berubah lembut menjadi status **`All Clear — Bebas sampai 00:30`**.
- **3 Blok Fleksibel (Pagi · Siang–Sore · Malam)**:
  - Hanya sebagai panduan ritme (tidak mengunci urutan!):
    - **Pagi (`05:40 – 09:00`)**: Workout tipis + saran drill awal (`20 soal`) + To-Do pagi.
    - **Siang–Sore (`09:00 – 18:30`)**: Slot fleksibel PKL / drill gelombang 2 (`20–30 soal`) + To-Do.
    - **Malam–Begadang (`18:30 – 00:30`)**: AI Mastery Ladder (bab lemah) + sisa target + Baca Buku Fisik + **Soft Cut-Off Banner** muncul lembut mulai `00:30` mengingatkan persiapan tidur.

---

### Modul 2 — Dual-Track Dynamic Drill Pacer (Target `28 Feb 2027`)
Logika penjadwalan pintar agar target tamat buku/e-modul tercapai tanpa bikin stres:

- **Input Library Buku / E-Modul**:
  - Faisal bisa menambah buku fisik, PDF e-modul, atau modul ALTO (contoh: *Wangsite PM*, *E-Modul ALTO PK*, *Bank Soal LBE*) dengan atribut: `judul`, `subtes` (1 subtes atau campuran), `totalUnits` (jumlah soal atau bab), `completedUnits`, dan `targetDate` (default `2027-02-28`).
- **Auto-Rebalance Formula**:
  - Setiap hari, sistem menghitung `effectiveDaysLeft` = jumlah hari dari hari ini sampai `targetDate`, dikurangi semua hari Minggu dan semua tanggal yang ditandai sebagai `Tryout Day`.
  - Untuk setiap buku aktif: `suggestedDailyPace = ceil((totalUnits - completedUnits) / max(1, effectiveDaysLeft))`.
  - Total rekomendasi harian diselaraskan dalam rentang realistis **`40–60 soal/hari`** (menyesuaikan Day Mode).
  - **Anti-Guilt Rule**: Jika kemarin hanya sempat `20/50 soal` atau mendadak ada Tryout, **tidak ada utang merah yang menumpuk** — sisa 30 soal otomatis tersebar halus (misal +1 soal/hari ke 30 hari efektif berikutnya).
- **Single-Input Dual-Sync**:
  - Saat mencatat drill (baik lewat modal *Catat Drill* manual maupun otomatis selesai dari *AI Mastery Ladder*):
    1. Menambah progres **Drill Harian**.
    2. Menambah progres **Buku/E-Modul** & **Bab Silabus** terkait.
    3. Menghitung **Akurasi %** per subtes (untuk menandai subtes mana yang paling butuh di-drill).
    4. Langsung mengkreditkan **Menit Hiburan** ke Reward Wallet!

---

### Modul 3 — AI 4-Level Adaptive Mastery Ladder (Fitur Unggulan!)
Alur lengkap dari ketemu soal mentok sampai benar-benar hatam:

```mermaid
flowchart TD
    A["Input Soal Sulit: Foto Kamera iPhone / Ctrl+V Screenshot / Teks"] --> B["Kompres Gambar di Browser (<150KB) -> POST /api/ai"]
    B --> C["Gemini Vision Analisis: Ekstrak Soal, Subtes, Bab, Konsep Kunci"]
    C --> D["Generate Level 1: Isomorphic Clone 1 (Angka Berubah)"]
    D --> E{"Jawab PG A-E + Cek 'Masih Ragu?'"}
    E -- "Salah atau Masih Ragu" --> F["Tampilkan Pembahasan Step-by-Step + Chat Follow-Up"]
    F --> G["AI Generate Soal Remedial di Level Yang Sama"]
    G --> E
    E -- "Benar & Yakin!" --> H{"Sudah Lulus Level 4 (HOTS)?"}
    H -- "Belum (Lanjut Level k+1)" --> I["Level 2: Clone 2 -> Level 3: Modifikasi -> Level 4: HOTS"]
    I --> E
    H -- "YA (4/4 Lulus Bersih!)" --> J["MASTERED! Auto-Log ke Drill Harian + +15 mnt Reward + Simpan ke Mistake Bank"]
```

#### Aturan 4 Tingkat Eskalasi AI (Prompt Contract)
| Level | Tipe Soal | Tujuan Pedagogis |
| :---: | :--- | :--- |
| **Level 1** | **Clone A (Ganti Angka)** | Struktur kalimat & rumus 100% sama dengan soal asli, hanya angka/objek diganti. Memastikan paham cara kerja dasarnya. |
| **Level 2** | **Clone B (Konteks Baru)** | Rumus inti sama, cerita/konteks diganti agar tidak cuma menghafal posisi angka. |
| **Level 3** | **Twist (Modifikasi Ringan)** | Menambah 1 syarat baru, membalik hal yang ditanyakan, atau menggabungkan 1 konsep pendukung. |
| **Level 4** | **HOTS / UTBK Hard** | Varian kompleks berstandar soal sulit UTBK asli (multi-langkah, jebakan umum di opsi pengecoh). |

#### Detail UX Interaktif di Layar Kuis AI
- **1 soal per layar** dengan tipografi lega & rumus matematika dirender mulus lewat **KaTeX**.
- **Opsi A–E** ber-hit-area minimal `44px` (nyaman di jempol iPhone).
- **Tombol Hint Bertahap**: memunculkan petunjuk langkah pertama tanpa membocorkan kunci jawaban.
- **Setelah menjawab**: muncul pembahasan runtut + tombol **"Tanya AI lebih lanjut"** (mini-chat kontekstual) + tombol jujur **"Saya benar tapi hoki / masih ragu"** (memaksa AI kasih 1 soal penguatan tambahan di level tersebut sebelum boleh naik!).
- **Strict JSON Output** dari Gemini (`responseMimeType: "application/json"`) berisi: `questionMarkdown`, `options` (`A..E`), `correctOption`, `hint`, `explanationMarkdown`, `conceptTag` → menjamin UI tidak pernah rusak karena format teks acak.

---

### Modul 4 — Hybrid Reward Wallet & Live Entertainment Timer
- **Konversi Menit Hiburan (Configurable di Settings)**:
  - Default rate: **`3 menit / soal`** + **Milestone Bonus** (`20 soal = +30 mnt` → `20 soal pagi` langsung dapat **`90 menit`**; atau ubah jadi `4.5 mnt/soal` untuk pas **`120 menit / 2 jam`** sesuai selera!).
  - Bonus tambahan: **AI Mastery Ladder Clear (`+15 mnt`)**, **Workout Tipis (`+20 mnt`)**, **Baca Buku (`+15 mnt`)**.
- **Mekanisme Timer Real-Time Lintas Device**:
  - Tidak pakai `setInterval` lokal saja — simpan `activeSessionStartedAt` (timestamp server) & `remainingSecondsAtStart` di Firestore. Jadi kalau klik **"Mulai Hiburan"** di Laptop lalu lanjut rebahan cek iPhone, sisa menitnya **identik sampai detik**!
- **All-Clear Mode**:
  - Jika mood lagi *on fire* (misal pagi 20 soal + sore hajar 50 soal → target harian `100%` tembus), status Reward Wallet berubah ke **All-Clear Mode** (bebas hiburan sampai jam *Soft Cut-Off* tidur `00:30`).
- **Reset Harian (`04:00 WIB`)**:
  - Saldo hiburan harian reset setiap ganti hari logis jam `04:00 WIB` agar setiap hari mulai segar dan tidak ada penimbunan kuota berlebihan.

---

### Modul 5 — Micro-Habits, Smart To-Do & Mistake Bank
- **Workout Tipis (Pagi)**: 1-tap complete dengan pilihan preset (*Push-up & Plank 10 mnt*, *Full Stretching 15 mnt*, *Jalan/Jogging 20 mnt*) + counter streak.
- **Baca Buku (Malam)**: Input jumlah halaman (target progresif otomatis `2 → 4 → 6 → 8 → 10 hal/hari`), judul buku, dan 1 kalimat *takeaway* (opsional).
- **Smart To-Do List**: Kategori (`UTBK`, `PKL ALTO`, `RPL / Sekolah`, `Personal`), Prioritas (`P0`, `P1`, `P2`), Deadline, dan Filter cepat (*Hari Ini / Semua / Selesai*).
- **Mistake Bank & Minggu Evaluasi**: Setiap soal yang pernah masuk AI Mastery Ladder atau dicatat manual dari Tryout tersimpan rapi di Mistake Bank dengan filter `Subtes` dan status `Perlu Re-Drill / Sudah Hatam`.

---

## 5. Design System (Clean Minimalist Apple HIG)

Mengacu langsung pada **`dickwu/apple-design-skill`** (`SKILL.md`, `references/tokens.md`, `references/web-build.md`) dengan *stylesheet* referensi yang sudah kita simpan di [apple-style.css](file:///c:/Users/Faisal/AI%20Project/Productivity/docs/apple-style.css):

1. **Prinsip Dua Lapisan (Liquid Glass Discipline)**:
   - **Content Layer** (semua kartu, kuis AI, daftar to-do, buku): **WAJIB solid** (`--bg-cell`: `#ffffff` light / `#1c1c1e` dark di atas `--bg-grouped`: `#f2f2f7` light / `#000000` OLED dark), sudut `22px`, *grouped inset list* dengan hairline separator `0.5px` (`--separator`). **Dilarang keras** memasang blur/glass di belakang teks konten atau gradien neon berlebihan!
   - **Floating Functional Layer (Navigation Chrome)**: **Liquid Glass** (`--glass-bg` + `backdrop-filter: blur(24px) saturate(180%)` + `0.5px` glass border) khusus untuk **Floating Bottom Tab Bar** (layar `<900px` / iPhone), **Left Sidebar `260px`** (layar `≥900px` / Laptop), dan **Sticky Top Toolbar**.
2. **Navigasi 5 Tab Satu-Kata (Apple Standard)**:
   - `Today` · `Drill` · `Library` · `Tasks` · `Settings`
   - Mobile (`<900px`): Floating Glass Bottom Tab Bar (max `360px` wide, `28px` radius, safe-area aware).
   - Desktop (`≥900px`): Left Glass Sidebar `260px` + centered content column (`max-width: 760px` untuk fokus baca optimal).
3. **Tipografi & Aksesibilitas Ketat**:
   - System font stack Apple (`-apple-system, BlinkMacSystemFont, "SF Pro Text", ...`) dalam satuan `rem` (`Large Title 34px`, `Title 2 22px`, `Body 17px`, `Subhead 15px`, `Footnote 13px`).
   - Seluruh pasangan warna teks memenuhi kontras **≥ 4.5:1** di Light & Dark mode (`--accent-fill: #0071ec/#0974df`, `--accent-text: #0062ce/#3f9eff`, `--label-2` 73%/60%).
   - Semua kontrol interaktif memiliki hit area **≥ `44×44 px`**.
   - Mengikuti otomatis **System Appearance** (`prefers-color-scheme`), **`prefers-reduced-motion`**, dan **`prefers-reduced-transparency`**.
   - Ikon seragam dari **Lucide React** dengan ketebalan garis menyesuaikan bobot teks.

---

## 6. Arsitektur Teknologi & Keamanan (100% Gratis, Tanpa Kartu Kredit)

```mermaid
flowchart LR
    U["iPhone Safari PWA & Laptop Browser (React + Vite + TS + Tailwind + KaTeX)"] -->|Google Sign-In & Real-Time Sync| FB["Firebase Spark (Free Forever): Auth + Firestore"]
    U -->|HTTPS + Firebase ID Token + Compressed Image| VC["Vercel Hobby (Free): Static SPA + /api/ai Serverless Function"]
    VC -->|Verifikasi Token Email Faisal| FB
    VC -->|GEMINI_API_KEY di Env Server| GM["Google Gemini API Free Tier (gemini-2.5-flash Vision + JSON)"]
```

### Mengapa Stack Ini Optimal untuk Vibe Coding & Rp 0?
- **Frontend**: `Vite + React 19 + TypeScript + Tailwind CSS + Lucide React + KaTeX + vite-plugin-pwa`.
- **Database & Auth**: **Firebase Spark Free Plan** (Firestore + Google Auth) — *real-time sync* instan Laptop ↔ iPhone, *offline persistence* otomatis saat sinyal drop, **tidak pernah auto-pause**, dan **0 kartu kredit**.
- **Hosting & Secure AI Proxy**: **Vercel Hobby Plan** — gratis tanpa kartu kredit, auto-deploy dari GitHub, dan menyediakan **Serverless API Route (`/api/ai`)** sehingga `GEMINI_API_KEY` tetap 100% tersembunyi di server (tidak pernah terekspos ke kode browser).
- **Tanpa Biaya Storage Foto**: Gambar soal yang difoto/paste langsung dikompres di browser (Canvas max `900px` JPEG/WebP ~80–150KB) lalu dikirim langsung ke `/api/ai` untuk dibaca Gemini Vision; yang disimpan ke Firestore hanyalah teks soal + LaTeX bersih hasil ekstraksi (hemat kuota & super cepat!).
- **Keamanan Khusus Single-User**:
  - `firestore.rules` (akan dibuat lewat specialist subagent `firestore-rules-author`) mengunci seluruh koleksi hanya untuk UID/email Faisal (`faisalworkwithai@gmail.com`).
  - `/api/ai` memverifikasi Firebase ID Token di header `Authorization: Bearer <token>` dan menolak request dari email selain `ALLOWED_EMAIL` (melindungi kuota gratis Gemini-mu dari penyalahgunaan publik).

---

## 7. Skema Database Firestore

Semua data tersarang rapi di bawah `users/{uid}` agar aturan keamanan sederhana dan *query* cepat:

| Collection / Path | Field Utama | Fungsi |
| :--- | :--- | :--- |
| `users/{uid}` | `displayName`, `email`, `targetPtn`, `targetScore`, `targetFinishDate ("2027-02-28")`, `utbkDate ("2027-04-21")`, `sleepCutoff ("00:30")`, `rewardMinutesPerSoal (3)`, `milestoneBonus (30)`, `dayModeDefaults` | Profil & seluruh konfigurasi user |
| `users/{uid}/dailyLogs/{YYYY-MM-DD}` | `logicalDate`, `dayMode`, `targetSoal`, `completedSoal`, `earnedRewardMinutes`, `usedRewardMinutes`, `activeTimer: { running, startedAt, baseUsedSeconds }`, `allClearUnlocked`, `workout: { done, type }`, `reading: { done, pages, targetPages, bookTitle, note }` | State harian utuh (key berdasarkan logical day `04:00 WIB`!) |
| `users/{uid}/drillSessions/{id}` | `logicalDate`, `subtes`, `topicId`, `bookId`, `source`, `totalSoal`, `correctSoal`, `durationMinutes`, `fromAiLadder`, `createdAt` | Log sesi drill (sumber analitik & dual-track sync) |
| `users/{uid}/masteryLadders/{id}` | `subtes`, `topicName`, `sourceSummary`, `originalQuestionMd`, `currentLevel (1..4)`, `status ("active" \| "mastered")`, `attempts[]`, `needsSundayReview`, `createdAt`, `masteredAt` | Riwayat AI 4-Level Mastery Ladder + Mistake Bank |
| `users/{uid}/books/{id}` | `title`, `subtes`, `unitType ("soal" \| "bab")`, `totalUnits`, `completedUnits`, `targetDate`, `status` | Rak Buku Fisik / E-Modul / Paket ALTO |
| `users/{uid}/syllabus/{id}` | `subtes`, `chapterName`, `priority`, `masteryStatus`, `videoUrl`, `aiNotes` | Pre-loaded 49 Bab Inti 7 Subtes SNBT |
| `users/{uid}/tasks/{id}` | `title`, `category`, `priority`, `dueDate`, `done`, `notes`, `createdAt` | Smart To-Do List |
| `users/{uid}/tryoutDays/{YYYY-MM-DD}` | `date`, `label`, `scores (optional V2)`, `evaluated` | Kalender khusus hari Tryout (otomatis skip kuota drill di Pacer) |

---

## 8. Roadmap Eksekusi Vibe Coding (Siap Langsung Jalan!)

| Fase | Target Hasil | Estimasi |
| :--- | :--- | :--- |
| **Phase 0 — Scaffold & Design Tokens** | Init project `Vite + React + TS + Tailwind + PWA + KaTeX`, terapkan Apple HIG CSS tokens dari `docs/apple-style.css`, pasang Firebase SDK & Vercel API route skeleton. | Cepat |
| **Phase 1 — Auth, Logical Day & Adaptive Shell** | Google Sign-In (`faisalworkwithai@gmail.com`), `firestore.rules` terkunci, utilitas Logical Day `04:00 WIB`, dan navigasi 5-tab Apple Liquid Glass (iPhone Tab Bar + Desktop Sidebar). | Cepat |
| **Phase 2 — Today View, Pacer & Reward Engine** | Adaptive Day-Mode switcher, 3 Blok fleksibel, Dual-Track Drill Pacer (`28 Feb`), Focus Timer, Live Reward Wallet + All-Clear Mode, Workout & Reading. | Inti |
| **Phase 3 — AI 4-Level Mastery Ladder** | Upload foto kamera / `Ctrl+V` screenshot + kompresi Canvas → `/api/ai` (Gemini 2.5 Flash JSON + Vision) → Kuis interaktif A–E + KaTeX + Hint + *"Masih Ragu"* + Remedial otomatis + Follow-up chat. | Fitur Bintang |
| **Phase 4 — Library, 49 Bab Silabus, To-Do & Mistake Bank** | Rak Buku/E-Modul, auto-seed 49 bab SNBT saat pertama login, Smart To-Do, dan tab Evaluasi Minggu. | Lengkap |
| **Phase 5 — QA Audit & Free Production Deploy** | Cek kontras 4.5:1 Light/Dark, cek UI mobile (iPhone width) & desktop via browser, deploy ke **Vercel Hobby + Firebase Spark**, lalu tes *Add to Home Screen* di iPhone! | Launch 🚀 |

---

## 9. Yang Perlu Disiapkan Faisal Saat Masuk Phase 5 (Deploy)
Tidak butuh kartu kredit sama sekali — cukup 3 akun gratis (pakai `faisalworkwithai@gmail.com`):
1. **Firebase Project (Spark Free)** — bisa kita buat/hubungkan langsung lewat CLI di workspace ini.
2. **Gemini API Key gratis** dari [Google AI Studio](https://aistudio.google.com/apikey) (cukup klik *Create API key*, tanpa billing).
3. **Akun GitHub + Vercel Hobby gratis** untuk auto-deploy frontend + `/api/ai` proxy.
