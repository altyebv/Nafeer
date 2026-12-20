import { connectDB } from '@/lib/db';
import { reviewStamp, atStamp, STALE_APPROVAL } from '@/lib/reviewStamp';
import { hasMissingImage, MISSING_IMAGE } from '@/lib/imageRequests';
import { unreadyWidget } from '@/lib/widgets';
import { lessonLevels } from '@/lib/basheerRules';
import { approveLessonItems, heldCards } from '@/lib/lessonItems';
import { Lesson }   from '@/lib/models/Lesson';
import { Concept }  from '@/lib/models/Concept';
import { FeedItem } from '@/lib/models/FeedItem';
import { Question } from '@/lib/models/Question';
import { Section }  from '@/lib/models/Section';
import { Block }    from '@/lib/models/Block';
import { Contributor } from '@/lib/models/Contributor';
import { trackStat } from '@/lib/trackStat';
import { ReviewError, validateReturnComments, noteState, awaitsOwner, notInReviewMessage } from '@/lib/review';
import { buildThread, reviewTally, wordsOf } from '@/lib/conversation';
import { LessonHistory } from '@/lib/models/LessonHistory';
import { getLessonWithContent } from '@/lib/api/lessons';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { buddyAfterApprovalLater } from '@/lib/buddy';
import { SubjectGuide } from '@/lib/models/SubjectGuide';

// ─── getReviewQueue ───────────────────────────────────────────────────────────
// Returns all content items with status='review', optionally filtered by subjectId.
// Used by the admin dashboard review tab.
//
export async function getReviewQueue(subjectId = null) {
  await connectDB();

  const filter = { status: 'review' };
  if (subjectId) filter.subjectId = subjectId;

  const [lessons, concepts, feedItems, questions] = await Promise.all([
    Lesson.find(filter)
      .select('contentId subjectId title unitContentId status version createdAt reviewState createdBy ownerId')
      .sort({ createdAt: -1 }).lean(),
    Concept.find(filter)
      .select('contentId subjectId titleAr type status version createdAt createdBy')
      .sort({ createdAt: -1 }).lean(),
    FeedItem.find(filter)
      .select('contentId subjectId lessonContentId type contentAr status version createdAt createdBy')
      .sort({ createdAt: -1 }).lean(),
    Question.find(filter)
      .select('contentId subjectId lessonContentId textAr type difficulty status version createdAt createdBy')
      .sort({ createdAt: -1 }).lean(),
  ]);

  // A waiting lesson's questions and cards are reviewed with it (lib/lessonItems.js).
  const waiting = new Set(lessons.map((l) => l.contentId));
  const alone = (list) => list.filter((d) => !waiting.has(d.lessonContentId));
  const cards = alone(feedItems);
  const asked = alone(questions);

  return {
    lessons:   lessons.map((d)  => mapItem(d, 'lesson')),
    concepts:  concepts.map((d) => mapItem(d, 'concept')),
    feedItems: cards.map((d)    => mapItem(d, 'feedItem')),
    questions: asked.map((d)    => mapItem(d, 'question')),
    total: lessons.length + concepts.length + cards.length + asked.length,
  };
}

// A question as QuestionTryout and LessonPhone take it: the editor's shape.
function playable(q) {
  const { _id, __v, createdBy, updatedBy, reviewedBy, history, contentId, sectionContentId, ...rest } = q;
  return { ...rest, id: contentId, sectionId: sectionContentId || null };
}

