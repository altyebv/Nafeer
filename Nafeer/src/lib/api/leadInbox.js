import { connectDB }   from '@/lib/db';
import { Lesson }      from '@/lib/models/Lesson';
import { Contributor } from '@/lib/models/Contributor';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { getReviewQueue } from '@/lib/api/reviewQueue';
import { isOwnWork, lessonOwnerId } from '@/lib/credits';
import { openImageRequests } from '@/lib/imageRequests';
import { Section } from '@/lib/models/Section';
import { Block } from '@/lib/models/Block';
import { reviewTally, turnOf, lastEvent } from '@/lib/conversation';

// ─── The lead's inbox (docs/team-leads.md, L1) ────────────────────────────────
// What needs the lead in their subject, in one request:
//   queue    — waiting for review, oldest first; items the lead wrote or owns
//              are marked `mine` and go to the co-lead or the owner instead
//   returned — sent back with comments and not resent yet
//   stale    — someone's draft with no writing for STALE_DAYS. Unclaimed
//              curriculum lessons are nobody's, so they are never stale.
//
// Three reads plus one name lookup, and only when the page is opened: no
// polling, no counts on every editor page.
//
// `conversations` (docs/review-conversation.md R1) is the same work seen as
// conversations, sorted by whose turn it is, plus lessons approved in the last
// DONE_DAYS. Two more reads: the waiting lessons' notes, and those approvals.

export const STALE_DAYS = 14;
export const DONE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

// Saving sections and blocks does not touch the lesson's own date, so a lesson
// being written would look abandoned. The latest of the lesson, its claim, its
// sections and its blocks. Two reads, only for the candidates.
async function lastWorked(lessons) {
  const latest = new Map();
  const note = (id, ...dates) => {
    const t = Math.max(latest.get(id)?.getTime() || 0, ...dates.map((d) => (d ? new Date(d).getTime() : 0)));
    latest.set(id, new Date(t));
  };
  for (const l of lessons) note(l.contentId, l.updatedAt, l.claimedAt);
  if (!lessons.length) return latest;

  const sections = await Section.find({ lessonContentId: { $in: lessons.map((l) => l.contentId) } })
    .select('contentId lessonContentId updatedAt').lean();
  const lessonOf = new Map(sections.map((s) => [s.contentId, s.lessonContentId]));
  for (const s of sections) note(s.lessonContentId, s.updatedAt);
  if (sections.length) {
    const blocks = await Block.find({ sectionContentId: { $in: [...lessonOf.keys()] } })
      .select('sectionContentId updatedAt').lean();
    for (const b of blocks) note(lessonOf.get(b.sectionContentId), b.updatedAt);
  }
  return latest;
}

// Authorship ids are used for `mine`, then left out of the response.
function forViewer({ createdBy, ownerId, ...item }, viewerId) {
  return { ...item, mine: isOwnWork({ createdBy, ownerId }, viewerId) };
}

/**
 * Single items as conversations: one per lesson, «عناصر منفردة» for the rest.
 * Each row carries its items, decided one by one or all at once.
 */
export function itemGroups(items, titles = {}) {
  const groups = new Map();
  for (const i of items) {
    const key = i.lessonId && titles[i.lessonId] ? i.lessonId : '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  return [...groups.entries()].map(([lessonId, list]) => {
    const mine = list.every((i) => i.mine);
    const at = list.reduce((min, i) => (new Date(i.submittedAt) < new Date(min) ? i.submittedAt : min), list[0].submittedAt);
    return {
      contentId: `items:${lessonId || 'alone'}`, type: 'items', lessonId: lessonId || null,
      title: lessonId ? `${titles[lessonId]} · عناصره` : 'عناصر منفردة', status: 'review',
      owner: null, mine, round: null, turn: turnOf({ status: 'review', mine }), why: 'review',
      at, tally: null, last: null,
      items: list.map((i) => ({ contentId: i.contentId, type: i.type, itemType: i.itemType, label: i.label, mine: i.mine, at: i.submittedAt })),
    };
  });
}

/** 'gone' when the author is no longer an approved member of the subject,
 * 'paused' while a lead has paused them, else null. */
export function authorState(person, subjectId, now = new Date()) {
  if (!person || person.status !== 'approved' || String(person.subject) !== String(subjectId)) return 'gone';
  const p = person.paused;
  if (p?.active && (!p.until || new Date(p.until) > now)) return 'paused';
  return null;
}

