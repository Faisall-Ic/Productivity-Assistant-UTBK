# Faisal's Productivity Assistant (UTBK 2027)

Adaptive personal UTBK-SNBT study partner built with **React + Vite + TypeScript + Tailwind CSS + KaTeX + PWA**, following **Apple Human Interface Guidelines** (`docs/apple-style.css`), running **100% Free Forever (No Credit Card)** on **Firebase Spark + Vercel Hobby + Gemini API Free Tier**.

## Fitur Utama (V1)
- **Adaptive Today Command View**: Auto Day-Mode (`PKL+Bimbel`, `PKL 9-to-5`, `Full Free`, `Tryout Day`, `Evaluasi Minggu`, `Low-Energy Mode`) + 3 Blok Fleksibel (Pagi · Siang–Sore · Malam) + **Logical Day `04:00 WIB`** (aman untuk begadang `23:00–01:00`) + *Soft Sleep Cut-Off Reminder*.
- **Dual-Track Dynamic Drill Pacer**: Kuota soal harian (40–60 soal) + **Rak Buku & E-Modul** dengan *auto-rebalance* halus menuju target tamat **28 Februari 2027** (otomatis skip Minggu & tanggal Tryout).
- **AI 4-Level Adaptive Mastery Ladder**: Foto kamera iPhone / `Ctrl+V` screenshot / paste teks → kompresi Canvas di browser (`<150 KB`) → **Gemini 2.5 Flash Vision** → kuis interaktif A–E (KaTeX) bertahap (**Clone 1 → Clone 2 → Twist → HOTS**) + Hint bertahap + tombol jujur *"Benar tapi masih ragu"* + **Targeted Remedial** otomatis sampai benar-benar hatam!
- **Hybrid Reward Wallet & Live Countdown**: Saldo menit hiburan real-time lintas perangkat (Laptop ↔ iPhone) + mode **All-Clear** otomatis begitu target harian tembus 100%.
- **Micro-Habits, 49 Bab Silabus SNBT, Mistake Bank & Smart To-Do**.

## Cara Menjalankan Lokal
```bash
npm install
npm run dev
```
Aplikasi otomatis berjalan di **Mode Lokal** (`localStorage`) bahkan sebelum env Firebase diisi!

## Cara Deploy 100% Gratis (Firebase Spark + Vercel Hobby)

### 1. Setup Firebase Spark (Gratis, Tanpa Kartu Kredit)
1. Buka [Firebase Console](https://console.firebase.google.com/) → **Create a project** (Spark Free Plan).
2. Aktifkan **Authentication → Sign-in method → Google**.
3. Aktifkan **Firestore Database** (pilih region terdekat mis. `asia-southeast2` Jakarta / `asia-southeast1` Singapore).
4. Deploy `firestore.rules` dari repo ini (lewat tab Rules di Console atau `npx firebase-tools deploy --only firestore:rules`).
5. Buka **Project Settings → General → Add Web App**, salin 6 nilai `VITE_FIREBASE_*` (lihat `.env.example`).

### 2. Ambil Gemini API Key Gratis (Tanpa Kartu Kredit)
1. Buka [Google AI Studio](https://aistudio.google.com/apikey) → klik **Create API key** (Free Tier).

### 3. Deploy ke Vercel Hobby (Gratis, Tanpa Kartu Kredit)
1. Push repo ini ke GitHub (atau jalankan `vercel` CLI).
2. Import repo di [Vercel Dashboard](https://vercel.com/new) → tambahkan Environment Variables:
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - `FIREBASE_WEB_API_KEY` *(nilai yang sama dengan `VITE_FIREBASE_API_KEY`, khusus verifikasi token di `/api/ai`)*
   - `GEMINI_API_KEY` *(disimpan aman di server Vercel — jangan pernah diawali `VITE_`!)*
   - `ALLOWED_EMAIL=faisalworkwithai@gmail.com`
3. Tambahkan domain `*.vercel.app` ke **Firebase Console → Authentication → Settings → Authorized domains**.
4. Buka URL Vercel di **Safari iPhone** → tombol **Share → Add to Home Screen**!