// ─── getEscalated ─────────────────────────────────────────────────────────────
// Returned lessons with a note the reviewer and the author could not agree on,
// raised to the owner (docs/review-conversation.md R2). Only notes still open
// in the current round count: one the owner settled leaves the list.
export async function getEscalated(subjectId = null) {
  await connectDB();
  const filter = {
    status: 'draft', 'reviewState.returned': true,
    notes: { $elemMatch: { 'escalated.at': { $ne: null }, 'escalated.settledAt': null, state: 'open' } },
  };
  if (subjectId) filter.subjectId = subjectId;
  const docs = await Lesson.find(filter)
    .select('contentId subjectId title notes reviewState createdBy ownerId')
    .limit(50).lean();
  return docs.flatMap((d) => {
    const round = d.reviewState?.round || 0;
    const raised = (d.notes || []).filter((n) => awaitsOwner(n) && (n.round ?? 0) === round);
    if (!raised.length) return [];
    const last = raised.reduce((a, b) => (new Date(b.escalated.at) > new Date(a.escalated.at) ? b : a));
    return [{
      contentId: d.contentId, subjectId: d.subjectId, label: d.title || '—',
      count: raised.length, at: last.escalated.at, byName: last.escalated.byName || '',
    }];
  }).sort((a, b) => new Date(a.at) - new Date(b.at));
}

function mapItem(doc, type) {
  return {
    _id:       doc._id,
    contentId: doc.contentId,
    subjectId: doc.subjectId,
    type,
    status:    doc.status,
    version:   doc.version,
    createdAt: doc.createdAt,
    label:     doc.title || doc.titleAr || doc.textAr || doc.contentAr || '—',
    itemType:  doc.type || null,       // content sub-type (MCQ, FLASH_CARD, etc.)
    difficulty: doc.difficulty || null,
    unitId:    doc.unitContentId || null,
    // Cards and questions: the lesson they belong to, to group them under
    // (docs/review-conversation.md R5). Concepts belong to none.
    lessonId:  doc.lessonContentId || null,
    // Lessons only: which round this is — a resubmission after a return is
    // round 2+, so the reviewer knows to check the earlier comments.
    round:     doc.reviewState ? (doc.reviewState.round || 0) + 1 : null,
    // When it entered review — the queue reads oldest first.
    submittedAt: doc.reviewState?.submittedAt || doc.createdAt,
    // Authorship, for the four-eyes rule on the lead's queue (lib/credits.js).
    createdBy: doc.createdBy ? String(doc.createdBy) : null,
    ownerId:   doc.ownerId ? String(doc.ownerId) : null,
  };
}

// ─── returnLesson ─────────────────────────────────────────────────────────────
// Reviewer sends a lesson in review back to its author with comments, each
// anchored to where it applies (lib/review.js). One write:
//   status review → draft, version +1, reviewState { returned, round+1, … },
//   the comments pushed as review_feedback notes of that round.
// The update is conditional on the lesson still being in review at the version
// read, so two reviewers cannot both return it.
//
// @param reviewer { id, name, role? } — the admin session, or a team lead with
//                 role 'lead' and id their Contributor _id (docs/team-leads.md)
//
export async function returnLesson(contentId, { comments = [], summary = '' } = {}, reviewer) {
  await connectDB();

  const lesson = await Lesson.findOne({ contentId }).lean();
  if (!lesson) throw new ReviewError('الدرس غير موجود', 'NOT_FOUND');
  if (lesson.status !== 'review') throw new ReviewError('الدرس ليس بانتظار المراجعة', 'NOT_IN_REVIEW');

  // What the lesson owns — anchors may only point here.
  const sections = await Section.find({ lessonContentId: contentId }).select('contentId').lean();
  const sectionIds = sections.map((s) => s.contentId);
  const [blocks, questions, feedItems] = await Promise.all([
    sectionIds.length ? Block.find({ sectionContentId: { $in: sectionIds } }).select('contentId').lean() : [],
    Question.find({ lessonContentId: contentId }).select('contentId').lean(),
    FeedItem.find({ lessonContentId: contentId }).select('contentId').lean(),
  ]);
  const owned = {
    section:  new Set(sectionIds),
    block:    new Set(blocks.map((b) => b.contentId)),
    question: new Set(questions.map((q) => q.contentId)),
    feed:     new Set(feedItems.map((f) => f.contentId)),
  };

  const all = summary?.trim()
    ? [{ text: summary, anchor: { kind: 'lesson' } }, ...comments]
    : comments;
  const clean = validateReturnComments(all, owned);

  const now = new Date();
  const round = (lesson.reviewState?.round || 0) + 1;
  const reviewerName = reviewer?.name || 'المراجِع';
  const notes = clean.map((c) => ({
    text:       c.text,
    // Admins have no Contributor _id; a lead does.
    authorId:   reviewer?.role === 'lead' ? reviewer.id : null,
    authorName: reviewerName,
    authorRole: reviewer?.role === 'lead' ? 'lead' : 'admin',
    noteType:   'review_feedback',
    state:      'open',
    createdAt:  now,
    anchor:     c.anchor,
    round,
  }));

  const version = (lesson.version || 1) + 1;
  const entry = {
    version,
    action:    'edited',
    by:        reviewer?.id,
    note:      notes.length ? `أُعيد للمؤلف مع ${notes.length} ملاحظة` : 'أُعيد للمؤلف',
    timestamp: now,
  };

  const updated = await Lesson.findOneAndUpdate(
    { contentId, status: 'review', version: lesson.version },
    {
      $set: {
        status:      'draft',
        version,
        reviewedBy:  reviewer?.id,
        reviewedAt:  now,
        changelog:   [...(lesson.changelog || []).slice(-9), entry],
        reviewState: {
          returned:       true,
          round,
          returnedAt:     now,
          returnedByName: reviewerName,
          answeredAt:     null,
          submittedAt:    lesson.reviewState?.submittedAt || null,
        },
      },
      $push: { notes: { $each: notes } },
      $inc:  { notesCount: notes.length },
    },
    { new: true },
  ).lean();

  if (!updated) throw new ReviewError('تغيّر الدرس أثناء المراجعة — حدّث الصفحة وحاول مجدداً', 'CONFLICT');
  return { contentId, status: 'draft', round, comments: notes.length };
}

