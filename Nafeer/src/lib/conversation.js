// ─── Review as a conversation (docs/review-conversation.md R1) ───────────────
// Pure: whose turn a lesson's review is, how far its notes have come, and the
// thread a reviewer reads — built from what the lesson already stores (its
// review notes and their replies, reviewState) and its change history. No new
// collection, nothing polled.

import { noteState, awaitsOwner } from '@/lib/review';

const time = (v) => (v ? new Date(v).getTime() || 0 : 0);

/** A reply written by the lesson's side, not the reviewer's. */
const fromAuthor = (reply) => reply?.authorRole === 'contributor';

/** The review notes of one round. */
export const roundNotes = (notes, round) => (notes || []).filter(
  (n) => n.noteType === 'review_feedback' && (n.round ?? 0) === round,
);

/**
 * How a round's notes stand. `answered` counts open notes whose last word is
 * the author's — the reviewer owes them an answer.
 */
export function reviewTally(notes, round) {
  const list = roundNotes(notes, round);
  const tally = { total: list.length, open: 0, fixed: 0, dropped: 0, answered: 0, escalated: 0 };
  for (const n of list) {
    const state = noteState(n);
    tally[state] += 1;
    const last = (n.replies || []).at(-1);
    if (state === 'open' && fromAuthor(last)) tally.answered += 1;
    if (awaitsOwner(n)) tally.escalated += 1;
  }
  return tally;
}

/**
 * Whose turn it is: 'me' (the reviewer looking), 'them' (the author, or the
 * other reviewer for the viewer's own lesson) or 'done'.
 *   in review          → me; my own lesson → them (four-eyes)
 *   returned           → me when the author answered a note and nobody has
 *                        replied since; them otherwise
 *   stale draft        → them
 *   approved recently  → done
 */
export function turnOf({ status, returned = false, mine = false, tally = null }) {
  if (status === 'approved') return 'done';
  if (status === 'review') return mine ? 'them' : 'me';
  if (returned && !mine && tally?.answered > 0) return 'me';
  return 'them';
}

/** The last thing that happened on a lesson's review, for its row. */
export function lastEvent({ notes = [], reviewState = {}, status, reviewedAt = null }) {
  const events = [];
  if (reviewState?.submittedAt) events.push({ kind: 'sent', at: reviewState.submittedAt });
  if (reviewState?.returnedAt) events.push({ kind: 'returned', at: reviewState.returnedAt, by: reviewState.returnedByName });
  if (status === 'approved' && reviewedAt) events.push({ kind: 'approved', at: reviewedAt });
  for (const n of notes) {
    if (n.noteType !== 'review_feedback') continue;
    for (const r of n.replies || []) events.push({ kind: 'reply', at: r.at, by: r.authorName, fromAuthor: fromAuthor(r) });
    if (n.stateAt && noteState(n) !== 'open') events.push({ kind: noteState(n), at: n.stateAt, by: n.stateByName });
  }
  return events.sort((a, b) => time(b.at) - time(a.at))[0] || null;
}

// ─── The thread ───────────────────────────────────────────────────────────────

function noteEvent(n, round) {
  return {
    kind: 'note',
    id: String(n._id ?? n.id),
    round,
    at: n.createdAt,
    by: n.authorName || '',
    role: n.authorRole || 'contributor',
    text: n.text,
    anchor: n.anchor || { kind: 'lesson', id: null, label: '' },
    state: noteState(n),
    stateAt: n.stateAt || null,
    stateByName: n.stateByName || '',
    escalated: awaitsOwner(n) ? { at: n.escalated.at, byName: n.escalated.byName || '' } : null,
    replies: (n.replies || []).map((rep) => ({
      by: rep.authorName || '', role: rep.authorRole || 'contributor', text: rep.text, at: rep.at,
    })),
  };
}

const ENTITY = { section: 'قسماً', block: 'عنصراً', lesson: 'تفاصيل الدرس' };

/** A text change worth showing before/after: the block's or section's words. */
export function wordsOf(diff) {
  for (const field of ['content', 'title', 'caption', 'summary']) {
    const d = diff?.[field];
    if (d && (typeof d.from === 'string' || typeof d.to === 'string')) {
      return { field, from: typeof d.from === 'string' ? d.from : '', to: typeof d.to === 'string' ? d.to : '' };
    }
  }
  return null;
}