export async function getLeadInbox(subjectId, viewerId, now = new Date()) {
  await connectDB();
  const cutoff = new Date(now.getTime() - STALE_DAYS * DAY_MS);

  const [queue, imageRequests, drafts, done] = await Promise.all([
    getReviewQueue(subjectId),
    openImageRequests(subjectId),
    Lesson.find({
      subjectId,
      status: 'draft',
      $or: [{ 'reviewState.returned': true }, { updatedAt: { $lt: cutoff } }],
    })
      .select('contentId title updatedAt claimedAt reviewState createdBy ownerId notes')
      .sort({ updatedAt: 1 })
      .lean(),
    Lesson.find({ subjectId, status: 'approved', reviewedAt: { $gte: new Date(now.getTime() - DONE_DAYS * DAY_MS) } })
      .select('contentId title reviewedAt reviewState createdBy ownerId')
      .sort({ reviewedAt: -1 })
      .limit(30)
      .lean(),
  ]);
  const waitingDocs = queue.lessons.length
    ? await Lesson.find({ contentId: { $in: queue.lessons.map((l) => l.contentId) } })
      .select('contentId notes reviewState createdBy ownerId').lean()
    : [];
  const waitingById = new Map(waitingDocs.map((d) => [d.contentId, d]));

  const ownerIds = [...new Set([...drafts, ...waitingDocs, ...done].map(lessonOwnerId).filter(Boolean))];
  const people = ownerIds.length
    ? await Contributor.find({ _id: { $in: ownerIds }, ...REAL_PEOPLE }).select('name subject status paused').lean()
    : [];
  const nameOf = Object.fromEntries(people.map((p) => [String(p._id), p.name]));
  // An author who left the subject (or the platform) can't answer; a paused
  // one can't edit. The lead reassigns from the conversation (R5).
  const stateOf = Object.fromEntries(people.map((p) => [String(p._id), authorState(p, subjectId, now)]));
  const ownerState = (d) => stateOf[lessonOwnerId(d)] || null;

  const quiet = drafts.filter((d) => !d.reviewState?.returned && lessonOwnerId(d) in nameOf);
  const worked = await lastWorked(quiet);
  const stale = quiet
    .map((d) => ({ ...d, updatedAt: worked.get(d.contentId) }))
    .filter((d) => new Date(d.updatedAt) < cutoff)
    .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt))
    .slice(0, 100);

  const draftRow = (d) => ({
    contentId: d.contentId,
    title:     d.title,
    owner:     nameOf[lessonOwnerId(d)] || null,
    mine:      isOwnWork(d, viewerId),
    updatedAt: d.updatedAt,
  });

  const lessons = [...queue.lessons]
    .sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt))
    .map((i) => forViewer(i, viewerId));
  const others = [
    ...queue.concepts.map((i) => ({ ...i, type: 'concept' })),
    ...queue.feedItems.map((i) => ({ ...i, type: 'feedItem' })),
    ...queue.questions.map((i) => ({ ...i, type: 'question' })),
  ].map((i) => forViewer(i, viewerId));

  // Cards and questions sent alone, one conversation per lesson; concepts and
  // the rest under «عناصر منفردة» (R5). Thirty cards are one conversation.
  const groupLessonIds = [...new Set(others.map((i) => i.lessonId).filter(Boolean))];
  const groupTitles = groupLessonIds.length
    ? Object.fromEntries((await Lesson.find({ contentId: { $in: groupLessonIds } }).select('contentId title').lean())
      .map((l) => [l.contentId, l.title]))
    : {};

  const conversations = [
    ...lessons.map((l) => {
      const doc = waitingById.get(l.contentId) || {};
      // Round 2 and on: how the author answered the last return.
      const tally = reviewTally(doc.notes, doc.reviewState?.round || 0);
      return {
        contentId: l.contentId, type: 'lesson', title: l.label, status: 'review',
        owner: nameOf[lessonOwnerId(doc)] || null, ownerState: ownerState(doc), mine: l.mine, round: l.round,
        turn: turnOf({ status: 'review', mine: l.mine }), why: 'review',
        at: l.submittedAt, tally: tally.total ? tally : null,
        last: lastEvent({ notes: doc.notes, reviewState: doc.reviewState, status: 'review' }),
      };
    }),
    ...itemGroups(others, groupTitles),
    ...drafts.filter((d) => d.reviewState?.returned).map((d) => {
      const mine = isOwnWork(d, viewerId);
      const tally = reviewTally(d.notes, d.reviewState.round || 0);
      const turn = turnOf({ status: 'draft', returned: true, mine, tally });
      return {
        contentId: d.contentId, type: 'lesson', title: d.title, status: 'draft',
        owner: nameOf[lessonOwnerId(d)] || null, ownerState: ownerState(d), mine, round: d.reviewState.round || 0,
        turn, why: turn === 'me' ? 'answered' : 'returned',
        at: d.reviewState.returnedAt || d.updatedAt, tally,
        last: lastEvent({ notes: d.notes, reviewState: d.reviewState, status: 'draft' }),
      };
    }),
    ...stale.map((d) => ({
      contentId: d.contentId, type: 'lesson', title: d.title, status: 'draft',
      owner: nameOf[lessonOwnerId(d)] || null, mine: isOwnWork(d, viewerId), round: null,
      turn: 'them', why: 'stale', at: d.updatedAt, tally: null, last: null,
    })),
    ...done.map((d) => ({
      contentId: d.contentId, type: 'lesson', title: d.title, status: 'approved',
      owner: nameOf[lessonOwnerId(d)] || null, mine: isOwnWork(d, viewerId), round: d.reviewState?.round || 0,
      turn: 'done', why: 'approved', at: d.reviewedAt, tally: null, last: null,
    })),
  ];

  return {
    subjectId,
    staleDays: STALE_DAYS,
    doneDays: DONE_DAYS,
    conversations,
    queue: { lessons, others, total: queue.total },
    returned: drafts
      .filter((d) => d.reviewState?.returned)
      .map((d) => ({ ...draftRow(d), round: d.reviewState.round || 0, returnedAt: d.reviewState.returnedAt || null })),
    stale: stale.map(draftRow),
    // The owner uploads; the lead sees what their team is waiting for.
    imageRequests: imageRequests.map(({ metadata, ...r }) => r),
  };
}