// ─── approveOrReject ──────────────────────────────────────────────────────────
// Admin-only status transition: 'review' → 'approved' or 'review' → 'draft'
//
// @param contentId  - stable string content ID
// @param type       - 'lesson' | 'concept' | 'feedItem' | 'question'
// @param newStatus  - 'approved' | 'draft'
// @param adminObjId - MongoDB ObjectId string for the admin (for changelog)
// @param note       - optional note
// @param opts.onlyFromReview - refuse unless the item is in review right now.
//                    The lead routes pass it; the owner's dashboard may move
//                    anything, as before.
//
export async function approveOrReject(contentId, type, newStatus, adminObjId, note = '', { onlyFromReview = false, seen } = {}) {
  await connectDB();

  const MODEL_MAP = { lesson: Lesson, concept: Concept, feedItem: FeedItem, question: Question };
  const Model = MODEL_MAP[type];
  if (!Model) throw new Error('نوع محتوى غير صالح');

  const doc = await Model.findOne({ contentId });
  if (!doc) throw new Error('المحتوى غير موجود');
  if (onlyFromReview && doc.status !== 'review') {
    throw new ReviewError(notInReviewMessage(doc), 'NOT_IN_REVIEW');
  }

  // A lesson is approved only as the reviewer read it (lib/reviewStamp.js).
  const readOnly = type === 'lesson' && newStatus === 'approved' && seen !== undefined;
  if (readOnly && seen !== reviewStamp(doc)) throw new ReviewError(STALE_APPROVAL, 'STALE');

  if (type === 'lesson' && newStatus === 'approved' && await hasMissingImage(contentId)) {
    throw new ReviewError(MISSING_IMAGE, 'MISSING_IMAGE');
  }
  // A widget block that names no widget the app has, or whose settings break its rules (C5).
  const widgetIssue = type === 'lesson' && newStatus === 'approved' ? await unreadyWidget(contentId) : null;
  if (widgetIssue) throw new ReviewError(widgetIssue, 'MISSING_WIDGET');

  const newVersion = (doc.version || 1) + 1;
  const action = newStatus === 'approved' ? 'approved' : 'edited';
  const entry = {
    version:   newVersion,
    action,
    by:        adminObjId,
    note:      note || (newStatus === 'approved' ? 'اعتماد من لوحة التحكم' : 'إرجاع للمسودة'),
    timestamp: new Date(),
  };

  const existing = doc.changelog || [];
  // Conditional on the version read, so two reviewers cannot both act.
  const filter = {
    contentId,
    ...(onlyFromReview && { status: 'review', version: doc.version }),
    ...(readOnly && atStamp(doc)),
  };
  const res = await Model.updateOne(filter, {
    $set: {
      status:     newStatus,
      version:    newVersion,
      reviewedBy: adminObjId,
      reviewedAt: new Date(),
      changelog:  [...existing.slice(-9), entry],
      // An approved lesson is no longer "returned", whatever happened before.
      ...(type === 'lesson' && newStatus === 'approved' && { 'reviewState.returned': false, revising: false }),
      ...(type === 'concept' && newStatus === 'approved' && { published: null }),
    },
  });
  if ((onlyFromReview || readOnly) && !res.matchedCount) {
    throw new ReviewError('تغيّر العنصر أثناء المراجعة — حدّث الصفحة وحاول مجدداً', 'CONFLICT');
  }

  if (newStatus === 'approved' && type === 'lesson') await approveLessonItems(contentId, adminObjId);

  // Credit the original author, not the reviewing admin — a lesson shipping is
  // the author's effort paying off, and the only stat contributors see on their
  // own profile for "did this actually make it out the door".
  if (newStatus === 'approved' && type === 'lesson') {
    trackStat(doc.createdBy, 'publishedLessons');
    // A newcomer's first approved lesson ends their buddy pairing (C6).
    buddyAfterApprovalLater(doc.ownerId || doc.createdBy, contentId);
  }

  return { contentId, status: newStatus };
}
// The titles of the concepts among `ids` that are not in the app: neither
// approved, nor being edited from an approved version.
async function unapprovedConcepts(ids) {
  const used = [...new Set(ids.filter(Boolean))];
  if (!used.length) return [];
  const found = await Concept.find({ contentId: { $in: used } }).select('contentId titleAr status +published').lean();
  const byId = new Map(found.map((c) => [c.contentId, c]));
  return used.flatMap((id) => {
    const c = byId.get(id);
    return c && (c.status === 'approved' || c.published) ? [] : [c?.titleAr || id];
  });
}

