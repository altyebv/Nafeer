import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/trackStat', () => ({ trackStat: vi.fn() }));
for (const [path, name] of [
  ['@/lib/models/Lesson', 'Lesson'], ['@/lib/models/Section', 'Section'], ['@/lib/models/Block', 'Block'],
  ['@/lib/models/Question', 'Question'], ['@/lib/models/FeedItem', 'FeedItem'], ['@/lib/models/Concept', 'Concept'],
]) {
  vi.doMock(path, async () => ({ [name]: (await import('./helpers/fakeModel.js')).fakeModel() }));
}

const {
  validateReturnComments, openReviewComments, assertCanSubmit, ReviewError, notInReviewMessage,
  noteState, validateReply, noteActionError, noteActionChanges, MAX_REPLIES,
} = await import('@/lib/review');
const { returnLesson } = await import('@/lib/api/reviewQueue');
const { Lesson }   = await import('@/lib/models/Lesson');
const { Section }  = await import('@/lib/models/Section');
const { Block }    = await import('@/lib/models/Block');
const { Question } = await import('@/lib/models/Question');

const query = (result) => {
  const q = { select: () => q, lean: () => q, then: (res, rej) => Promise.resolve(result).then(res, rej) };
  return q;
};

const owned = {
  section: new Set(['sec_1']), block: new Set(['blk_1']),
  question: new Set(['q_1']), feed: new Set(['f_1']),
};

describe('validateReturnComments', () => {
  it('normalises text and anchors, defaulting to the whole lesson', () => {
    expect(validateReturnComments([
      { text: '  أضف مصدر الخريطة  ', anchor: { kind: 'section', id: 'sec_1', label: 'القسم 2' } },
      { text: 'الملخص قصير جداً' },
    ], owned)).toEqual([
      { text: 'أضف مصدر الخريطة', anchor: { kind: 'section', id: 'sec_1', label: 'القسم 2' } },
      { text: 'الملخص قصير جداً', anchor: { kind: 'lesson', id: null, label: '' } },
    ]);
  });

  it('refuses an anchor pointing at content from another lesson', () => {
    expect(() => validateReturnComments([{ text: 'x', anchor: { kind: 'question', id: 'q_other' } }], owned))
      .toThrow(/ليس في هذا الدرس/);
  });

  it('refuses empty text, unknown kinds and oversized batches', () => {
    expect(() => validateReturnComments([{ text: '   ' }], owned)).toThrow(ReviewError);
    expect(() => validateReturnComments([{ text: 'x', anchor: { kind: 'unit' } }], owned)).toThrow(/غير صالح/);
    expect(() => validateReturnComments(Array.from({ length: 21 }, () => ({ text: 'x' })), owned)).toThrow(/الحد الأقصى/);
  });
});

describe('resubmitting', () => {
  const lesson = (notes, round = 1) => ({ reviewState: { round, returned: true }, notes });

  it('blocks while a comment of the current round is open', () => {
    const l = lesson([{ noteType: 'review_feedback', state: 'open', round: 1 }]);
    expect(openReviewComments(l)).toHaveLength(1);
    try { assertCanSubmit(l); throw new Error('should have thrown'); }
    catch (e) { expect(e.code).toBe('OPEN_COMMENTS'); expect(e.open).toBe(1); }
  });

  it('ignores fixed and dropped comments, older rounds and ordinary notes', () => {
    const l = lesson([
      { noteType: 'review_feedback', state: 'fixed', round: 2 },
      { noteType: 'review_feedback', state: 'dropped', round: 2 },
      { noteType: 'review_feedback', state: 'open', round: 1 },
      { noteType: 'comment', state: 'open', round: 0 },
    ], 2);
    expect(() => assertCanSubmit(l)).not.toThrow();
  });

  it('a comment raised to the founder holds nothing up until the founder answers it', () => {
    const raised = { noteType: 'review_feedback', state: 'open', round: 1, escalated: { at: new Date(), byName: 'سارة' } };
    expect(() => assertCanSubmit(lesson([raised]))).not.toThrow();
    const settled = { ...raised, escalated: { ...raised.escalated, settledAt: new Date() } };
    expect(openReviewComments(lesson([settled]))).toHaveLength(1);
  });

  it('says why a lesson is no longer reviewable', () => {
    expect(notInReviewMessage({ status: 'approved' })).toMatch('اعتُمد هذا للتو');
    expect(notInReviewMessage({ status: 'draft', reviewState: { returned: true } })).toMatch('أُعيد هذا إلى كاتبه');
    expect(notInReviewMessage({ status: 'draft' })).toMatch('لم يعد هذا بانتظار');
  });

  it('never blocks a lesson that was never returned', () => {
    expect(() => assertCanSubmit({ notes: [], reviewState: undefined })).not.toThrow();
  });
});

