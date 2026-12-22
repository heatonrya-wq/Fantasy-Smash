// The server sends only an event category. Never open a URL supplied by a push.
const alerts = {
  draft: ['Your draft starts soon.', '/leagues'],
  deadline: ['Voting closes soon.', '/votes'],
  match: ['A match starts soon.', '/schedule'],
  result: ['A match just finished.', '/schedule'],
};
self.addEventListener('push', event => {
  const kind = event.data?.text();
  const [body, url] = Object.hasOwn(alerts, kind) ? alerts[kind] : ['Check your inbox.', '/notifications'];
  event.waitUntil(self.registration.showNotification('Fantasy Smash', {
    body, icon: '/fs-192.png', tag: 'fantasy-' + kind, data: { url },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
