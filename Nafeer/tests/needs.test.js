import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── The board (docs/together.md C3) ──────────────────────────────────────────
// Needs: posted by the subject's members, taken by anyone else, accepted by
// the subject's lead or the lesson's owner, which credits the helper.
// Bridges: between two subjects, accepted by the other subject's lead.

const db = vi.hoisted(() => ({ need: null, lesson: null, concepts: [], bridge: null, exists: false, updates: [], created: [], credits: [], marks: [], audits: [] }));

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/imageRequests', () => ({ openImageRequests: vi.fn(async () => []) }));
vi.mock('@/lib/audit', () => ({ recordAudit: vi.fn(async (a, e) => { db.audits.push([a, e]); }) }));
vi.mock('@/lib/honours', () => ({ awardMark: vi.fn(async (m) => { db.marks.push(m); }) }));
vi.mock('@/lib/credits', async (orig) => ({ ...(await orig()), creditLesson: vi.fn(async (id, c) => { db.credits.push([id, c]); }) }));
const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });
const update = vi.fn(async (f, u) => { db.updates.push([f, u]); return { modifiedCount: 1 }; });
vi.mock('@/lib/models/Need', () => ({
  NEED_KINDS: ['language', 'check', 'example', 'widget', 'other'],
  Need: {
    findById: () => lean(db.need), updateOne: (...a) => update(...a),
    create: vi.fn(async (d) => { db.created.push(d); return { _id: 'n1', ...d }; }),
  },
}));
vi.mock('@/lib/models/Bridge', () => ({
  Bridge: {
    findById: () => lean(db.bridge), exists: vi.fn(async () => db.exists), updateOne: (...a) => update(...a),
    create: vi.fn(async (d) => { db.created.push(d); return { _id: 'b1', ...d }; }),
  },
}));
vi.mock('@/lib/models/Lesson', () => ({ Lesson: { findOne: () => lean(db.lesson) } }));
vi.mock('@/lib/models/Concept', () => ({ Concept: { find: () => lean(db.concepts) } }));
vi.mock('@/lib/models/Contributor', () => ({ Contributor: {} }));

const {
  postNeed, takeNeed, decideNeed, closeNeed, proposeBridge, decideBridge,
  canPost, canDecide, creditKindOf, cleanLink, shapeNeed,
} = await import('@/lib/needs');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const mona = { id: A, name: 'منى', subject: 'GEOGRAPHY', lead: null };
const omar = { id: B, name: 'عمر', subject: 'PHYSICS', lead: null };
const sara = { id: C, name: 'سارة', subject: 'GEOGRAPHY', lead: { active: true, subject: 'GEOGRAPHY', canReview: true } };
const lesson = { contentId: 'G1', title: 'خطوط الطول', subjectId: 'GEOGRAPHY', createdBy: A, ownerId: null };

beforeEach(() => Object.assign(db, {
  need: null, lesson, concepts: [], bridge: null, exists: false, updates: [], created: [], credits: [], marks: [], audits: [],
}));

describe('who may do what', () => {
  it('members of the subject post; the lead or the lesson owner decides', () => {
    expect(canPost(mona, 'GEOGRAPHY')).toBe(true);
    expect(canPost(omar, 'GEOGRAPHY')).toBe(false);
    expect(canPost({ role: 'admin' }, 'GEOGRAPHY')).toBe(false);
    const need = { subjectId: 'GEOGRAPHY' };
    expect(canDecide(sara, need, lesson)).toBe(true);
    expect(canDecide(mona, need, lesson)).toBe(true);
    expect(canDecide(omar, need, lesson)).toBe(false);
    expect(canDecide({ ...omar, id: 'x' }, need, { ...lesson, ownerId: 'x' })).toBe(true);
  });

  it('a widget earns a developer credit, anything else a helper credit', () => {
    expect(creditKindOf({ kind: 'widget' })).toBe('developer');
    expect(creditKindOf({ kind: 'language' })).toBe('helper');
  });

  it('links are http(s) or nothing', () => {
    expect(cleanLink('')).toBe('');
    expect(cleanLink(' https://example.com/a ')).toBe('https://example.com/a');
    expect(cleanLink('javascript:alert(1)')).toBeNull();
    expect(cleanLink('not a link')).toBeNull();
  });

  it('the board tells each viewer what they can do', () => {
    const open = { _id: 'n', kind: 'language', subjectId: 'GEOGRAPHY', status: 'open', postedBy: A, lessonId: 'G1', text: 'x' };
    expect(shapeNeed(open, omar).can).toEqual({ take: true, decide: false, close: false });
    expect(shapeNeed(open, mona).can).toEqual({ take: false, decide: false, close: true });
    const delivered = { ...open, status: 'delivered', takenBy: B };
    expect(shapeNeed(delivered, sara).can.decide).toBe(true);
    expect(shapeNeed(delivered, omar)).toMatchObject({ taker: true, can: { decide: false } });
  });
});

