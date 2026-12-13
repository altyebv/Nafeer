import { after } from 'next/server';
import { connectDB } from '@/lib/db';
import { CommunitySnapshot, SNAPSHOT_ID } from '@/lib/models/CommunitySnapshot';
import { Lesson } from '@/lib/models/Lesson';
import { Unit } from '@/lib/models/Unit';
import { Contributor } from '@/lib/models/Contributor';
import { Announcement } from '@/lib/models/announcement';
import { Thanks } from '@/lib/models/Thanks';
import { Buddy } from '@/lib/models/Buddy';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { SUBJECTS_CATALOG } from '@/shared/curriculum';
import { FRIEND_NAME } from '@/shared/leaving';

// ─── The shared picture (docs/together.md C1) ─────────────────────────────────
// Every subject's progress, the week in plain lines, moments and leads' lines,
// in one document (models/CommunitySnapshot.js). Built here:
//
//   - by the daily cron (Vercel's free plan runs it once a day)
//   - when a reader finds it older than an hour: they get the old copy, and
//     the rebuild runs after the response (readCommunity)
//   - an approval only marks it stale (markCommunityStale), so the next
//     reader rebuilds it
//
// No ranking: subjects keep book order, and nothing compares people.

const DAY_MS = 86_400_000;
export const FRESH_MS = 60 * 60 * 1000;
export const MOMENT_DAYS = 30;
export const LEAD_LINE_DAYS = 14;
const MAX_MOMENTS = 20;
const MAX_LEAD_LINES = 5;

const SUBJECT_NAME = Object.fromEntries(SUBJECTS_CATALOG.map((s) => [s.id, s.nameAr]));
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** Lessons that reached students: approved, or approved and being revised. */
export const isApproved = (l) => l.status === 'approved' || l.revising === true;
const authorOf = (l) => String(l.ownerId || l.createdBy || '');

/** Subject bars in book order; subjects with nothing planned are left out. */
export function subjectBars(counts, catalog = SUBJECTS_CATALOG) {
  const byId = new Map(counts.map((c) => [c._id, c]));
  return [...catalog]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((s) => ({ id: s.id, name: s.nameAr, planned: byId.get(s.id)?.planned || 0, approved: byId.get(s.id)?.approved || 0 }))
    .filter((s) => s.planned > 0);
}

/**
 * Moments from the last 30 days:
 *   first  someone's first lesson approved
 *   unit   a unit whose lessons are all approved
 * `lessons`: every non-archived lesson (subjectId, unitContentId, status,
 * revising, reviewedAt, createdBy, ownerId). `people`: Map id → name, real
 * people only — anyone else is left out of a moment. `buddies`: Map newcomer
 * id → their buddy's id, for a first lesson reached with one (C6): «— بمرافقة».
 */
export function deriveMoments({ lessons, units, people, buddies = new Map(), now = new Date() }) {
  const since = now.getTime() - MOMENT_DAYS * DAY_MS;
  const recent = (d) => d && new Date(d).getTime() >= since;
  const moments = [];

  // First approved lesson, per person.
  const firstAt = new Map();
  for (const l of lessons) {
    if (!isApproved(l) || !l.reviewedAt) continue;
    const who = authorOf(l);
    const at = new Date(l.reviewedAt).getTime();
    const prev = firstAt.get(who);
    if (!prev || at < prev.at) firstAt.set(who, { at, subjectId: l.subjectId });
  }
  for (const [who, f] of firstAt) {
    if (!people.has(who) || !recent(f.at)) continue;
    const buddy = buddies.get(who);
    const withBuddy = buddy && people.has(buddy) ? ` — بمرافقة ${firstName(people.get(buddy))}` : '';
    moments.push({
      id: `first:${who}`, kind: 'first', subjectId: f.subjectId, at: new Date(f.at),
      people: withBuddy ? [who, buddy] : [who],
      text: `اعتُمد أول درس ل${firstName(people.get(who))} في مادة ${SUBJECT_NAME[f.subjectId] || ''}${withBuddy}`.replace(/\s+/g, ' ').trim(),
    });
  }

  // A unit finished: every lesson in it approved, the last one recently.
  const byUnit = new Map();
  for (const l of lessons) {
    if (!l.unitContentId) continue;
    if (!byUnit.has(l.unitContentId)) byUnit.set(l.unitContentId, []);
    byUnit.get(l.unitContentId).push(l);
  }
  const unitTitle = new Map(units.map((u) => [u.contentId, u.title]));
  for (const [unitId, ls] of byUnit) {
    if (!ls.length || !ls.every(isApproved)) continue;
    const last = Math.max(...ls.map((l) => (l.reviewedAt ? new Date(l.reviewedAt).getTime() : 0)));
    if (!recent(last)) continue;
    const subjectId = ls[0].subjectId;
    moments.push({
      id: `unit:${unitId}`, kind: 'unit', subjectId, at: new Date(last),
      people: [...new Set(ls.map(authorOf))].filter((id) => people.has(id)),
      text: `أنهى فريق ${SUBJECT_NAME[subjectId] || ''} وحدة «${unitTitle.get(unitId) || ''}»`.replace(/\s+/g, ' '),
    });
  }

  return moments.sort((a, b) => b.at - a.at).slice(0, MAX_MOMENTS);
}

/** The week: lessons approved (and in how many subjects), members joined. */
export function weekOf(lessons, joined, now = new Date()) {
  const since = now.getTime() - 7 * DAY_MS;
  const week = lessons.filter((l) => isApproved(l) && l.reviewedAt && new Date(l.reviewedAt).getTime() >= since);
  return { lessons: week.length, subjects: new Set(week.map((l) => l.subjectId)).size, joined };
}

