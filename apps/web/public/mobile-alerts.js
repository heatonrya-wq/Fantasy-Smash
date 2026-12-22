// The server sends only an event category. Never open a URL supplied by a push.
const alerts = {
  draft: ['Your draft starts soon. Open your league to get ready.', '/leagues'],
  deadline: ['Voting closes soon. You still have a choice to make.', '/votes'],
  match: ['A match starts soon. Check the schedule.', '/schedule'],
  result: ['A match just finished. See the results.', '/schedule'],
};
// The app's description has the site's current name, which an admin can change.
const siteName = () => fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name || 'Fantasy Smash').catch(() => 'Fantasy Smash');
self.addEventListener('push', event => {
  const kind = event.data?.text();
  const [body, url] = Object.hasOwn(alerts, kind) ? alerts[kind] : ['Check your inbox.', '/notifications'];
  event.waitUntil(siteName().then(name => self.registration.showNotification(name, {
    body, icon: '/fs-192.png', tag: 'fantasy-' + kind, data: { url },
  })));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