// Options are stored as a list or as its JSON text.
function choicesOf(options) {
  let list = options;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list.map((o) => (typeof o === 'string' ? o : o?.text ?? JSON.stringify(o)));
}

function levelsOf(lesson, questions, feedItems) {
  const lessonId = lesson.contentId;
  return lessonLevels({ id: lessonId, metadata: lesson.metadata || {} }, {
    sections: lesson.sections.map((s) => ({
      id: s.contentId, lessonId, title: s.title, order: s.order ?? 0, partIndex: s.partIndex ?? 0,
      conceptIds: s.conceptIds || [], learningType: s.learningType,
    })),
    blocks: lesson.sections.flatMap((s) => s.blocks.map((b) => ({
      id: b.contentId, sectionId: s.contentId, type: b.type, content: b.content, metadata: b.metadata || {},
    }))),
    questions: questions.map((q) => ({ ...q, id: q.contentId, lessonId, sectionId: q.sectionContentId })),
    feedItems: feedItems.map((f) => ({ id: f.contentId, lessonId, type: f.type, conceptId: f.conceptContentId })),
  });
}

// ─── getLessonForReview ───────────────────────────────────────────────────────
// Everything the reviewer reads in one request (DS2 step 3): the lesson and
// its details, sections with their blocks, its questions and feed cards — the
// parts a review comment can be anchored to (lib/review.js ANCHOR_KINDS) —
// plus every review comment from earlier rounds, who wrote the lesson, and
// the subject's review checklist (models/SubjectGuide.js).
// Shared by the owner's dashboard and the lead's inbox. Returns null when the
// lesson does not exist.
//
export async function getLessonForReview(contentId) {
  await connectDB();
  const lesson = await getLessonWithContent(contentId);
  if (!lesson) return null;

  // What the author changed since the lesson was last returned (round 2), or
  // since it was sent (a change during the review): the walk marks those
  // screens (docs/review-conversation.md R4).
  const since = lesson.reviewState?.returnedAt || lesson.reviewState?.submittedAt || null;
  const [questions, feedItems, author, guide, history] = await Promise.all([
    // Practice questions and checkpoints together: the walk plays both
    // (docs/review-conversation.md R3), so they come whole.
    Question.find({ lessonContentId: contentId, status: { $ne: 'archived' } }).sort({ createdAt: 1 }).lean(),
    FeedItem.find({ lessonContentId: contentId, status: { $ne: 'archived' } }, 'contentId type contentAr back correctAnswer options explanation conceptContentId status').sort({ order: 1 }).lean(),
    // Seeded lessons are created by the seed actor; the author is whoever
    // wrote in it, so take the first real person of creator and last editor.
    // Used only when the lesson has no owner (assigned or claimed) to name.
    lesson.ownerId ? null : Contributor.findOne({ _id: { $in: [lesson.createdBy, lesson.updatedBy].filter(Boolean) }, ...REAL_PEOPLE }, 'name username').lean(),
    SubjectGuide.findOne({ subjectId: lesson.subjectId }, 'checklist').lean(),
    since
      ? LessonHistory.find({
        lessonContentId: contentId, entityType: { $in: ['lesson', 'section', 'block'] },
        action: { $in: ['created', 'edited', 'deleted'] }, timestamp: { $gt: since },
      }).select('action entityType entityContentId entityLabel byName diff timestamp').sort({ timestamp: 1 }).limit(300).lean()
      : [],
  ]);
  const sectionOfBlock = new Map(lesson.sections.flatMap((s) => s.blocks.map((b) => [b.contentId, s.contentId])));

  const checkpoints = questions.filter((q) => q.isCheckpoint);
  const practice = questions.filter((q) => !q.isCheckpoint);
  const held = await heldCards(feedItems.filter((f) => f.status !== 'approved'));
  const draftConcepts = await unapprovedConcepts([
    ...lesson.sections.flatMap((s) => [...(s.conceptIds || []), ...s.blocks.map((b) => b.conceptRef)]),
    ...practice.flatMap((q) => q.conceptIds || []),
    ...feedItems.map((f) => f.conceptContentId),
  ]);

  const review = (lesson.notes || [])
    .filter((n) => n.noteType === 'review_feedback')
    .map((n) => ({
      id: String(n._id), text: n.text, anchor: n.anchor || { kind: 'lesson' }, round: n.round ?? 0,
      state: noteState(n), stateAt: n.stateAt || null, stateByName: n.stateByName || null,
      replies: (n.replies || []).map((r) => ({ authorName: r.authorName, authorRole: r.authorRole, text: r.text, at: r.at })),
      escalated: awaitsOwner(n) ? { at: n.escalated.at, byName: n.escalated.byName } : null,
      createdAt: n.createdAt, authorName: n.authorName,
    }));

  return {
    id: lesson.contentId,
    subjectId: lesson.subjectId,
    unitContentId: lesson.unitContentId,
    title: lesson.title,
    summary: lesson.summary,
    status: lesson.status,
    version: lesson.version,
    // Concepts the lesson uses that a release would leave out.
    draftConcepts,
    // Sent back with an approval (lib/reviewStamp.js). The lesson is read
    // before its content, so a change in between moves it past this.
    stamp: reviewStamp(lesson),
    estimatedMinutes: lesson.estimatedMinutes,
    hook: lesson.metadata?.hook || null,
    hookAnswer: lesson.metadata?.hookAnswer || null,
    reviewState: lesson.reviewState || null,
    // Whose lesson it is: its owner (docs/team-leads.md L4), else the author.
    author: lesson.ownerId && lesson.attribution?.owner
      ? { name: lesson.attribution.owner.name, username: null }
      : author ? { name: author.name, username: author.username } : null,
    // As the phone draws them (LessonPhone): parts, order, block metadata.
    sections: lesson.sections.map((s) => ({
      id: s.contentId, title: s.title, kind: s.kind || 'GENERAL',
      order: s.order ?? 0, partIndex: s.partIndex ?? 0, learningType: s.learningType || null,
      by: s.createdBy ? String(s.createdBy) : null,
      blocks: s.blocks.map((b) => ({
        id: b.contentId, sectionId: s.contentId, type: b.type, content: b.content, caption: b.caption,
        order: b.order ?? 0, metadata: b.metadata || {},
        by: b.createdBy ? String(b.createdBy) : null,
      })),
    })),
    questions: practice.map((q) => ({
      id: q.contentId, text: q.textAr, type: q.type, difficulty: q.difficulty, answer: q.correctAnswer,
      choices: choicesOf(q.options), explanation: q.explanation || null,
      sourceDetails: q.sourceDetails || null, play: playable(q),
    })),
    // Recall questions asked inside sections (lib/checkpoints.js), in the
    // editor's shape so the phone places them as the app does.
    checkpoints: checkpoints.map(playable),
    feed: feedItems.map((f) => ({
      id: f.contentId, type: f.type, text: f.contentAr, back: f.back, answer: f.correctAnswer || null,
      choices: choicesOf(f.options), explanation: f.explanation || null, held: held.get(f.contentId) || null,
    })),
    review,
    checklist: guide?.checklist || [],
    // What the gaps cost in Basheer (docs/authoring-guide.md G3), worked out
    // here from the whole documents; shown only while the guide is on.
    levels: levelsOf(lesson, questions, feedItems),
    // Oldest first: { entity, id, sectionId, action, at, by, label, words }.
    // `servedAt` is the server's clock, which the walk compares edits with.
    since,
    servedAt: new Date(),
    edits: history.map((h) => ({
      entity: h.entityType, id: h.entityContentId, action: h.action, at: h.timestamp, by: h.byName || '',
      label: h.entityLabel || '', words: wordsOf(h.diff),
      sectionId: h.entityType === 'section' ? h.entityContentId
        : h.entityType === 'block' ? (sectionOfBlock.get(h.entityContentId) || h.diff?.sectionContentId?.from || h.diff?.sectionContentId?.to || null)
          : null,
    })),
  };
}