/**
 * The newest community line of each subject's leads, newest first. A line
 * whose author left as a friend with no name (`fromFriend`) is signed
 * «أحد أصدقاء بشير» (docs/leaving.md).
 */
export function leadLinesOf(announcements) {
  const seen = new Set();
  const out = [];
  for (const a of announcements) {
    const subjectId = a.targetSubjects?.[0] || null;
    if (!subjectId || seen.has(subjectId)) continue;
    seen.add(subjectId);
    out.push({ id: String(a._id), text: a.body, by: a.fromFriend ? FRIEND_NAME : firstName(a.authorName), subjectId, at: a.createdAt });
    if (out.length >= MAX_LEAD_LINES) break;
  }
  return out;
}

/** Rebuild the snapshot from the database and store it. */
export async function buildCommunity(now = new Date()) {
  await connectDB();
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const [lessons, units, joined, announcements, guided] = await Promise.all([
    Lesson.find({ status: { $ne: 'archived' } })
      .select('subjectId unitContentId status revising reviewedAt createdBy ownerId').lean(),
    Unit.find({}).select('contentId title').lean(),
    Contributor.countDocuments({ status: 'approved', onboardedAt: { $gte: weekAgo }, ...REAL_PEOPLE }),
    Announcement.find({ community: true, createdAt: { $gte: new Date(now.getTime() - LEAD_LINE_DAYS * DAY_MS) } })
      .sort({ createdAt: -1 }).limit(50).select('body authorName leadAuthorId targetSubjects createdAt').lean(),
    // First lessons reached with a buddy (C6), for «— بمرافقة».
    Buddy.find({ endReason: 'first-lesson', endedAt: { $gte: new Date(now.getTime() - MOMENT_DAYS * DAY_MS) } })
      .select('newcomerId buddyId').lean(),
  ]);
  const buddies = new Map(guided.map((b) => [String(b.newcomerId), String(b.buddyId)]));

  // Lines by a lead who has since left as a friend lose the name.
  const lineAuthors = [...new Set(announcements.map((a) => a.leadAuthorId).filter((id) => /^[a-f\d]{24}$/i.test(String(id || ''))))];
  const friends = lineAuthors.length
    ? new Set((await Contributor.find({ _id: { $in: lineAuthors }, status: 'left', 'left.remembered': 'friend' }).select('_id').lean()).map((c) => String(c._id)))
    : new Set();
  const lines = announcements.map((a) => (friends.has(String(a.leadAuthorId)) ? { ...a, fromFriend: true } : a));

  const counts = new Map();
  for (const l of lessons) {
    const c = counts.get(l.subjectId) || { _id: l.subjectId, planned: 0, approved: 0 };
    c.planned += 1;
    if (isApproved(l)) c.approved += 1;
    counts.set(l.subjectId, c);
  }

  const authorIds = [...new Set([...lessons.filter(isApproved).map(authorOf), ...buddies.values()].filter(Boolean))];
  const peopleDocs = authorIds.length
    ? await Contributor.find({ _id: { $in: authorIds }, status: 'approved', ...REAL_PEOPLE }).select('_id name').lean()
    : [];
  const people = new Map(peopleDocs.map((p) => [String(p._id), p.name]));

  const moments = deriveMoments({ lessons, units, people, buddies, now });
  // Claps survive a rebuild: counted back from the thanks themselves.
  const claps = moments.length
    ? await Thanks.aggregate([
      { $match: { 'target.kind': 'moment', 'target.id': { $in: moments.map((m) => m.id) } } },
      { $group: { _id: '$target.id', n: { $sum: 1 } } },
    ])
    : [];
  const clapsOf = new Map(claps.map((c) => [c._id, c.n]));

  const doc = {
    builtAt: now,
    subjects: subjectBars([...counts.values()]),
    week: weekOf(lessons, joined, now),
    moments: moments.map((m) => ({ ...m, claps: clapsOf.get(m.id) || 0 })),
    leadLines: leadLinesOf(lines),
  };
  await CommunitySnapshot.replaceOne({ _id: SNAPSHOT_ID }, doc, { upsert: true });
  return { _id: SNAPSHOT_ID, ...doc };
}

/** What readers get: the snapshot without its _id. */
export function shapeCommunity(snap) {
  if (!snap) return null;
  return {
    builtAt: snap.builtAt,
    subjects: snap.subjects || [],
    week: snap.week || { lessons: 0, subjects: 0, joined: 0 },
    moments: (snap.moments || []).map((m) => ({ ...m, people: (m.people || []).map(String) })),
    leadLines: snap.leadLines || [],
  };
}

/**
 * Read the snapshot. Built on the spot only the very first time; when older
 * than an hour the reader gets it as it is and it is rebuilt afterwards.
 */
export async function readCommunity(now = new Date()) {
  await connectDB();
  const snap = await CommunitySnapshot.findById(SNAPSHOT_ID).lean();
  if (!snap) return shapeCommunity(await buildCommunity(now));
  if (!snap.builtAt || now - new Date(snap.builtAt) > FRESH_MS) {
    try {
      after(async () => {
        await buildCommunity().catch((e) => console.warn('[community rebuild]', e.message));
        // The honours an approval earned show within the hour too (lib/honours.js).
        const { awardWorkHonours } = await import('@/lib/honours');
        await awardWorkHonours().catch((e) => console.warn('[honours]', e.message));
      });
    } catch {
      // Outside a request (a script): rebuild later.
    }
  }
  return shapeCommunity(snap);
}

/** After an approval or a lead's line: the next reader rebuilds. */
export function markCommunityStale() {
  return CommunitySnapshot.updateOne({ _id: SNAPSHOT_ID }, { $set: { builtAt: new Date(0) } })
    .catch((e) => console.warn('[community stale]', e.message));
}
