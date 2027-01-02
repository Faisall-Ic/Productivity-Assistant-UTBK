import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  enableNetwork,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
// Scope drive.file lets this app manage ONLY the UTBK Bank Soal files it creates/uploads in Faisal's 5 TB Google Drive
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');

function isIosOrWebKitStandalone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  return isIos || isStandalone;
}

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);

  // iOS Safari / Standalone PWA: avoid WebKit IndexedDB multi-tab lock deadlocks & zombie WebChannel streams
  const useMemoryOnly = isIosOrWebKitStandalone();
  try {
    db = initializeFirestore(app, {
      localCache: useMemoryOnly
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentSingleTabManager({ forceOwnership: true }),
          }),
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    db = initializeFirestore(app, {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    });
  }

  // Re-wake Firestore transport cleanly whenever iOS PWA resumes from background
  if (typeof document !== 'undefined' && db) {
    const firestoreInstance = db;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void enableNetwork(firestoreInstance).catch(() => {});
      }
    });
  }
}

export { app, auth, db, googleProvider };
