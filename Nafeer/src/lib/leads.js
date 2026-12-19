// ─── Team leads: the permission rules ─────────────────────────────────────────
// A lead is a contributor with extra authority over their own subject
// (docs/team-leads.md). Kept free of the database so the rules can be tested
// on their own; the guard (lib/api/guard.js) applies them per request.
//
// Nothing asks "is this person at least a lead". Every check names one
// permission on one subject, so a lead of Physics is a plain member everywhere
// else, and a lead without `canPublish` cannot publish.

export const LEAD_PERMISSIONS = [
  'canReview',            // approve / return lessons
  'canManageTeam',        // activity, assign, pause, announce, curriculum order
  'canDecideApplicants',  // approve / reject applicants
  'canEditInterview',     // the subject's interview questions
  'canIntervene',         // edit a member's lesson, with a reason
  'canPublish',           // ship the subject's release
];

// What a new lead starts with: the day-to-day work on, the risky parts off
// until the owner turns them on.
export const DEFAULT_LEAD_PERMISSIONS = {
  canReview:           true,
  canManageTeam:       true,
  canDecideApplicants: false,
  canEditInterview:    false,
  canIntervene:        false,
  canPublish:          false,
};

// One lead is the default; the second seat is for a co-lead, so a lead's own
// lessons have someone other than the owner to review them.
export const MAX_LEADS_PER_SUBJECT = 2;

export const isLeadPermission = (perm) => LEAD_PERMISSIONS.includes(perm);

/**
 * The lead record as the guard hands it on: null for a non-lead, otherwise
 * `active` plus every permission as a strict boolean. A missing field falls
 * back to the default, so documents written before a permission existed read
 * the way a new lead would.
 *
 * `subject` is the contributor's current subject. A lead appointed to another
 * subject (the contributor has since been moved) is no lead at all.
 */
export function normaliseLead(lead, subject) {
  if (!lead?.active || !lead.subject || lead.subject !== subject) return null;
  const out = { active: true, subject: lead.subject };
  for (const perm of LEAD_PERMISSIONS) {
    out[perm] = typeof lead[perm] === 'boolean' ? lead[perm] : DEFAULT_LEAD_PERMISSIONS[perm];
  }
  out.awayUntil = lead.awayUntil || null;
  out.covers = cleanCovers(lead.covers, lead.subject);
  return out;
}

/**
 * Whether `user` (as returned by requireContributor) may use `perm` on
 * `subjectId`. The owner (admin) may do everything everywhere.
 */
export function leadCan(user, perm, subjectId) {
  if (!isLeadPermission(perm)) throw new Error(`Unknown lead permission: ${perm}`);
  if (user?.role === 'admin') return true;
  if (!subjectId || !user?.subject || user.subject !== subjectId) return false;
  return user.lead?.active === true && user.lead.subject === subjectId && user.lead[perm] === true;
}

/**
 * Picks the permission fields out of an admin's request body. Unknown keys and
 * non-boolean values are dropped, so a body can never set `active`, `since` or
 * anything else on the lead record.
 */
export function pickLeadPermissions(body) {
  const out = {};
  for (const perm of LEAD_PERMISSIONS) {
    if (typeof body?.[perm] === 'boolean') out[perm] = body[perm];
  }
  return out;
}

// ─── Pausing a member (L2) ────────────────────────────────────────────────────

export const MAX_PAUSE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a contributor's `paused` record blocks writes at `now`. */
export function isPaused(paused, now = new Date()) {
  if (!paused?.active) return false;
  return !paused.until || new Date(paused.until) > now;
}

/**
 * The `paused` record a lead writes. `days` null or 0 means until lifted;
 * otherwise 1..MAX_PAUSE_DAYS. Throws on anything else.
 */
