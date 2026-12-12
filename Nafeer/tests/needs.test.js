import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── The board (docs/together.md C3) ──────────────────────────────────────────
// Needs: posted by the subject's members, taken by anyone else, accepted by
// the subject's lead or the lesson's owner, which credits the helper.
// Bridges: between two subjects, accepted by the other subject's lead.

const db = vi.hoisted(() => ({ codeOk: false, decided: [], images: [], work: null, pendingWork: 0, need: null, lesson: null, concepts: [], bridge: null, exists: false, updates: [], created: [], credits: [], marks: [], audits: [] }));

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/imageRequests', () => ({ openImageRequests: vi.fn(async () => db.images) }));
vi.mock('@/lib/widgets', () => ({
  submitCode: vi.fn(async () => (db.codeOk ? { ok: true, name: 'scale-map' } : { ok: false, status: 400, error: 'احفظ ملفات التجربة أولاً' })),
  codeDecided: vi.fn(async (id, d) => { db.decided.push(d); }),
}));
vi.mock('@/lib/audit', () => ({ recordAudit: vi.fn(async (a, e) => { db.audits.push([a, e]); }) }));
vi.mock('@/lib/honours', () => ({ awardMark: vi.fn(async (m) => { db.marks.push(m); }) }));
vi.mock('@/lib/credits', async (orig) => ({ ...(await orig()), creditLesson: vi.fn(async (id, c) => { db.credits.push([id, c]); }) }));
const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });
const update = vi.fn(async (f, u) => { db.updates.push([f, u]); return { modifiedCount: 1 }; });
vi.mock('@/lib/models/Need', () => ({
  NEED_KINDS: ['language', 'check', 'example', 'widget', 'other', 'image'],
  Need: {
    exists: vi.fn(async () => db.exists),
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
vi.mock('@/lib/models/Lesson', () => ({ Lesson: { findOne: () => lean(db.lesson), find: () => lean(db.lessons || []) } }));
vi.mock('@/lib/models/Concept', () => ({ Concept: { find: () => lean(db.concepts) } }));
vi.mock('@/lib/models/Contributor', () => ({ Contributor: {} }));
vi.mock('@/lib/models/Media', () => ({ Media: { findOne: () => lean(null), updateOne: vi.fn() } }));
vi.mock('@/lib/models/Contribution', () => ({
  WORK_KINDS: ['outreach', 'testing', 'other'],
  Contribution: {
    countDocuments: vi.fn(async () => db.pendingWork), findById: () => lean(db.work), updateOne: (...a) => update(...a),
    create: vi.fn(async (d) => { db.created.push(d); return { _id: 'w1', ...d }; }),
  },
}));

const {
  postNeed, takeNeed, decideNeed, deliverNeed, closeNeed, proposeBridge, decideBridge,
  canPost, canDecide, creditKindOf, cleanLink, shapeNeed, takeImage, logWork, decideWork,
  isSpecialist, canReadLesson, lessonsToRead,
} = await import('@/lib/needs');
const { cleanInvite } = await import('@/lib/invite');
const { ROLE_CATEGORY_SKILL, cleanSkills } = await import('@/shared/skills');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const mona = { id: A, name: 'منى', subject: 'GEOGRAPHY', lead: null };
const omar = { id: B, name: 'عمر', subject: 'PHYSICS', lead: null };
const sara = { id: C, name: 'سارة', subject: 'GEOGRAPHY', lead: { active: true, subject: 'GEOGRAPHY', canReview: true } };
const lesson = { contentId: 'G1', title: 'خطوط الطول', subjectId: 'GEOGRAPHY', createdBy: A, ownerId: null };

beforeEach(() => Object.assign(db, {
  codeOk: false, decided: [], images: [], work: null, pendingWork: 0, need: null, lesson, concepts: [], bridge: null, exists: false, updates: [], created: [], credits: [], marks: [], audits: [],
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

  it('a widget request carries a sketch link, one open request per block (C5)', async () => {
    const ask = { lessonId: 'G1', blockId: 'blk', kind: 'widget', text: 'يفعل الطالب: يحرّك المقياس\nيتعلم: النسبة' };
    expect(await postNeed(mona, { ...ask, sketch: 'javascript:x' })).toMatchObject({ ok: false });
    expect(await postNeed(mona, { ...ask, sketch: 'https://example.com/s.png' })).toMatchObject({ ok: true });
    expect(db.created[0]).toMatchObject({ kind: 'widget', skill: 'development', sketch: 'https://example.com/s.png', blockId: 'blk' });
    db.exists = true;
    expect(await postNeed(mona, ask)).toMatchObject({ code: 'already', status: 409 });
  });

  it('a widget is delivered as its code, and the review moves the code (C5)', async () => {
    db.need = { _id: A, kind: 'widget', status: 'taken', subjectId: 'GEOGRAPHY', lessonId: 'G1', lessonTitle: 'خطوط الطول', takenBy: B, takenName: 'عمر' };
    const send = () => deliverNeed(omar, A, { delivery: 'تجربة مقياس الرسم جاهزة للمراجعة' });
    expect(await send()).toMatchObject({ ok: false });
    expect(db.updates).toHaveLength(0);
    db.codeOk = true;
    expect(await send()).toMatchObject({ ok: true });
    db.need = { ...db.need, status: 'delivered' };
    expect(await decideNeed(sara, A, { decision: 'accept' })).toMatchObject({ ok: true });
    expect(db.credits).toEqual([['G1', { contributorId: B, name: 'عمر', kind: 'developer' }]]);
    expect(await decideNeed(sara, A, { decision: 'return', note: 'لا تعمل في الوضع الداكن' })).toMatchObject({ ok: true });
    expect(db.decided).toEqual(['accept', 'return']);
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

describe('specialists (C4)', () => {
  const lina = { id: 'd'.repeat(24), name: 'لينا', subject: null, skills: ['illustration'], lead: null };
  const image = { blockId: 'B1', lessonId: 'G1', subjectId: 'GEOGRAPHY', title: 'خطوط الطول', note: 'خريطة السودان مع خطوط الطول' };

  it('skills are known ids; a role on /join stands for one', () => {
    expect(cleanSkills(['illustration', 'gold', 'illustration'])).toEqual(['illustration']);
    expect(ROLE_CATEGORY_SKILL.design).toBe('illustration');
    expect(ROLE_CATEGORY_SKILL.learning).toBeUndefined();
  });

  it('a lead invites a specialist: skills required, no subject', () => {
    expect(() => cleanInvite({ name: 'لينا', email: 'l@example.com', skills: [] }, { allowSubject: false })).toThrow();
    expect(cleanInvite({ name: 'لينا', email: 'L@Example.com', subject: 'PHYSICS', skills: ['language'] }, { allowSubject: false }))
      .toMatchObject({ email: 'l@example.com', subject: '', skills: ['language'] });
  });

  it('needs that match a skill say so; an image is taken only by an illustrator', () => {
    const open = { _id: 'n', kind: 'language', skill: 'language', subjectId: 'GEOGRAPHY', status: 'open', postedBy: A, lessonId: 'G1', text: 'x' };
    expect(shapeNeed(open, { ...lina, skills: ['language'] }).forMe).toBe(true);
    expect(shapeNeed(open, lina).forMe).toBe(false);
    const img = { ...open, kind: 'image', skill: 'illustration' };
    expect(shapeNeed(img, lina).can.take).toBe(true);
    expect(shapeNeed(img, omar).can.take).toBe(false);
  });

  it('an illustrator takes an image request; nobody else can, and only once', async () => {
    db.images = [image];
    expect(await takeImage(omar, 'B1')).toMatchObject({ status: 403 });
    expect(await takeImage(lina, 'B1')).toMatchObject({ ok: true });
    expect(db.created[0]).toMatchObject({ kind: 'image', blockId: 'B1', subjectId: 'GEOGRAPHY', status: 'taken', takenBy: lina.id });
    db.exists = true;
    expect(await takeImage(lina, 'B1')).toMatchObject({ code: 'taken' });
    expect(await takeImage(lina, 'B9')).toMatchObject({ status: 404 });
  });

  it('a specialist reads any lesson; a member only while a need is live', async () => {
    expect(isSpecialist(lina)).toBe(true);
    expect(isSpecialist(mona)).toBe(false);
    expect(isSpecialist({ ...lina, lead: { active: true } })).toBe(false);
    db.exists = false;
    expect(await canReadLesson(lina, 'P1')).toBe(true);
    expect(await canReadLesson(omar, 'G1')).toBe(false);
    db.exists = true;
    expect(await canReadLesson(omar, 'G1')).toBe(true);
    db.lessons = [
      { contentId: 'G_U2_L1', title: 'ج', unitContentId: 'G_U2', order: 1 },
      { contentId: 'G_U1_L2', title: 'ب', unitContentId: 'G_U1', order: 2 },
      { contentId: 'G_U1_L1', title: 'أ', unitContentId: 'G_U1', order: 1 },
    ];
    expect((await lessonsToRead('GEOGRAPHY')).map((l) => l.title)).toEqual(['أ', 'ب', 'ج']);
  });

  it('work outside the lessons: logged by anyone, confirmed by a lead, never your own', async () => {
    expect(await logWork(lina, { kind: 'outreach', text: 'عرّفت طلاب مدرستين ببشير' })).toMatchObject({ ok: true });
    expect(await logWork(lina, { kind: 'outreach', text: 'قصير' })).toMatchObject({ ok: false });
    db.pendingWork = 5;
    expect(await logWork(lina, { kind: 'testing', text: 'جرّبت الإصدار على ثلاثة هواتف' })).toMatchObject({ status: 429 });

    db.work = { _id: A, who: lina.id, whoName: 'لينا', kind: 'outreach', text: 'x' };
    expect(await decideWork(mona, A, 'confirmed')).toMatchObject({ status: 403 });
    expect(await decideWork(sara, A, 'confirmed')).toMatchObject({ ok: true });
    expect(db.audits.at(-1)[1].action).toBe('work.confirm');
    db.work = { ...db.work, who: C };
    expect(await decideWork(sara, A, 'confirmed')).toMatchObject({ status: 403 });
  });
});
