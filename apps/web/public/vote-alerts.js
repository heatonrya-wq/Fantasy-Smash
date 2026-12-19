// Keep names and choices off shared lock screens.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Fantasy Smash', {
    body: 'A new ballot is open. Visit My Votes to choose.', tag: 'fantasy-votes', renotify: true,
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/votes'));
});
