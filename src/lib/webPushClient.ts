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

export async function subscribeWebPush(deviceLabel?: string): Promise<WebPushSubRecord> {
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
      'VITE_VAPID_PUBLIC_KEY belum disetel di Vercel Environment Variables. Ikuti panduan singkat di bawah untuk generate VAPID key gratis.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Izin notifikasi ditolak di browser. Aktifkan izin notifikasi untuk app ini di Settings HP/browser.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });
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
