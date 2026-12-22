// Keep names and choices off shared lock screens.
// The app's description has the site's current name, which an admin can change.
const siteName = () => fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name || 'Fantasy Smash').catch(() => 'Fantasy Smash');
self.addEventListener('push', event => {
  event.waitUntil(siteName().then(name => self.registration.showNotification(name, {
    body: 'A new ballot is open. Visit My Votes to choose.', tag: 'fantasy-votes', renotify: true,
  })));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/votes'));
});
