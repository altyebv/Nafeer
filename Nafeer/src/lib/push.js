// ─── push.js (docs/notifications.md N2) ───────────────────────────────────────
// Sends a notification to the phones a member turned push on for. Called by
// lib/notify.js for the kinds marked `push`, inside the after() of the request
// that caused it: no request of its own. Browser push services are free; the
// keys are VAPID, ours.
//
// Off unless VAPID_PRIVATE_KEY and NEXT_PUBLIC_VAPID_PUBLIC_KEY are set: the
// inbox still works, and the offer to turn push on is not shown.

import * as webpushModule from 'web-push';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';

export const MAX_DEVICES = 3;
// A push not delivered in 12 hours is dropped: the inbox has it anyway.
export const PUSH_TTL_SECONDS = 12 * 60 * 60;
// No phone buzzes at night, Sudan time; the inbox still gets it.
export const QUIET_FROM = 23;
export const QUIET_UNTIL = 7;

// web-push is CommonJS: depending on the bundler its API is the namespace or
// its default export.
const webpush = webpushModule.default || webpushModule;

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Khartoum', hour: '2-digit', hourCycle: 'h23' });

/** Whether `now` falls in the night, Sudan time. */
export function isQuietHour(now = new Date()) {
  const h = Number(hourFmt.format(now));
  return h >= QUIET_FROM || h < QUIET_UNTIL;
}

export const pushConfigured = () =>
  !!(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);

let configured = false;
function configure() {
  if (configured) return true;
  if (!pushConfigured()) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:zool@nafeer4sudan.site',
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  configured = true;
  return true;
}

/**
 * What the service worker shows (public/sw.js). `tag` is kind:ref, so a second
 * push about the same lesson replaces the first on the phone.
 */
export function pushPayload(n) {
  return JSON.stringify({
    title: n.title,
    body: n.body || '',
    link: n.link || '/editor',
    tag: n.ref ? `${n.kind}:${n.ref}` : n.kind,
  });
}

/** A subscription as the browser sends it, cleaned; null when it isn't one. */
export function cleanSubscription(sub, ua = '') {
  const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!/^https:\/\/[^\s]{10,800}$/.test(endpoint)) return null;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, keys: { p256dh, auth }, ua: String(ua || '').slice(0, 160), at: new Date() };
}

/** The devices kept after adding `sub`: this one first, the same endpoint once, at most MAX_DEVICES. */
export function keepDevices(list, sub) {
  return [sub, ...(list || []).filter((d) => d.endpoint !== sub.endpoint)].slice(0, MAX_DEVICES);
}

/**
 * Sends `n` to each of `people` ({ _id, push }). Dead subscriptions (404/410:
 * the browser dropped it) are removed. Never throws. Returns how many sent.
 */
export async function sendPush(people, n, now = new Date()) {
  try {
    if (isQuietHour(now) || !configure()) return 0;
    const payload = pushPayload(n);
    const dead = [];
    let sent = 0;
    await Promise.all(people.flatMap((p) => (p.push || []).map(async (d) => {
      try {
        await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, payload, { TTL: PUSH_TTL_SECONDS, urgency: 'normal' });
        sent++;
      } catch (e) {
        if (e?.statusCode === 404 || e?.statusCode === 410) dead.push({ id: p._id, endpoint: d.endpoint });
        else console.warn('[push]', e?.statusCode || '', e?.message);
      }
    })));
    if (dead.length) {
      await connectDB();
      await Promise.all(dead.map((d) => Contributor.updateOne({ _id: d.id }, { $pull: { push: { endpoint: d.endpoint } } })));
    }
    return sent;
  } catch (e) {
    console.warn('[push]', e.message);
    return 0;
  }
}
