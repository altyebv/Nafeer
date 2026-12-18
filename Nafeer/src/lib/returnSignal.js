// ─── Do people see their returns? (docs/notifications.md N3) ──────────────────
// The founder's one number: from «أُعيد» to the author's first touch of the
// lesson after it (`reviewState.answeredAt`, stamped once by
// lib/lessonAccess.js). Split by whether the author has push on, which is what
// decides when the review email can stop (decision 3). Founder only: it
// measures the system, not a person (decision 5). Pure; the overview route
// passes the rows.

export const SIGNAL_DAYS = 60;
/** A return untouched this long is counted as waiting. */
export const WAITING_DAYS = 3;

const HOUR_MS = 3_600_000;

export function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

/**
 * `lessons`: { ownerId?, createdBy?, reviewState: { returnedAt, answeredAt } }
 * returned in the window. `pushOwners`: ids of people with push on.
 * Returns hours, rounded to a tenth.
 */
export function returnSignal(lessons, pushOwners = [], now = new Date()) {
  const withPush = new Set(pushOwners.map(String));
  const hours = { all: [], push: [], noPush: [] };
  let waiting = 0;
  let oldestWaitingAt = null;
  for (const l of lessons) {
    const r = l.reviewState || {};
    if (!r.returnedAt) continue;
    const returned = new Date(r.returnedAt);
    if (r.answeredAt) {
      const h = Math.max(0, (new Date(r.answeredAt) - returned) / HOUR_MS);
      hours.all.push(h);
      hours[withPush.has(String(l.ownerId || l.createdBy)) ? 'push' : 'noPush'].push(h);
    } else if (now - returned > WAITING_DAYS * 24 * HOUR_MS) {
      waiting++;
      if (!oldestWaitingAt || returned < oldestWaitingAt) oldestWaitingAt = returned;
    }
  }
  return {
    days: SIGNAL_DAYS,
    answered: hours.all.length,
    medianHours: round1(median(hours.all)),
    withPush: { n: hours.push.length, medianHours: round1(median(hours.push)) },
    withoutPush: { n: hours.noPush.length, medianHours: round1(median(hours.noPush)) },
    waiting,
    oldestWaitingAt,
  };
}
