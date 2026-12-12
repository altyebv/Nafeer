// ─── Lesson ownership and credit ──────────────────────────────────────────────
// docs/team-leads.md. `createdBy` is the author and never changes; `ownerId`
// is who is responsible now (null → the author); `credits` lists everyone who
// edited or reviewed the lesson, one entry per (contributor, kind).
//
// The rules are pure; `creditLesson` is the one write, a single update that
// refreshes an existing entry or adds a new one — never a duplicate.
//
// The app shows the credits under each lesson (`creditsForApp`, `appCredits`).

import { Lesson } from '@/lib/models/Lesson';
import { Contributor } from '@/lib/models/Contributor';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { FRIEND_NAME } from '@/shared/leaving';

// `helper` and `developer`: a need on the board delivered and accepted
// (docs/together.md C3, C5).
export const CREDIT_KINDS = ['author', 'editor', 'reviewer', 'helper', 'developer'];

const idOf = (v) => (v == null ? null : String(v));

/** Who is responsible for the lesson now. */
export function lessonOwnerId(lesson) {
  return idOf(lesson?.ownerId) || idOf(lesson?.createdBy);
}

/**
 * Whether `userId` wrote or now owns the lesson — the four-eyes rule refuses
 * a review by this person.
 */
export function isOwnWork(lesson, userId) {
  const id = idOf(userId);
  if (!id) return false;
  return idOf(lesson?.createdBy) === id || lessonOwnerId(lesson) === id;
}

/**
 * The credits list with one (contributor, kind) entry added or refreshed.
 * Pure: returns a new array. Used by the tests and by callers that already
 * hold the lesson; `creditLesson` does the same in the database.
 */
export function withCredit(credits = [], { contributorId, name = '', kind }, at = new Date()) {
  if (!CREDIT_KINDS.includes(kind)) throw new Error(`Unknown credit kind: ${kind}`);
  const id = idOf(contributorId);
  if (!id) return [...credits];

  const rest = credits.filter((c) => !(idOf(c.contributorId) === id && c.kind === kind));
  return [...rest, { contributorId, name, kind, at }];
}

/**
 * Adds or refreshes one credit on a lesson. Two updates at most: refresh the
 * entry if it exists, otherwise push it. Never throws into the caller — the
 * work it credits already happened.
 */
export async function creditLesson(contentId, { contributorId, name = '', kind }) {
  if (!CREDIT_KINDS.includes(kind) || !contributorId) return;
  const at = new Date();
  try {
    const refreshed = await Lesson.updateOne(
      { contentId, credits: { $elemMatch: { contributorId, kind } } },
      { $set: { 'credits.$.at': at, 'credits.$.name': name } },
    );
    if (refreshed.matchedCount) return;
    await Lesson.updateOne(
      { contentId, credits: { $not: { $elemMatch: { contributorId, kind } } } },
      { $push: { credits: { contributorId, name, kind, at } } },
    );
  } catch (e) {
    console.warn('[lesson credit failed]', contentId, kind, e.message);
  }
}

// ─── In the app ───────────────────────────────────────────────────────────────
// Basheer names who made a lesson at the foot of its page once a student has
// finished it, with a thank-you that is counted for them (docs/contract.md,
// lesson `credits`). Only display names leave Nafeer, never an account id.

// Builds that do not know HELPER or DEVELOPER show them as «مشاركة»
// (contract §6), so no minVersionCode change.
const APP_ROLE = { author: 'AUTHOR', editor: 'EDITOR', reviewer: 'REVIEWER', helper: 'HELPER', developer: 'DEVELOPER' };

/**
 * A lesson's credits as the app takes them: `[{ name, role }]`, authors first
 * (`createdBy`, then any `author` credit), then editors, then reviewers, each
 * in the order they were credited. A person is listed once, in their first
 * role. `nameOf(id)` is the person's name now; an account it does not name
 * (not a person, or no longer here) is left out. null when nobody is left.
 * Pure.
 */
/** The name a person is credited under: their own, or «أحد أصدقاء بشير». Pure. */
export const creditName = (p) =>
  (p?.status === 'left' && p.left?.remembered === 'friend' ? FRIEND_NAME : p?.name || '');

export function creditsForApp(lesson, nameOf) {
  const credited = (kind) => (lesson?.credits || [])
    .filter((c) => c.kind === kind)
    .sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0))
    .map((c) => c.contributorId);

  const seen = new Set();
  const out = [];
  for (const kind of CREDIT_KINDS) {
    const ids = kind === 'author' ? [lesson?.createdBy, ...credited(kind)] : credited(kind);
    for (const id of ids.map(idOf)) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const name = String(nameOf(id) || '').trim();
      if (name) out.push({ name, role: APP_ROLE[kind] });
    }
  }
  return out.length ? out : null;
}

/**
 * `creditsForApp` for each lesson: contentId → credits or null. Read from the
 * live lessons, not from what a release ships: a lesson being revised ships
 * its approved copy, which keeps no credits (lib/publishedCopy.js). Names are
 * the people's names now; the seed actor and the dev login are nobody, and
 * someone who left as a friend with no name is «أحد أصدقاء بشير»
 * (docs/leaving.md).
 */
export async function appCredits(contentIds = []) {
  const ids = [...new Set(contentIds)];
  if (!ids.length) return new Map();

  const lessons = await Lesson.find({ contentId: { $in: ids } })
    .select('contentId createdBy credits').lean();
  const people = [...new Set(lessons
    .flatMap((l) => [l.createdBy, ...(l.credits || []).map((c) => c.contributorId)])
    .map(idOf)
    .filter(Boolean))];
  const found = people.length
    ? await Contributor.find({ _id: { $in: people }, ...REAL_PEOPLE }).select('name status left.remembered').lean()
    : [];

  const names = new Map(found.map((p) => [idOf(p._id), creditName(p)]));
  return new Map(lessons.map((l) => [l.contentId, creditsForApp(l, (id) => names.get(id))]));
}
