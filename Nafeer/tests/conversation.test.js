import { describe, it, expect } from 'vitest';
import { reviewTally, turnOf, lastEvent, buildThread } from '@/lib/conversation';

// ─── Review as a conversation (docs/review-conversation.md R1) ───────────────

const t = (h) => new Date(Date.UTC(2026, 11, 1, h)).toISOString();
const note = (over = {}) => ({
  _id: over._id || 'n1', noteType: 'review_feedback', round: 1, state: 'open',
  text: 'نحتاج مثالاً من السودان', authorName: 'سارة', createdAt: t(2), replies: [], ...over,
});

describe('reviewTally', () => {
  it('counts a round\'s notes by state, and the ones the author answered', () => {
    const notes = [
      note({ _id: 'a', state: 'fixed' }),
      note({ _id: 'b', state: 'dropped' }),
      note({ _id: 'c', replies: [{ authorRole: 'contributor', text: 'المعلومة صحيحة', at: t(3) }] }),
      note({ _id: 'd', replies: [
        { authorRole: 'contributor', text: 'لماذا؟', at: t(3) },
        { authorRole: 'lead', text: 'لأن…', at: t(4) },
      ] }),
      note({ _id: 'e', round: 2 }),
      { noteType: 'comment', round: 0, state: 'open' },
    ];
    expect(reviewTally(notes, 1)).toEqual({ total: 4, open: 2, fixed: 1, dropped: 1, answered: 1, escalated: 0 });
  });
});

describe('turnOf', () => {
  it('a lesson in review is the reviewer\'s turn, unless it is theirs', () => {
    expect(turnOf({ status: 'review' })).toBe('me');
    expect(turnOf({ status: 'review', mine: true })).toBe('them');
  });

  it('a returned lesson comes back to the reviewer when the author answered', () => {
    expect(turnOf({ status: 'draft', returned: true, tally: { answered: 0 } })).toBe('them');
    expect(turnOf({ status: 'draft', returned: true, tally: { answered: 2 } })).toBe('me');
    expect(turnOf({ status: 'draft', returned: true, mine: true, tally: { answered: 2 } })).toBe('them');
  });

  it('approved is done, and a quiet draft waits on its author', () => {
    expect(turnOf({ status: 'approved' })).toBe('done');
    expect(turnOf({ status: 'draft' })).toBe('them');
  });
});

describe('lastEvent', () => {
  it('is the newest of sends, returns, replies and fixes', () => {
    const e = lastEvent({
      reviewState: { submittedAt: t(1), returnedAt: t(2), returnedByName: 'سارة' },
      notes: [note({ state: 'fixed', stateAt: t(5), stateByName: 'منى',
        replies: [{ authorRole: 'contributor', authorName: 'منى', text: 'تم', at: t(4) }] })],
    });
    expect(e).toMatchObject({ kind: 'fixed', by: 'منى' });
  });
});

describe('buildThread', () => {
  const history = [
    { action: 'reviewed', timestamp: t(1), byName: 'منى' },
    { action: 'edited', entityType: 'block', entityContentId: 'b1', entityLabel: 'TEXT', timestamp: t(3),
      byName: 'منى', diff: { content: { from: 'مثل هضبة الحبشة', to: 'مثل جبل مرة' } } },
    { action: 'edited', entityType: 'block', entityContentId: 'b1', entityLabel: 'TEXT', timestamp: t(4),
      byName: 'منى', diff: { content: { from: 'مثل جبل مرة', to: 'مثل هضبة جبل مرة في دارفور' } } },
    { action: 'edited', entityType: 'block', entityContentId: 'b2', timestamp: t(0), diff: { content: { from: '', to: 'قبل الإرسال' } } },
    { action: 'reviewed', timestamp: t(5), byName: 'منى' },
    { action: 'edited', entityType: 'block', entityContentId: 'b3', timestamp: t(6), diff: { content: { from: 'a', to: 'b' } } },
  ];
  const notes = [note({ createdAt: t(2), state: 'fixed', stateAt: t(4), stateByName: 'منى' })];

  it('lays out rounds, the return, its notes and the author\'s edits in order', () => {
    const thread = buildThread({ notes, reviewState: { round: 1 }, status: 'review', history });
    expect(thread.map((e) => e.kind)).toEqual(['round', 'returned', 'note', 'edit', 'round']);
    expect(thread[0]).toMatchObject({ round: 1 });
    expect(thread[1]).toMatchObject({ round: 1, count: 1, by: 'سارة' });
    expect(thread[2]).toMatchObject({ id: 'n1', state: 'fixed', stateByName: 'منى' });
    expect(thread[4]).toMatchObject({ round: 2 });
  });

  it('folds one block\'s edits into one before/after, and leaves out edits outside a return', () => {
    const edits = buildThread({ notes, reviewState: { round: 1 }, status: 'review', history }).filter((e) => e.kind === 'edit');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ id: 'b1', words: { field: 'content', from: 'مثل هضبة الحبشة', to: 'مثل هضبة جبل مرة في دارفور' } });
  });

  it('ends with the approval', () => {
    const thread = buildThread({ notes, reviewState: { round: 1 }, status: 'approved', reviewedAt: t(7),
      history: [...history, { action: 'approved', timestamp: t(7), byName: 'سارة' }] });
    expect(thread.at(-1)).toMatchObject({ kind: 'approved', by: 'سارة' });
  });

  it('shows the first round when the send has no history row (seeded lessons)', () => {
    const thread = buildThread({ notes: [], reviewState: { submittedAt: t(1) }, status: 'review', history: [] });
    expect(thread).toEqual([{ kind: 'round', round: 1, at: t(1), by: '' }]);
  });
});
