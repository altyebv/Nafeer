'use client';
// ─── Push on this device (docs/notifications.md N2) ───────────────────────────
// The browser half of lib/push.js: register public/sw.js, ask once, send the
// subscription to /api/notifications/push. Nothing runs until the member
// presses the offer in the inbox: no prompt on page load.

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

/**
 * Where this device stands:
 *   'off'          push is not set up on the server (no key): offer nothing
 *   'unsupported'  this browser has no push
 *   'ios-install'  an iPhone in Safari: push needs the home-screen app first
 *   'denied'       they said no in the browser; only its settings undo that
 *   'on'           subscribed
 *   'ask'          can be offered
 */
export async function pushState() {
  if (!KEY) return 'off';
  if (typeof window === 'undefined') return 'unsupported';
  const capable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!capable) return isIos() && !isStandalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') return 'on';
  return 'ask';
}

async function send(method, body) {
  const r = await fetch('/api/notifications/push', {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || 'تعذّر الحفظ');
}

/** Asks the browser, subscribes and tells the server. Returns the new state. */
export async function turnOnPush() {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'ask';
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(KEY) });
  await send('POST', { subscription: sub.toJSON() });
  return 'on';
}

/** Forgets this device here and on the server. */
export async function turnOffPush() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return 'ask';
  await send('DELETE', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
  return 'ask';
}
