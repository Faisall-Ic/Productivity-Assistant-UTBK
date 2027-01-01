// Custom Push & Notification Click Handler imported by VitePWA Workbox SW

self.addEventListener('push', (event) => {
  let payload = {
    title: "Faisal's UTBK Assistant",
    body: 'Jangan tunggu mood — klik sekarang buat 3 soal pemanasan (5 menit)!',
    url: '/?quick=microstart',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    const text = event.data?.text();
    if (text) payload.body = text;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: 'faisal-utbk-nudge',
      renotify: true,
      data: { url: payload.url || '/?quick=microstart' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/?quick=microstart';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
