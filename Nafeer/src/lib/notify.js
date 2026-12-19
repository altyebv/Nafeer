// ─── notify.js (docs/notifications.md) ────────────────────────────────────────
// The one way a notification is made. Writes the members' inbox rows
// (models/Notification.js) and, for the push kinds, sends to their phones
// (lib/push.js).
//
//   await notify([ownerId], { kind: 'lesson.returned', title, body, link, ref, actorName }, { skip: actorId });
//
// Never throws: a notification that fails never fails the action that caused
// it. Seed accounts and anyone not approved are skipped, and so is `skip`
// (whoever did it is not told about their own act).

import { connectDB } from '@/lib/db';
import { Notification } from '@/lib/models/Notification';
import { Contributor } from '@/lib/models/Contributor';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { normaliseLead, isLeadAvailable } from '@/lib/leads';
import { sendPush } from '@/lib/push';
import { isMutable } from '@/shared/inbox';

// Every kind there is. `push`: also sent to the phone once N2 is built; kept to
// what waits on the person, or a person asking after them.
export const KINDS = {
  'lesson.returned':     { push: true },
  'lesson.approved':     { push: true },
  'lesson.assigned':     { push: false },
  'lesson.intervention': { push: false },
  'review.requested':    { push: true },
  'review.reply':        { push: false },
  checkin:               { push: true },
  welcome:               { push: false },
  thanks:                { push: false },
  honour:                { push: false },
  'appeal.decided':      { push: false },
  'request.status':      { push: false },
  'release.done':        { push: false },
  'release.failed':      { push: false },
  // To a lead: an appeal against their decision and how it ended, what the
  // founder settled, a cancelled release, a change of co-lead (walk 2026-12-18).
  'lead.notice':         { push: false },
  // To a member: their editing was paused, with the reason and the appeal.
  'member.paused':       { push: true },
};

export const TITLE_MAX = 120;
export const BODY_MAX = 280;

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const EPOCH = new Date(0);

/** Cuts to `max` characters, ending with «…» when cut. */
export function clip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** The distinct, valid recipient ids, without `skip`. */
export function recipientIds(toIds, skip = null) {
  const out = new Set();
  for (const id of [].concat(toIds || [])) {
    const s = id == null ? '' : String(id);
    if (OBJECT_ID.test(s) && s !== String(skip ?? '')) out.add(s);
  }
  return [...out];
}

/**
 * The bulkWrite operations for one notification to `people`
 * ({ _id, notifSeenAt }). With a `ref`, a row on the same kind and ref that
 * the person hasn't seen yet is updated and counted, not repeated.
 */
export function notificationOps(people, n, now = new Date()) {
  const fields = {
    title: clip(n.title, TITLE_MAX),
    body: clip(n.body, BODY_MAX),
    link: n.link || '',
    actorName: n.actorName || '',
    at: now,
  };
  return people.map((p) => (n.ref
    ? {
      updateOne: {
        filter: { to: p._id, kind: n.kind, ref: String(n.ref), at: { $gt: p.notifSeenAt || EPOCH } },
        update: { $set: fields, $inc: { count: 1 } },
        upsert: true,
      },
    }
    : { insertOne: { document: { to: p._id, kind: n.kind, ref: null, count: 1, ...fields } } }));
}

/**
 * Tells `toIds`. `n` is { kind, title, body?, link?, ref?, actorName?, push? }.
 * `push` overrides the kind's own (KINDS) for this one notification.
 * Returns how many people it reached.
 */
export async function notify(toIds, n, { skip = null, now = new Date() } = {}) {
  try {
    if (!n || !KINDS[n.kind]) throw new Error(`unknown kind: ${n?.kind}`);
    if (!clip(n.title, TITLE_MAX)) throw new Error('a notification needs a title');
    const ids = recipientIds(toIds, skip);
    if (!ids.length) return 0;
    await connectDB();
    const pushing = n.push ?? KINDS[n.kind].push;
    // Those who muted this kind are left out (shared/inbox.js MUTE_GROUPS).
    const muted = isMutable(n.kind) ? { notifMute: { $ne: n.kind } } : {};
    const people = await Contributor.find({ _id: { $in: ids }, status: 'approved', ...REAL_PEOPLE, ...muted })
      .select(pushing ? '_id notifSeenAt +push' : '_id notifSeenAt').lean();
    if (!people.length) return 0;
    await Notification.bulkWrite(notificationOps(people, n, now), { ordered: false });
    // The dot in the editor compares this with notifSeenAt (shared/inbox.js).
    await Contributor.updateMany({ _id: { $in: people.map((p) => p._id) } }, { $set: { notifAt: now } });
    if (pushing) await sendPush(people.filter((p) => p.push?.length), n, now);
    return people.length;
  } catch (e) {
    console.warn('[notify]', n?.kind, e.message);
    return 0;
  }
}

export const INBOX_LIMIT = 50;

/**
 * Opening the inbox (GET /api/notifications): the newest rows, and it is now
 * seen. One read and one write. `seenAt` is the time before this opening, so
 * the drawer can still mark what was new.
 */
export async function openInbox(userId, now = new Date()) {
  await connectDB();
  const [me, rows] = await Promise.all([
    Contributor.findOneAndUpdate({ _id: userId }, { $set: { notifSeenAt: now } }, { projection: { notifSeenAt: 1 } }).lean(),
    Notification.find({ to: userId }).sort({ at: -1 }).limit(INBOX_LIMIT)
      .select('kind title body link actorName count at').lean(),
  ]);
  return {
    seenAt: me?.notifSeenAt || null,
    items: rows.map((r) => ({
      id: String(r._id), kind: r.kind, title: r.title, body: r.body || '', link: r.link || '',
      actorName: r.actorName || '', count: r.count || 1, at: r.at,
    })),
  };
}

/**
 * The leads who would review a lesson in `subjectId` now: active, allowed to
 * review, and not away (lib/leads.js isLeadAvailable). Their ids.
 */
export async function reviewersOf(subjectId, now = new Date()) {
  if (!subjectId) return [];
  await connectDB();
  const leads = await Contributor.find({
    'lead.active': true, 'lead.subject': subjectId, subject: subjectId, status: 'approved', ...REAL_PEOPLE,
  }).select('_id subject lead stats.lastActiveAt').lean();
  return leads
    .filter((c) => normaliseLead(c.lead, c.subject)?.canReview && isLeadAvailable(c, now))
    .map((c) => String(c._id));
}

/**
 * The leads the founder assigned to cover `subjectId` (lib/leads.js
 * canCover) who could review now: active, reviewing, not away. Their ids.
 */
export async function coversOf(subjectId, now = new Date()) {
  if (!subjectId) return [];
  await connectDB();
  const leads = await Contributor.find({
    'lead.active': true, 'lead.covers': subjectId, status: 'approved', ...REAL_PEOPLE,
  }).select('_id subject lead stats.lastActiveAt').lean();
  return leads
    .filter((c) => normaliseLead(c.lead, c.subject)?.canReview && isLeadAvailable(c, now))
    .map((c) => String(c._id));
}

/**
 * Who reviews a lesson in `subjectId` written by `authorId` now: the
 * subject's own leads but the author; with none, the leads assigned to cover
 * it, `cover: true`. One read, two when it falls to cover.
 */
export async function reviewersFor(subjectId, authorId = null, now = new Date()) {
  const not = (id) => String(id) !== String(authorId);
  const own = (await reviewersOf(subjectId, now)).filter(not);
  if (own.length) return { ids: own, cover: false };
  const cover = (await coversOf(subjectId, now)).filter(not);
  return { ids: cover, cover: cover.length > 0 };
}
