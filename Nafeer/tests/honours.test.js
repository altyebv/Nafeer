import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Honours (docs/together.md C2) ────────────────────────────────────────────
// Marks of the work come from facts and only for real people; seals from
// people carry a reason, never go to yourself and stop at 3 a month; an
// ijazah is a lead's, for their own subject, once.

const db = vi.hoisted(() => ({ person: null, given: 0, created: [], exists: false, audits: [] }));

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/SeedActor', () => ({ REAL_PEOPLE: {} }));
vi.mock('@/lib/audit', () => ({ recordAudit: vi.fn(async (actor, e) => { db.audits.push([actor, e]); }) }));
const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });
vi.mock('@/lib/models/Contributor', () => ({ Contributor: { findOne: () => lean(db.person) } }));
vi.mock('@/lib/models/Seal', () => ({
  Seal: {
    countDocuments: vi.fn(async () => db.given),
    exists: vi.fn(async () => db.exists),
    create: vi.fn(async (d) => { db.created.push(d); return { _id: 'x', ...d }; }),
  },
}));
vi.mock('@/lib/models/Testimonial', () => ({ Testimonial: {} }));
vi.mock('@/lib/models/Lesson', () => ({ Lesson: {} }));
vi.mock('@/lib/models/Unit', () => ({ Unit: {} }));
vi.mock('@/lib/models/Subject', () => ({ Subject: {} }));

const { workMarks, groupHonours, giveSeal, grantIjazah, SEALS_PER_MONTH } = await import('@/lib/honours');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const d = (s) => new Date(`2026-${s}T10:00:00Z`);

describe('marks of the work', () => {
  const people = new Map([[A, { createdAt: d('01-05'), subject: 'PHYSICS' }], [B, { createdAt: d('03-01'), subject: 'PHYSICS' }]]);
  const lessons = [
    { contentId: 'P1', title: 'الحركة', subjectId: 'PHYSICS', unitContentId: 'U1', status: 'approved', reviewedAt: d('02-10'), createdBy: A },
    { contentId: 'P2', title: 'السرعة', subjectId: 'PHYSICS', unitContentId: 'U1', status: 'draft', revising: true, reviewedAt: d('02-20'), createdBy: B },
    { contentId: 'P3', title: 'القوة', subjectId: 'PHYSICS', unitContentId: 'U2', status: 'review', reviewedAt: null, createdBy: A },
    { contentId: 'S1', title: 'بذرة', subjectId: 'PHYSICS', unitContentId: 'U3', status: 'approved', reviewedAt: d('01-01'), createdBy: 'seed' },
  ];

  it('first lesson, finished unit and founders, for real people only', () => {
    const marks = workMarks({ lessons, people, units: new Map([['U1', 'الحركة والسرعة']]) });
    const of = (who) => marks.filter((m) => m.toId === who).map((m) => `${m.kind}:${m.ref}`).sort();
    expect(of(A)).toEqual(['first-lesson:P1', 'founder:founder', 'unit:U1']);
    expect(of(B)).toEqual(['first-lesson:P2', 'founder:founder', 'unit:U1']);
    expect(of('seed')).toEqual([]);
    expect(marks.find((m) => m.kind === 'unit' && m.toId === A).reason).toBe('الحركة والسرعة');
  });

  it('reached: a lesson approved before its subject was published', () => {
    const before = workMarks({ lessons, people, published: new Map([['PHYSICS', d('02-15')]]) });
    expect(before.filter((m) => m.kind === 'reached').map((m) => [m.toId, m.reason])).toEqual([[A, 'الحركة']]);
  });

  it('founders stop at launch; those already given stay (upsert only adds)', () => {
    const marks = workMarks({ lessons, people, foundingUntil: d('02-01') });
    expect(marks.filter((m) => m.kind === 'founder').map((m) => m.toId)).toEqual([A]);
  });
});

