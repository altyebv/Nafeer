// ─── Nafeer's service worker (docs/notifications.md N2) ───────────────────────
// Push only: it shows what lib/push.js sends and opens the page it points at.
// No caching and no fetch handler, so it never stands between the editor and
// the network.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: event.data?.text() }; }
  const title = data.title || 'نفير';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || undefined,
    // A second push with the same tag replaces the first; still worth a buzz.
    renotify: !!data.tag,
    icon: '/logo.png',
    badge: '/favicon-32.png',
    dir: 'rtl',
    lang: 'ar',
    data: { link: data.link || '/editor' },
  }));
});

// Opens the page it is about: an editor tab already open is reused.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || '/editor', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((t) => new URL(t.url).origin === url.origin);
    if (tab) {
      await tab.focus();
      return tab.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    }
    return self.clients.openWindow(url.href);
  })());
});