export function buildPause({ days = null, reason, by }, now = new Date()) {
  if (days != null && days !== 0 && !(Number.isInteger(days) && days >= 1 && days <= MAX_PAUSE_DAYS)) {
    throw new Error(`مدة الإيقاف من 1 إلى ${MAX_PAUSE_DAYS} يوماً، أو حتى الرفع`);
  }
  return {
    active: true,
    until:  days ? new Date(now.getTime() + days * DAY_MS) : null,
    reason,
    byId:   String(by.id),
    byName: by.name || '',
    at:     now,
  };
}

// ─── Away mode and the owner's fallback (L2) ─────────────────────────────────

// ─── Assigning a lesson (walk 2026-12-18) ────────────────────────────────────
// «أسند» hands out lessons nobody is writing. Taking one from someone who is
// still working on it is a takeover: it needs canIntervene and a reason, and
// they can appeal (lib/intervention.js). Without this, assign went round it.
export const ABANDONED_DAYS = 30;

/**
 * Whether a lead may assign a lesson held by `holder` (the current owner:
 * { status, email, paused, stats.lastActiveAt }, or null when nobody, or the
 * lead themself, holds it). `started`: the holder has written in it.
 *   'free'      — nobody's: unowned, the seed scaffold, its owner left, or
 *                 claimed or assigned and never started
 *   'abandoned' — the owner is paused or silent ABANDONED_DAYS; allowed, and
 *                 they are told
 *   'held'      — someone is on it (or joined and has no activity yet): refused
 */
export function assignVerdict(holder, { started = true, now = new Date() } = {}) {
  if (!holder || !started) return 'free';
  if (/@nafeer\.local$/i.test(holder.email || '')) return 'free';
  if (holder.status !== 'approved') return 'free';
  if (isPaused(holder.paused, now)) return 'abandoned';
  const last = holder.stats?.lastActiveAt;
  // No activity recorded yet: a newcomer, so still theirs.
  if (last && now - new Date(last) >= ABANDONED_DAYS * DAY_MS) return 'abandoned';
  return 'held';
}

// ─── Cover, assigned by the founder (decided 2026-12-19) ──────────────────────
// The founder may name subjects a lead covers (`lead.covers`). When no lead
// of such a subject can review a lesson (away, silent, none, or the only lead
// wrote it), the covering lead may review it: review only, never the team.
// Nothing is covered until the founder says so — teams start small.
export const MAX_COVERS = 3;

/** A lead's covers as stored, cleaned: known-looking ids, not their own subject. */
export function cleanCovers(list, ownSubject) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((s) => typeof s === 'string' && /^[A-Z_]{2,40}$/.test(s) && s !== ownSubject))].slice(0, MAX_COVERS);
}

/**
 * Whether `user` (as requireContributor returns them) may cover
 * `subjectId`: a reviewing lead the founder assigned to it, not in away
 * mode. Whether the subject needs cover right now is the caller's to check
 * (notify.js reviewersFor).
 */
export function canCover(user, subjectId, now = new Date()) {
  if (!subjectId || user?.role === 'admin' || !user?.lead?.canReview) return false;
  if (!(user.lead.covers || []).includes(subjectId)) return false;
  return !(user.lead.awayUntil && new Date(user.lead.awayUntil) > now);
}

// A lead with no activity for this long is treated as away.
export const LEAD_INACTIVE_DAYS = 14;
export const MAX_AWAY_DAYS = 60;

/**
 * Whether a lead is around to review: not in away mode, and active within
 * LEAD_INACTIVE_DAYS. `contributor` carries `lead` and `stats.lastActiveAt`.
 */
export function isLeadAvailable(contributor, now = new Date()) {
  const lead = contributor?.lead;
  if (!lead?.active) return false;
  if (lead.awayUntil && new Date(lead.awayUntil) > now) return false;
  const last = contributor.stats?.lastActiveAt;
  if (!last) return true;   // newly appointed, nothing recorded yet
  return now - new Date(last) < LEAD_INACTIVE_DAYS * DAY_MS;
}
