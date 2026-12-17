import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// lib/push.js (docs/notifications.md N2): what reaches a phone, when, and how
// dead devices are dropped.

const wp = vi.hoisted(() => ({ sent: [], fail: {}, vapid: null }));
const db = vi.hoisted(() => ({ pulled: [] }));

vi.mock('web-push', () => ({
  default: {
    setVapidDetails: (...a) => { wp.vapid = a; },
    sendNotification: async (sub, payload, opts) => {
      const code = wp.fail[sub.endpoint];
      if (code) throw Object.assign(new Error('push failed'), { statusCode: code });
      wp.sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload), opts });
    },
  },
}));
vi.mock('@/lib/db', () => ({ connectDB: async () => {} }));
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: { updateOne: async (q, u) => { db.pulled.push({ q, u }); } },
}));

const {
  isQuietHour, pushPayload, cleanSubscription, keepDevices, sendPush, MAX_DEVICES, PUSH_TTL_SECONDS,
} = await import('@/lib/push');

// Khartoum is UTC+2.
const noon = new Date('2026-12-18T10:00:00Z');   // 12:00 in Khartoum
const night = new Date('2026-12-18T22:30:00Z');  // 00:30 in Khartoum
const dev = (n) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } });
const n = { kind: 'lesson.returned', title: 'أُعيد درسك', body: 'مع ملاحظتين', link: '/editor/lessons/L1?review=1', ref: 'L1' };

beforeEach(() => {
  wp.sent = []; wp.fail = {}; db.pulled = [];
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private');
  vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'public');
});
afterEach(() => vi.unstubAllEnvs());

describe('quiet hours', () => {
  it('are 23:00 to 07:00 in Sudan', () => {
    expect(isQuietHour(noon)).toBe(false);
    expect(isQuietHour(night)).toBe(true);
    expect(isQuietHour(new Date('2026-12-18T04:59:00Z'))).toBe(true);  // 06:59
    expect(isQuietHour(new Date('2026-12-18T05:00:00Z'))).toBe(false); // 07:00
    expect(isQuietHour(new Date('2026-12-18T21:00:00Z'))).toBe(true);  // 23:00
  });
});

describe('the payload', () => {
  it('carries the title, body, link and a tag that replaces earlier pushes about the same thing', () => {
    expect(JSON.parse(pushPayload(n))).toEqual({ title: n.title, body: n.body, link: n.link, tag: 'lesson.returned:L1' });
    expect(JSON.parse(pushPayload({ kind: 'checkin', title: 't' }))).toEqual({ title: 't', body: '', link: '/editor', tag: 'checkin' });
  });
});

describe('a subscription', () => {
  it('is kept only when it looks like one', () => {
    const s = cleanSubscription(dev(1), 'Mozilla/5.0 '.repeat(30));
    expect(s.endpoint).toBe(dev(1).endpoint);
    expect(s.ua.length).toBe(160);
    expect(cleanSubscription({ endpoint: 'http://x.com/abcdefghijk', keys: dev(1).keys })).toBeNull();
    expect(cleanSubscription({ endpoint: dev(1).endpoint })).toBeNull();
    expect(cleanSubscription(null)).toBeNull();
  });

  it('goes first, once, and at most three devices are kept', () => {
    const list = [dev(1), dev(2), dev(3)];
    expect(keepDevices(list, dev(2)).map((d) => d.endpoint)).toEqual([dev(2), dev(1), dev(3)].map((d) => d.endpoint));
    expect(keepDevices(list, dev(4))).toHaveLength(MAX_DEVICES);
    expect(keepDevices(list, dev(4))[0].endpoint).toBe(dev(4).endpoint);
    expect(keepDevices(undefined, dev(1))).toHaveLength(1);
  });
});

describe('sending', () => {
  it('reaches every device of every person, dropping a push not delivered in 12 hours', async () => {
    const sent = await sendPush([{ _id: 'a', push: [dev(1), dev(2)] }, { _id: 'b', push: [dev(3)] }], n, noon);
    expect(sent).toBe(3);
    expect(wp.sent.map((s) => s.endpoint).sort()).toEqual([1, 2, 3].map((i) => dev(i).endpoint));
    expect(wp.sent[0].opts.TTL).toBe(PUSH_TTL_SECONDS);
    expect(wp.sent[0].payload.title).toBe(n.title);
  });

  it('sends nothing at night', async () => {
    expect(await sendPush([{ _id: 'a', push: [dev(1)] }], n, night)).toBe(0);
    expect(wp.sent).toHaveLength(0);
  });

  it('forgets a device the browser dropped, keeps one that failed for a while', async () => {
    wp.fail = { [dev(1).endpoint]: 410, [dev(2).endpoint]: 500 };
    const sent = await sendPush([{ _id: 'a', push: [dev(1), dev(2), dev(3)] }], n, noon);
    expect(sent).toBe(1);
    expect(db.pulled).toEqual([{ q: { _id: 'a' }, u: { $pull: { push: { endpoint: dev(1).endpoint } } } }]);
  });

  it('does nothing without keys', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    vi.resetModules();
    const fresh = await import('@/lib/push');
    expect(await fresh.sendPush([{ _id: 'a', push: [dev(1)] }], n, noon)).toBe(0);
    expect(fresh.pushConfigured()).toBe(false);
  });
});
