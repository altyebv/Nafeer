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

/**
 * «3 ملاحظات», agreeing with the count. Always the object form (ملاحظتين),
 * because every line puts it after «مع» or a verb: «مع ملاحظتين», «وترك 3 ملاحظات».
 */
export function notesCount(n) {
  if (n === 1) return 'ملاحظة واحدة';
  if (n === 2) return 'ملاحظتين';
  return n >= 3 && n <= 10 ? `${n} ملاحظات` : `${n} ملاحظة`;
}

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

// ─── Muting (docs/notifications.md N3) ───────────────────────────────────────
// What a member can switch off on «ملفي», in groups that read as plain
// language. A muted kind reaches neither the inbox nor the phone. These two
// can't be muted: each has someone waiting on it (decision 4).
export const ALWAYS_ON = [
  { kinds: ['lesson.returned'], label: 'أُعيد درسك بملاحظات' },
  { kinds: ['review.requested'], label: 'درس ينتظر مراجعتك' },
  { kinds: ['member.paused'], label: 'أُوقف تعديلك، مع السبب' },
];

export const MUTE_GROUPS = [
  { id: 'approved', kinds: ['lesson.approved'], label: 'اعتُمد درسك' },
  { id: 'questions', kinds: ['review.reply'], label: 'أسئلة المراجعة وردودها' },
  { id: 'assigned', kinds: ['lesson.assigned', 'lesson.intervention'], label: 'أُسند إليك درس، أو تدخّل القائد فيه' },
  { id: 'thanks', kinds: ['thanks', 'honour'], label: 'الشكر والأوسمة' },
  { id: 'lead', kinds: ['welcome', 'checkin'], label: 'ترحيب قائدك وسؤاله عنك' },
  { id: 'requests', kinds: ['request.status', 'appeal.decided'], label: 'طلباتك واعتراضاتك' },
  { id: 'releases', kinds: ['release.done', 'release.failed'], label: 'الإصدارات' },
  { id: 'leading', kinds: ['lead.notice'], label: 'ما يخصّ قيادتك: الاعتراضات، وما حسمه المؤسس، وزميلك في القيادة' },
];

const MUTABLE = new Set(MUTE_GROUPS.flatMap((g) => g.kinds));
export const isMutable = (kind) => MUTABLE.has(kind);

/** The kinds kept from what the client sent: known, mutable, once each. */
export function cleanMutes(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((k) => typeof k === 'string' && MUTABLE.has(k)))];
}
