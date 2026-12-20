'use client';

import { useEffect, useState } from 'react';

export function Alerts({ publicKey, user, save, mobile = false }: {
  mobile?: boolean;
  publicKey: string | null; user: string; save: (enabled: boolean, sub: PushSubscriptionJSON) => Promise<string | null>;
}) {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const key = mobile ? 'fantasy-mobile-device' : 'fantasy-vote-device';
  const scope = mobile ? '/notifications' : '/votes';
  const label = mobile ? 'league alerts' : 'vote alerts';
  useEffect(() => {
    if (!publicKey) { if (mobile) setMessage('Push alerts aren’t configured on this server.'); return; }
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
      if (mobile) setMessage('Push alerts aren’t available in this browser.');
      return;
    }
    navigator.serviceWorker.getRegistration(scope).then(async reg => {
      setEnabled(!!(await reg?.pushManager.getSubscription()) && localStorage.getItem(key) === user);
      setReady(true);
    }).catch(() => setMessage('Browser alerts unavailable.'));
  }, [publicKey, user, key, scope, mobile]);

  async function toggle() {
    if (!publicKey) return;
    setReady(false);
    setMessage('');
    try {
      if (!enabled && await Notification.requestPermission() !== 'granted') {
        setMessage('Allow notifications in browser settings to receive alerts.');
        return;
      }
      const reg = await navigator.serviceWorker.register(mobile ? '/mobile-alerts.js' : '/vote-alerts.js', { scope });
      // A client-side transition can leave this document outside the worker's initial scope.
      const worker = reg.installing ?? reg.waiting;
      if (!reg.active && worker) await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(reject, 15000);
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') { clearTimeout(timeout); resolve(); }
          if (worker.state === 'redundant') { clearTimeout(timeout); reject(); }
        });
      });
      let sub = await reg.pushManager.getSubscription();
      if (!enabled && !sub) {
        const base64 = publicKey.replace(/-/g, '+').replace(/_/g, '/');
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) });
      }
      const error = sub && await save(!enabled, sub.toJSON());
      if (error) { setMessage(error); return; }
      if (enabled) {
        await sub?.unsubscribe();
        localStorage.removeItem(key);
      } else localStorage.setItem(key, user);
      setEnabled(!enabled);
      setMessage(enabled ? 'Alerts off on this device.' : 'Alerts on for this device.');
    } catch { setMessage('Could not update alerts. Check your browser permissions and try again.'); }
    finally { setReady(true); }
  }
  return <div>{publicKey && ready && <button aria-pressed={enabled} onClick={toggle}>{enabled ? 'Turn off ' + label : 'Enable ' + label}</button>}
    <small role="status">{message}</small></div>;
}
