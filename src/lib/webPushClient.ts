/**
 * Client-side iPhone PWA & Desktop Web Push Subscription helper (VAPID).
 */
import type { WebPushSubRecord } from '../types/models';

export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || '';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosSafariNonStandalone(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return isIos && !isStandalone;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

async function resolveActiveServiceWorker(
  onStep?: (step: string) => void
): Promise<ServiceWorkerRegistration> {
  onStep?.('2/4 Menyiapkan Service Worker...');

  // 1. Check existing registration first (instant, avoids iOS navigator.serviceWorker.ready hangs)
  let reg = await withTimeout(
    navigator.serviceWorker.getRegistration('/'),
    5000,
    'Timeout cek Service Worker (5 dtk). Coba tutup dan buka ulang app.'
  );

  // 2. If not registered yet, register explicitly
  if (!reg) {
    reg = await withTimeout(
      navigator.serviceWorker.register('/sw.js', { scope: '/' }),
      8000,
      'Timeout registrasi /sw.js (8 dtk). Cek koneksi internet lalu coba lagi.'
    );
  }

  // 3. If already active, return immediately (preserves iOS Safari user-gesture token!)
  if (reg.active) {
    return reg;
  }

  // 4. Otherwise wait for installing/waiting worker to activate, bounded by 10s timeout
  const pending = reg.installing || reg.waiting;
  if (pending) {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const onStateChange = () => {
          if (pending.state === 'activated') {
            pending.removeEventListener('statechange', onStateChange);
            resolve();
          } else if (pending.state === 'redundant') {
            pending.removeEventListener('statechange', onStateChange);
            reject(new Error('Service Worker gagal aktif (redundant). Tutup & buka ulang app lalu coba lagi.'));
          }
        };
        pending.addEventListener('statechange', onStateChange);
      }),
      10000,
      'Timeout aktivasi Service Worker (10 dtk). Tutup paksa app lalu buka lagi.'
    );
    if (reg.active) return reg;
  }

  return withTimeout(
    navigator.serviceWorker.ready,
    10000,
    'Service Worker tidak kunjung siap (10 dtk). Tutup paksa app lalu buka lagi.'
  );
}

export async function subscribeWebPush(
  deviceLabel?: string,
  onStep?: (step: string) => void
): Promise<WebPushSubRecord> {
  if (isIosSafariNonStandalone()) {
    throw new Error(
      'Di iPhone, kamu wajib buka dari ikon Home Screen dulu: ketuk Share → Add to Home Screen di Safari, lalu buka app dari layar utama iPhone dan klik Aktifkan Notifikasi!'
    );
  }
  if (!isWebPushSupported()) {
    throw new Error('Browser ini tidak mendukung Web Push Notification.');
  }
  if (!VAPID_PUBLIC_KEY) {
    throw new Error(
      'VITE_VAPID_PUBLIC_KEY belum disetel di Vercel Environment Variables.'
    );
  }

  // Step 1: Only call Notification.requestPermission() if not already granted (preserves iOS click gesture!)
  onStep?.('1/4 Memeriksa izin notifikasi...');
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await withTimeout(
          Notification.requestPermission(),
          15000,
          'Timeout menunggu izin notifikasi (15 dtk).'
        );

  if (permission !== 'granted') {
    throw new Error(
      'Izin notifikasi ditolak. Aktifkan notifikasi untuk Faisal UTBK di Settings iPhone → Notifications.'
    );
  }

  // Step 2: Resolve active Service Worker without indefinite .ready hang
  const registration = await resolveActiveServiceWorker(onStep);

  // Step 3: Check existing PushSubscription or create a new one with explicit timeouts
  onStep?.('3/4 Mendaftarkan token Apple / Web Push...');
  let subscription = await withTimeout(
    registration.pushManager.getSubscription(),
    8000,
    'Timeout membaca langganan Web Push (8 dtk).'
  );

  if (!subscription) {
    const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    subscription = await withTimeout(
      registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      }),
      15000,
      'Timeout mendaftar ke Apple Push Server (15 dtk). Pastikan Wi-Fi/internet lancar & tidak diblokir VPN/DNS, lalu coba lagi.'
    );
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Gagal membaca token Web Push dari browser.');
  }

  const detectedLabel =
    deviceLabel ||
    (/iPhone|iPad/i.test(navigator.userAgent)
      ? 'iPhone PWA'
      : /Mac/i.test(navigator.userAgent)
        ? 'Mac Browser'
        : 'Windows Browser');

  return {
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    deviceLabel: detectedLabel,
    createdAt: new Date().toISOString(),
  };
}