describe('the shelf', () => {
  it('one medallion per kind of work, one per seal from a person, ijazahs apart', () => {
    const { shelf, ijazahs } = groupHonours([
      { _id: 1, kind: 'unit', reason: 'أ', at: d('03-01') },
      { _id: 2, kind: 'unit', reason: 'ب', at: d('02-01') },
      { _id: 3, kind: 'help', fromName: 'سارة علي', reason: 'رسمت لنا', at: d('02-02') },
      { _id: 4, kind: 'founder', at: d('01-01') },
      { _id: 5, kind: 'ijazah', fromName: 'خالد', subjectId: 'PHYSICS', reason: 'عمل متقن', at: d('04-01') },
    ]);
    expect(shelf.map((h) => h.kind)).toEqual(['founder', 'unit', 'help']);
    expect(shelf[1].stories.map((s) => s.reason)).toEqual(['ب', 'أ']);
    expect(shelf[2]).toMatchObject({ from: 'سارة', frame: 'people', art: 'from-people' });
    expect(ijazahs).toHaveLength(1);
  });
});

describe('seals from people', () => {
  const me = { id: A, name: 'منى' };
  beforeEach(() => Object.assign(db, { person: { _id: B, name: 'عمر', username: 'omar', subject: 'PHYSICS' }, given: 0, created: [], exists: false, audits: [] }));

  it('gives one with its reason, and audits it', async () => {
    const r = await giveSeal(me, { to: 'omar', kind: 'help', reason: '  رسم لنا خريطة السودان  ' });
    expect(r).toMatchObject({ ok: true, username: 'omar' });
    expect(db.created[0]).toMatchObject({ kind: 'help', toId: B, fromId: A, reason: 'رسم لنا خريطة السودان', auto: false });
    expect(db.audits[0][1].action).toBe('seal.give');
  });

  it('refuses no reason, an unknown seal, yourself and a fourth this month', async () => {
    expect(await giveSeal(me, { to: 'omar', kind: 'help', reason: 'شكراً' })).toMatchObject({ ok: false });
    expect(await giveSeal(me, { to: 'omar', kind: 'gold', reason: 'سبب طويل بما يكفي' })).toMatchObject({ ok: false });
    db.person = { _id: A, name: 'منى' };
    expect(await giveSeal(me, { to: 'me', kind: 'help', reason: 'سبب طويل بما يكفي' })).toMatchObject({ code: 'own' });
    db.person = { _id: B, name: 'عمر' }; db.given = SEALS_PER_MONTH;
    expect(await giveSeal(me, { to: 'omar', kind: 'help', reason: 'سبب طويل بما يكفي' })).toMatchObject({ code: 'limit', status: 429 });
    expect(db.created).toHaveLength(0);
  });
});

describe('the ijazah', () => {
  const lead = { id: A, name: 'خالد', subject: 'PHYSICS', lead: { active: true, subject: 'PHYSICS', canReview: true } };
  const words = 'أشهد أن عمله في الفيزياء متقن ودقيق';
  beforeEach(() => Object.assign(db, { person: { _id: B, name: 'عمر', username: 'omar', subject: 'PHYSICS' }, created: [], exists: false, audits: [] }));

  it('a lead of their subject grants it once, in their words', async () => {
    expect(await grantIjazah(lead, { to: 'omar', words })).toMatchObject({ ok: true });
    expect(db.created[0]).toMatchObject({ kind: 'ijazah', subjectId: 'PHYSICS', ref: `PHYSICS:${A}`, reason: words });
    expect(db.audits[0]).toMatchObject([{ kind: 'lead' }, { action: 'ijazah.grant' }]);
    db.exists = true;
    expect(await grantIjazah(lead, { to: 'omar', words })).toMatchObject({ code: 'already' });
  });

  it('not a member, not another subject, not without words', async () => {
    expect(await grantIjazah({ ...lead, lead: null }, { to: 'omar', words })).toMatchObject({ status: 403 });
    db.person.subject = 'CHEMISTRY';
    expect(await grantIjazah(lead, { to: 'omar', words })).toMatchObject({ status: 403 });
    expect(await grantIjazah(lead, { to: 'omar', words: 'جيد' })).toMatchObject({ ok: false, status: 400 });
  });
});
