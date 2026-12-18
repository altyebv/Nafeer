// ─── Lesson review: returning with comments ───────────────────────────────────
// The rules of the review round trip, kept free of the database so they can be
// tested on their own. The writes live in lib/api/reviewQueue.js (return) and
// lib/api/lessons.js (resubmit, resolve).
//
// The round trip:
//   contributor sends   status draft → review           reviewState.submittedAt
//   reviewer returns    status review → draft            reviewState.returned, round+1
//                       + one review comment per point, each anchored to where
//                         it applies (the lesson, its details, a section, a
//                         block, a question or a feed card)
//   contributor fixes   marks each comment fixed, or replies to it
//   reviewer answers    replies, drops a comment, reopens one, or hands a
//                       disputed one to the platform owner
//   contributor resends allowed only once no comment of the round is open
//
// A note's `state` is open, fixed or dropped (docs/review-conversation.md R0).
//
// `status` itself keeps its four values, so nothing downstream — the Android
// export, the review queue, the version history — has to learn a new one.
// "Returned" is reviewState.returned on a draft.

export const ANCHOR_KINDS = ['lesson', 'meta', 'section', 'block', 'question', 'feed'];

export const MAX_RETURN_COMMENTS = 20;
export const MAX_COMMENT_LENGTH  = 1000;
export const MAX_REPLIES        = 20;
export const MAX_REPLY_LENGTH   = 1000;

export const NOTE_STATES = ['open', 'fixed', 'dropped'];

export class ReviewError extends Error {
  constructor(message, code = 'INVALID') {
    super(message);
    this.name = 'ReviewError';
    this.code = code;
  }
}

/**
 * Normalise and validate a reviewer's comments against what the lesson
 * actually contains. An anchor that names a section, block, question or feed
 * card from another lesson is refused, so a comment can never point at content
 * the contributor cannot open.
 *
 * @param comments [{ text, anchor?: { kind, id?, label? } }]
 * @param owned    { section: Set, block: Set, question: Set, feed: Set } of contentIds
 */
export function validateReturnComments(comments, owned) {
  if (!Array.isArray(comments)) throw new ReviewError('التعليقات يجب أن تكون قائمة');
  if (comments.length > MAX_RETURN_COMMENTS) {
    throw new ReviewError(`الحد الأقصى ${MAX_RETURN_COMMENTS} تعليقاً في الإرجاع الواحد`);
  }

  return comments.map((c, i) => {
    const text = typeof c?.text === 'string' ? c.text.trim() : '';
    if (!text) throw new ReviewError(`التعليق ${i + 1} فارغ`);
    if (text.length > MAX_COMMENT_LENGTH) throw new ReviewError(`التعليق ${i + 1} طويل جداً (الحد ${MAX_COMMENT_LENGTH} حرف)`);

    const kind = c.anchor?.kind || 'lesson';
    if (!ANCHOR_KINDS.includes(kind)) throw new ReviewError(`موضع التعليق ${i + 1} غير صالح`);

    let id = null;
    if (kind !== 'lesson' && kind !== 'meta') {
      id = typeof c.anchor?.id === 'string' ? c.anchor.id : '';
      if (!id || !owned[kind]?.has(id)) {
        throw new ReviewError(`التعليق ${i + 1} يشير إلى محتوى ليس في هذا الدرس`);
      }
    }

    const label = typeof c.anchor?.label === 'string' ? c.anchor.label.trim().slice(0, 120) : '';
    return { text, anchor: { kind, id, label } };
  });
}

/**
 * A comment a lead raised to the founder that the founder hasn't settled yet.
 * It is the founder's then, not the author's: it doesn't hold up a resend
 * (walk 2026-12-18). Once the founder answers, it is open as any other.
 */
export const awaitsOwner = (note) =>
  !!note?.escalated?.at && !note.escalated.settledAt && noteState(note) === 'open';

/**
 * Why an item is no longer reviewable, for the lead who opened it a moment
 * before the other lead decided (walk 2026-12-18: two leads at once).
 */
export function notInReviewMessage(doc) {
  if (doc?.status === 'approved') return 'اعتُمد هذا للتو بمراجعة أخرى — لا حاجة لمراجعته.';
  if (doc?.status === 'draft' && doc.reviewState?.returned) return 'أُعيد هذا إلى كاتبه للتو بمراجعة أخرى.';
  return 'لم يعد هذا بانتظار المراجعة — سحبه كاتبه أو حُسم للتو.';
}

/** The comments of the current round that still need the contributor. */
export function openReviewComments(lesson) {
  const round = lesson?.reviewState?.round || 0;
  return (lesson?.notes || []).filter(
    (n) => n.noteType === 'review_feedback' && noteState(n) === 'open' && (n.round ?? 0) === round && round > 0
      && !awaitsOwner(n),
  );
}

/**
 * Whether a lesson may move to `review`. Throws ReviewError('OPEN_COMMENTS')
 * while comments from the reviewer's last return are unresolved.
 */