/**
 * The review thread, oldest first:
 *   { kind: 'round', round, at }                  a divider: the lesson was sent
 *   { kind: 'note', … the note, replies, state }  a reviewer's comment
 *   { kind: 'returned', at, by, round, count }    sent back with `count` notes
 *   { kind: 'edit', at, by, entity, label, words } the author changed something
 *                                                  between a return and a resend
 *   { kind: 'approved', at, by }
 *
 * `history` is LessonHistory rows of the lesson, any order. Edits are folded:
 * one event per changed section or block per round, first `from` to last `to`.
 */
export function buildThread({ notes = [], reviewState = {}, status, reviewedAt = null, history = [] }) {
  const rows = [...history].sort((a, b) => time(a.timestamp) - time(b.timestamp));
  const events = [];

  // Rounds: each submission opens one.
  const sends = rows.filter((h) => h.action === 'reviewed');
  sends.forEach((h, i) => events.push({ kind: 'round', round: i + 1, at: h.timestamp, by: h.byName || '' }));
  if (!sends.length && reviewState?.submittedAt) {
    events.push({ kind: 'round', round: 1, at: reviewState.submittedAt, by: '' });
  }

  // Returns: one per round that has notes, at the time its notes were written.
  const review = notes.filter((n) => n.noteType === 'review_feedback');
  const rounds = [...new Set(review.map((n) => n.round ?? 0))].filter((r) => r > 0).sort((a, b) => a - b);
  for (const r of rounds) {
    const list = roundNotes(review, r);
    const at = list.reduce((min, n) => (time(n.createdAt) < time(min) ? n.createdAt : min), list[0].createdAt);
    events.push({ kind: 'returned', round: r, at, by: list[0].authorName || '', count: list.length });
    for (const n of list) events.push(noteEvent(n, r));
  }

  // Questions «اسأله عنها» (R5): asked at once, each where it was asked.
  for (const n of notes) {
    if (n.noteType === 'message' && (n.authorRole === 'lead' || n.authorRole === 'admin')) {
      events.push({ ...noteEvent(n, n.round ?? 0), question: true });
    }
  }

  // The author's edits after each return, folded per thing changed.
  const returns = events.filter((e) => e.kind === 'returned').map((e) => ({ round: e.round, at: time(e.at) }));
  const resendAfter = (t) => sends.map((s) => time(s.timestamp)).find((s) => s > t) ?? Infinity;
  const folded = new Map();
  for (const h of rows) {
    if (h.action !== 'edited' && h.action !== 'created' && h.action !== 'deleted') continue;
    if (h.entityType !== 'section' && h.entityType !== 'block') continue;
    const t = time(h.timestamp);
    const ret = [...returns].reverse().find((r) => r.at <= t);
    if (!ret || t > resendAfter(ret.at)) continue;   // only between a return and the next send
    const key = `${ret.round}:${h.entityContentId}`;
    const words = wordsOf(h.diff);
    const prev = folded.get(key);
    if (prev) {
      prev.at = h.timestamp;
      if (h.action === 'deleted') prev.action = 'deleted';
      if (words) prev.words = prev.words ? { ...prev.words, to: words.to } : words;
    } else {
      folded.set(key, {
        kind: 'edit', round: ret.round, at: h.timestamp, by: h.byName || '',
        entity: h.entityType, id: h.entityContentId, label: h.entityLabel || ENTITY[h.entityType],
        action: h.action, words,
      });
    }
  }
  events.push(...folded.values());

  if (status === 'approved' && reviewedAt) {
    const by = [...rows].reverse().find((h) => h.action === 'approved')?.byName || '';
    events.push({ kind: 'approved', at: reviewedAt, by });
  }

  // Oldest first; at the same moment a divider comes before what it opens.
  const order = { round: 0, returned: 1, note: 2, edit: 3, approved: 4 };
  return events.sort((a, b) => time(a.at) - time(b.at) || order[a.kind] - order[b.kind]);
}
