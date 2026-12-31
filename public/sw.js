// Service Worker for Web Push Notifications
// Registered at /sw.js with root scope

self.addEventListener('push', (event) => {
  let data = { title: 'New Message', body: 'You have a new message', phone: '', url: '/Messaging' };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        data = { ...data, ...parsed };
      }
    }
  } catch (_) {
    if (event.data) {
      try { data.body = event.data.text(); } catch (e) {}
    }
  }

  const options = {
    body: data.body,
    icon: 'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/698c030b5d990c423f12b5d8/a0d24b852_EliteEDNoBG1.png',
    data: { phone: data.phone || '', url: data.url || '/Messaging' },
    requireInteraction: false,
    vibrate: [200, 100, 200],
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'New Message', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const phone = data.phone || '';
  const base = data.url || '/Messaging';
  let target;
  try {
    target = new URL(base, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL('/Messaging', self.location.origin);
    if (phone && !target.searchParams.has('phone')) target.searchParams.set('phone', phone);
  } catch (_) { target = new URL('/Messaging', self.location.origin); }
  const targetUrl = target.href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          return Promise.resolve('navigate' in client ? client.navigate(targetUrl) : client)
            .then((updated) => updated ? updated.focus() : self.clients.openWindow(targetUrl))
            .catch(() => self.clients.openWindow(targetUrl));
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(clients => clients.forEach(client => client.postMessage({ type: 'ELITE_PUSH_REFRESH' }))));
});
