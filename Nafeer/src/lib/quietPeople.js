// ─── Who went quiet (the founder's overview, «هدأوا مؤخراً») ──────────────────
// Pure, so the rules are tested without a database.

export const QUIET_DAYS = 14;
const DAY_MS = 86_400_000;

/**
 * Working members with nothing done for QUIET_DAYS: since their last activity,
 * or, if they never started, since they joined. A newcomer of a week is not
 * quiet yet; the newcomers' card already shows them. Never-started first,
 * then the longest quiet.
 */
export function quietPeople(approved, now = Date.now()) {
  return (approved || [])
    .filter((c) => {
      if (!c.onboarded) return false;
      const since = c.stats?.lastActiveAt || c.onboardedAt || c.createdAt;
      return !since || now - new Date(since).getTime() > QUIET_DAYS * DAY_MS;
    })
    .map((c) => ({
      id: String(c._id), name: c.name, subject: c.subject || null,
      lastActiveAt: c.stats?.lastActiveAt || null, joinedAt: c.onboardedAt || c.createdAt || null,
    }))
    .sort((a, b) => (a.lastActiveAt ? new Date(a.lastActiveAt) : 0) - (b.lastActiveAt ? new Date(b.lastActiveAt) : 0));
}

/**
 * Adds the latest welcome or check-in their lead sent (the inbox rows), so the
 * founder doesn't nudge on top of a lead who already reached out. `rows` is
 * [{ _id: contributorId, kind, actorName, at }], the newest per person.
 */
export function withReachOut(people, rows) {
  const by = new Map((rows || []).map((r) => [String(r._id), r]));
  return people.map((p) => {
    const r = by.get(p.id);
    return r ? { ...p, reachedOut: { kind: r.kind, by: r.actorName || '', at: r.at } } : p;
  });
}