export function assertCanSubmit(lesson) {
  const open = openReviewComments(lesson);
  if (open.length) {
    const err = new ReviewError(
      `بقي ${open.length} من ملاحظات المراجِع دون معالجة — عالجها ثم أعد الإرسال`,
      'OPEN_COMMENTS',
    );
    err.open = open.length;
    throw err;
  }
}

// ─── The conversation on a note (docs/review-conversation.md R0) ─────────────

/** A note's state; a note saved without one is open. */
export const noteState = (note) => (NOTE_STATES.includes(note?.state) ? note.state : 'open');

/** A reply's text, trimmed and checked. Throws ReviewError. */
export function validateReply(text, replies = []) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) throw new ReviewError('الرد فارغ');
  if (clean.length > MAX_REPLY_LENGTH) throw new ReviewError(`الرد طويل جداً (الحد ${MAX_REPLY_LENGTH} حرف)`);
  if ((replies?.length || 0) >= MAX_REPLIES) throw new ReviewError(`بلغت هذه الملاحظة حد الردود (${MAX_REPLIES})`);
  return clean;
}

/**
 * Who may do what to a note. `side` is the one acting:
 *   'author'   — someone who may edit the lesson (requireContentAccess)
 *   'reviewer' — a lead of the subject reviewing it (never their own work)
 *   'owner'    — the platform owner, who settles what a lead escalates
 *
 *   author:          fix, unfix (any note but a message); reply (review comments)
 *   reviewer, owner: reply; drop and reopen (review comments of the current
 *                    round); the reviewer alone escalates an open comment
 *
 * Returns the action's error message, or null when it is allowed.
 */
export const NOTE_ACTIONS = {
  author:   ['fix', 'unfix', 'reply'],
  reviewer: ['reply', 'drop', 'reopen', 'escalate'],
  owner:    ['reply', 'drop', 'reopen'],
};

/**
 * A reviewer's question to the author, «اسأله عنها» (docs/review-conversation.md
 * R5): a message note, sent at once rather than with a return. It never blocks
 * the resend and is never «fixed»; both sides reply under it.
 * @returns the trimmed text; throws ReviewError when empty or too long.
 */
export function validateQuestion(text) {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t) throw new ReviewError('السؤال فارغ', 'INVALID');
  if (t.length > MAX_REPLY_LENGTH) throw new ReviewError(`السؤال أطول من ${MAX_REPLY_LENGTH} حرف`, 'INVALID');
  return t;
}

/** An anchor from a request, made safe to store (a question's place). */
export function cleanAnchor(anchor) {
  const kind = ANCHOR_KINDS.includes(anchor?.kind) ? anchor.kind : 'lesson';
  const id = kind === 'lesson' || kind === 'meta' ? null : (typeof anchor?.id === 'string' ? anchor.id.slice(0, 120) : null);
  const label = typeof anchor?.label === 'string' ? anchor.label.trim().slice(0, 120) : '';
  return { kind, id, label };
}

export function noteActionError(action, note, side, lesson) {
  if (!NOTE_ACTIONS[side]?.includes(action)) return 'لا يمكنك هذا الإجراء على الملاحظة';
  const state = noteState(note);
  const review = note?.noteType === 'review_feedback';
  const current = review && (note.round ?? 0) === (lesson?.reviewState?.round || 0);

  switch (action) {
    case 'fix':
      if (note?.noteType === 'message') return 'الرسالة لا تُعالج';
      return state === 'open' ? null : 'الملاحظة ليست مفتوحة';
    case 'unfix':
      return state === 'fixed' ? null : 'الملاحظة لم تُعالج بعد';
    case 'reply':
      // A question «اسأله عنها» (a message note) is answered like a comment.
      if (!review && note?.noteType !== 'message') return 'الرد على ملاحظات المراجعة فقط';
      return state === 'dropped' ? 'أُسقطت هذه الملاحظة' : null;
    case 'drop':
      if (!current) return 'تُسقط ملاحظات الجولة الحالية فقط';
      return state === 'open' ? null : 'الملاحظة ليست مفتوحة';
    case 'reopen':
      if (!current) return 'يُعاد فتح ملاحظات الجولة الحالية فقط';
      return state === 'open' ? 'الملاحظة مفتوحة أصلاً' : null;
    case 'escalate':
      if (!current) return 'تُرفع ملاحظات الجولة الحالية فقط';
      if (state !== 'open') return 'الملاحظة ليست مفتوحة';
      return note?.escalated?.at ? 'رُفعت للمؤسس من قبل' : null;
    default:
      return 'إجراء غير معروف';
  }
}

/**
 * The fields an allowed action sets on a note. `actor` is { name }.
 * A reply is returned separately, to be pushed.
 */
export function noteActionChanges(action, actor, now = new Date()) {
  const by = actor?.name || '';
  switch (action) {
    case 'fix':      return { state: 'fixed',   stateAt: now, stateByName: by };
    case 'drop':     return { state: 'dropped', stateAt: now, stateByName: by };
    case 'unfix':
    case 'reopen':   return { state: 'open',    stateAt: now, stateByName: by };
    case 'escalate': return { escalated: { at: now, byName: by, byId: actor?.id ? String(actor.id) : '', settledAt: null } };
    default:         return {};
  }
}