describe('returnLesson', () => {
  beforeEach(() => {
    Lesson.findOneAndUpdate.mockReset();
    Section.find.mockReturnValue(query([{ contentId: 'sec_1' }]));
    Block.find.mockReturnValue(query([{ contentId: 'blk_1' }]));
    Question.find.mockReturnValue(query([{ contentId: 'q_1' }]));
  });

  it('returns a lesson in review for a new round, with anchored comments', async () => {
    Lesson.seed([{ contentId: 'GEO_L1', status: 'review', version: 4, reviewState: { round: 1 }, changelog: [] }]);
    Lesson.findOneAndUpdate.mockReturnValue(query({ contentId: 'GEO_L1' }));

    const res = await returnLesson('GEO_L1', {
      summary: 'عمل جيد، بقيت نقطتان',
      comments: [{ text: 'خياران صحيحان', anchor: { kind: 'question', id: 'q_1', label: 'س 3' } }],
    }, { id: 'admin_1', name: 'أحمد' });

    expect(res).toEqual({ contentId: 'GEO_L1', status: 'draft', round: 2, comments: 2 });
    const [filter, update] = Lesson.findOneAndUpdate.mock.calls[0];
    // Only if nobody changed it since it was read.
    expect(filter).toEqual({ contentId: 'GEO_L1', status: 'review', version: 4 });
    expect(update.$set).toMatchObject({ status: 'draft', version: 5, reviewState: { returned: true, round: 2, returnedByName: 'أحمد' } });
    expect(update.$push.notes.$each).toHaveLength(2);
    expect(update.$push.notes.$each[1]).toMatchObject({
      noteType: 'review_feedback', round: 2, state: 'open', authorRole: 'admin',
      anchor: { kind: 'question', id: 'q_1', label: 'س 3' },
    });
    expect(update.$inc).toEqual({ notesCount: 2 });
  });

  it('refuses a lesson that is not in review', async () => {
    Lesson.seed([{ contentId: 'GEO_L2', status: 'draft', version: 1 }]);
    await expect(returnLesson('GEO_L2', {}, { id: 'a' })).rejects.toMatchObject({ code: 'NOT_IN_REVIEW' });
  });

  it('reports a conflict when the lesson changed between read and write', async () => {
    Lesson.seed([{ contentId: 'GEO_L3', status: 'review', version: 2 }]);
    Lesson.findOneAndUpdate.mockReturnValue(query(null));
    await expect(returnLesson('GEO_L3', { comments: [{ text: 'x' }] }, { id: 'a' }))
      .rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('note states (docs/review-conversation.md R0)', () => {
  const lesson = { reviewState: { round: 2 } };
  const note = (over = {}) => ({ noteType: 'review_feedback', round: 2, state: 'open', ...over });

  it('reads a note saved without a state as open', () => {
    expect(noteState({})).toBe('open');
    expect(noteState({ state: 'nonsense' })).toBe('open');
    expect(noteState({ state: 'dropped' })).toBe('dropped');
  });

  it('a comment the author replied to stays open and still blocks resending', () => {
    const l = { reviewState: { round: 2, returned: true }, notes: [note({ replies: [{ text: 'المعلومة صحيحة' }] })] };
    expect(() => assertCanSubmit(l)).toThrow(ReviewError);
  });

  it('lets the author fix, unfix and reply, and nothing else', () => {
    expect(noteActionError('fix', note(), 'author', lesson)).toBeNull();
    expect(noteActionError('unfix', note({ state: 'fixed' }), 'author', lesson)).toBeNull();
    expect(noteActionError('reply', note(), 'author', lesson)).toBeNull();
    for (const a of ['drop', 'reopen', 'escalate']) expect(noteActionError(a, note(), 'author', lesson)).toBeTruthy();
  });

  it('lets the reviewer reply, drop, reopen and escalate', () => {
    expect(noteActionError('reply', note(), 'reviewer', lesson)).toBeNull();
    expect(noteActionError('drop', note(), 'reviewer', lesson)).toBeNull();
    expect(noteActionError('reopen', note({ state: 'fixed' }), 'reviewer', lesson)).toBeNull();
    expect(noteActionError('reopen', note({ state: 'dropped' }), 'reviewer', lesson)).toBeNull();
    expect(noteActionError('escalate', note(), 'reviewer', lesson)).toBeNull();
    expect(noteActionError('fix', note(), 'reviewer', lesson)).toBeTruthy();
  });

  it('keeps escalating to the lead: the owner settles, never escalates', () => {
    expect(noteActionError('escalate', note(), 'owner', lesson)).toBeTruthy();
    expect(noteActionError('drop', note(), 'owner', lesson)).toBeNull();
  });

  it('refuses actions that make no sense for the note', () => {
    expect(noteActionError('fix', note({ state: 'fixed' }), 'author', lesson)).toBeTruthy();
    expect(noteActionError('unfix', note(), 'author', lesson)).toBeTruthy();
    expect(noteActionError('drop', note({ state: 'fixed' }), 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('reopen', note(), 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('reply', note({ state: 'dropped' }), 'author', lesson)).toBeTruthy();
    expect(noteActionError('escalate', note({ escalated: { at: new Date() } }), 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('fix', { noteType: 'message' }, 'author', lesson)).toBeTruthy();
    expect(noteActionError('reply', { noteType: 'comment' }, 'author', lesson)).toBeTruthy();
    expect(noteActionError('vanish', note(), 'reviewer', lesson)).toBeTruthy();
  });

  it('drops, reopens and escalates only comments of the current round', () => {
    const old = note({ round: 1 });
    expect(noteActionError('drop', old, 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('escalate', old, 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('reopen', { ...old, state: 'fixed' }, 'reviewer', lesson)).toBeTruthy();
    expect(noteActionError('reply', old, 'reviewer', lesson)).toBeNull();
  });

  it('lets ordinary notes be fixed and unfixed by the author', () => {
    expect(noteActionError('fix', { noteType: 'comment', state: 'open' }, 'author', lesson)).toBeNull();
    expect(noteActionError('unfix', { noteType: 'flag', state: 'fixed' }, 'author', lesson)).toBeNull();
  });

  it('records who moved the note and when', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(noteActionChanges('fix', { name: 'منى' }, now)).toEqual({ state: 'fixed', stateAt: now, stateByName: 'منى' });
    expect(noteActionChanges('drop', { name: 'سارة' }, now)).toEqual({ state: 'dropped', stateAt: now, stateByName: 'سارة' });
    expect(noteActionChanges('reopen', { name: 'سارة' }, now).state).toBe('open');
    expect(noteActionChanges('escalate', { id: 'l1', name: 'سارة' }, now)).toEqual({ escalated: { at: now, byName: 'سارة', byId: 'l1', settledAt: null } });
  });

  it('checks a reply', () => {
    expect(validateReply('  الرقم من الكتاب  ')).toBe('الرقم من الكتاب');
    expect(() => validateReply('   ')).toThrow(ReviewError);
    expect(() => validateReply('ب'.repeat(1001))).toThrow(ReviewError);
    expect(() => validateReply('رد', Array(MAX_REPLIES).fill({}))).toThrow(ReviewError);
  });
});