describe('needs', () => {
  it('posts on a lesson of your subject, with enough words', async () => {
    expect(await postNeed(mona, { lessonId: 'G1', kind: 'language', text: 'راجع لغة القسم الثاني من فضلك' })).toMatchObject({ ok: true });
    expect(db.created[0]).toMatchObject({ subjectId: 'GEOGRAPHY', lessonTitle: 'خطوط الطول', skill: 'language', postedBy: A });
    expect(await postNeed(omar, { lessonId: 'G1', kind: 'language', text: 'راجع لغة القسم الثاني من فضلك' })).toMatchObject({ status: 403 });
    expect(await postNeed(mona, { lessonId: 'G1', kind: 'language', text: 'قصير' })).toMatchObject({ ok: false });
    expect(await postNeed(mona, { lessonId: 'G1', kind: 'gold', text: 'راجع لغة القسم الثاني من فضلك' })).toMatchObject({ ok: false });
  });

  it('you cannot take your own need; someone else can, once', async () => {
    db.need = { _id: A, status: 'open', postedBy: A };
    expect(await takeNeed(mona, A)).toMatchObject({ code: 'own' });
    expect(await takeNeed(omar, A)).toMatchObject({ ok: true });
    expect(db.updates[0][0]).toMatchObject({ status: 'open' });
    update.mockResolvedValueOnce({ modifiedCount: 0 });
    expect(await takeNeed(omar, A)).toMatchObject({ code: 'taken', status: 409 });
  });

  it('accepting credits the helper on the lesson and is audited', async () => {
    db.need = { _id: A, kind: 'example', status: 'delivered', subjectId: 'GEOGRAPHY', lessonId: 'G1', lessonTitle: 'خطوط الطول', takenBy: B, takenName: 'عمر' };
    expect(await decideNeed(omar, A, { decision: 'accept' })).toMatchObject({ status: 403 });
    expect(await decideNeed(sara, A, { decision: 'accept' })).toMatchObject({ ok: true });
    expect(db.credits).toEqual([['G1', { contributorId: B, name: 'عمر', kind: 'helper' }]]);
    expect(db.audits[0]).toMatchObject([{ kind: 'lead' }, { action: 'need.accept' }]);
  });

  it('sending back needs a line, and credits nobody', async () => {
    db.need = { _id: A, kind: 'language', status: 'delivered', subjectId: 'GEOGRAPHY', lessonId: 'G1', takenBy: B };
    expect(await decideNeed(mona, A, { decision: 'return', note: '' })).toMatchObject({ ok: false });
    expect(await decideNeed(mona, A, { decision: 'return', note: 'القسم الثالث لم يُراجع' })).toMatchObject({ ok: true });
    expect(db.updates[0][1].$set).toMatchObject({ status: 'taken', returnNote: 'القسم الثالث لم يُراجع' });
    expect(db.credits).toHaveLength(0);
  });

  it('only the poster or a decider closes', async () => {
    db.need = { _id: A, status: 'taken', subjectId: 'GEOGRAPHY', lessonId: 'G1', postedBy: C };
    expect(await closeNeed(omar, A)).toMatchObject({ status: 403 });
    expect(await closeNeed(mona, A)).toMatchObject({ ok: true });
  });
});

describe('bridges', () => {
  const concepts = [
    { contentId: 'GC1', subjectId: 'GEOGRAPHY', titleAr: 'خطوط الطول' },
    { contentId: 'MC1', subjectId: 'MATH', titleAr: 'الزوايا' },
    { contentId: 'GC2', subjectId: 'GEOGRAPHY', titleAr: 'المناخ' },
  ];

  it('joins two subjects, once, with a line on how', async () => {
    db.concepts = concepts;
    const note = 'خطوط الطول زوايا تقاس من غرينتش';
    expect(await proposeBridge(omar, { from: 'GC1', to: 'MC1', note })).toMatchObject({ ok: true });
    expect(db.created[0]).toMatchObject({ fromSubject: 'GEOGRAPHY', toSubject: 'MATH', proposedBy: B });
    expect(await proposeBridge(omar, { from: 'GC1', to: 'GC2', note })).toMatchObject({ ok: false });
    expect(await proposeBridge(omar, { from: 'GC1', to: 'MC1', note: 'قصير' })).toMatchObject({ ok: false });
    db.exists = true;
    expect(await proposeBridge(omar, { from: 'MC1', to: 'GC1', note })).toMatchObject({ code: 'already' });
  });

  it('the other subject\'s lead accepts, and the proposer gets the «جسر» mark', async () => {
    db.bridge = { _id: A, status: 'pending', fromSubject: 'MATH', fromConcept: 'MC1', fromTitle: 'الزوايا', toSubject: 'GEOGRAPHY', toConcept: 'GC1', toTitle: 'خطوط الطول', proposedBy: B, proposedName: 'عمر' };
    expect(await decideBridge(mona, A, 'accepted')).toMatchObject({ status: 403 });
    expect(await decideBridge(sara, A, 'accepted')).toMatchObject({ ok: true });
    expect(db.marks[0]).toMatchObject({ kind: 'bridge', toId: B, ref: A });
    expect(db.audits[0][1].action).toBe('bridge.accept');
  });
});
