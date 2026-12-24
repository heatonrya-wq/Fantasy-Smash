// The server sends an event category, or an AI owner's line from league chat. Never open a URL supplied by a push.
const alerts = {
  draft: ['Your draft starts soon.', '/leagues'],
  deadline: ['Voting closes soon.', '/votes?inbox=1'],
  match: ['A match starts soon.', '/schedule'],
  result: ['A match just finished.', '/schedule'],
};
// The app's description has the site's current name, which an admin can change.
const siteName = () => fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name || 'Fantasy Smash').catch(() => 'Fantasy Smash');
// A chat alert replaces the league's last one. A quiet one does so without a sound.
function chatAlert(text) {
  try {
    const c = JSON.parse(text);
    if (c.kind !== 'chat' || !/^[a-f0-9-]{36}$/.test(c.league)) return null;
    return [String(c.by), { body: String(c.text), icon: '/fs-192.png', tag: 'fantasy-chat-' + c.league, renotify: !c.quiet, silent: !!c.quiet, data: { url: '/leagues/' + c.league + '/chat' } }];
  } catch { return null; }
}
self.addEventListener('push', event => {
  const kind = event.data?.text(), chat = chatAlert(kind);
  if (chat) return event.waitUntil(self.registration.showNotification(...chat));
  const [body, url] = Object.hasOwn(alerts, kind) ? alerts[kind] : ['Check your inbox.', '/notifications'];
  event.waitUntil(siteName().then(name => self.registration.showNotification(name, {
    body, icon: '/fs-192.png', tag: 'fantasy-' + kind, data: { url },
  })));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
