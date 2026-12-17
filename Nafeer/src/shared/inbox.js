// ─── The inbox's pure rules (docs/notifications.md N1) ────────────────────────
// Shared by the server (layout, routes) and the drawer, so both agree on what
// is unread and how the list is grouped. No imports: safe in the browser.

const DAY_MS = 86_400_000;

/**
 * Unread: something arrived after they last opened the inbox. `notifAt` is
 * the newest notification's time, kept on the contributor by lib/notify.js,
 * so this needs no query of its own.
 */
export function hasUnread({ notifAt, notifSeenAt } = {}) {
  if (!notifAt) return false;
  return !notifSeenAt || new Date(notifAt) > new Date(notifSeenAt);
}

// Calendar days in Sudan time, like the activity graph (lib/activity.js).
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Khartoum', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (d) => dayFmt.format(new Date(d));

export const GROUPS = [
  { id: 'today', label: 'اليوم' },
  { id: 'week', label: 'هذا الأسبوع' },
  { id: 'older', label: 'أقدم' },
];

/**
 * Groups newest-first items into «اليوم / هذا الأسبوع / أقدم», dropping empty
 * groups. Each item gains `unread` against `seenAt` (the time before this
 * opening).
 */
export function inboxGroups(items, seenAt, now = new Date()) {
  const today = dayOf(now);
  const weekAgo = now.getTime() - 7 * DAY_MS;
  const seen = seenAt ? new Date(seenAt).getTime() : 0;
  const out = Object.fromEntries(GROUPS.map((g) => [g.id, []]));
  for (const it of items || []) {
    const at = new Date(it.at);
    const id = dayOf(at) === today ? 'today' : at.getTime() >= weekAgo ? 'week' : 'older';
    out[id].push({ ...it, unread: at.getTime() > seen });
  }
  return GROUPS.filter((g) => out[g.id].length).map((g) => ({ ...g, items: out[g.id] }));
}