// ─── getReviewThread ──────────────────────────────────────────────────────────
// The review conversation of a lesson (docs/review-conversation.md R1): its
// review notes with their replies, the rounds, and what the author changed
// between a return and the next send (lib/conversation.js buildThread).
// Three reads: the lesson's notes, its sends and approvals, and the section and
// block edits since it was first sent.
export async function getReviewThread(contentId) {
  await connectDB();
  const [lesson, marks] = await Promise.all([
    Lesson.findOne({ contentId }).select('contentId title status notes reviewState reviewedAt').lean(),
    LessonHistory.find({ lessonContentId: contentId, action: { $in: ['reviewed', 'approved'] } })
      .select('action byName timestamp').sort({ timestamp: 1 }).limit(100).lean(),
  ]);
  if (!lesson) return null;

  const firstSend = marks.find((h) => h.action === 'reviewed')?.timestamp;
  const edits = firstSend
    ? await LessonHistory.find({
      lessonContentId: contentId,
      entityType: { $in: ['section', 'block'] },
      timestamp: { $gt: firstSend },
    }).select('action entityType entityContentId entityLabel byName diff timestamp')
      .sort({ timestamp: 1 }).limit(500).lean()
    : [];

  return {
    contentId: lesson.contentId,
    title: lesson.title,
    status: lesson.status,
    round: lesson.reviewState?.round || 0,
    returned: !!lesson.reviewState?.returned,
    tally: reviewTally(lesson.notes, lesson.reviewState?.round || 0),
    events: buildThread({
      notes: lesson.notes || [],
      reviewState: lesson.reviewState || {},
      status: lesson.status,
      reviewedAt: lesson.reviewedAt || null,
      history: [...marks, ...edits],
    }),
  };
}
