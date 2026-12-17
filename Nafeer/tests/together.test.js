import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Together C0 (thanks) and C1 (the shared picture) ─────────────────────────
// docs/together.md. The rules: thanks reach the maker and never yourself, one
// per piece; the snapshot keeps book order, moments are only the last 30 days
// and name real people only.

const db = vi.hoisted(() => ({ block: null, section: null, people: [], created: [], dup: false, snap: null, incs: [], told: [] }));

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('next/server', () => ({ after: (fn) => fn() }));
vi.mock('@/lib/SeedActor', () => ({ REAL_PEOPLE: {} }));
const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });
vi.mock('@/lib/models/Block', () => ({ Block: { findOne: () => lean(db.block) } }));
vi.mock('@/lib/models/Section', () => ({ Section: { findOne: () => lean(db.section) } }));
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: { find: (f) => lean(db.people.filter((p) => f._id.$in.includes(String(p._id)))) },
}));
vi.mock('@/lib/models/Thanks', () => ({
  Thanks: {
    create: vi.fn(async (d) => {
      if (db.dup) { const e = new Error('dup'); e.code = 11000; throw e; }
      db.created.push(d); return d;
    }),
  },
}));
vi.mock('@/lib/models/CommunitySnapshot', () => ({
  SNAPSHOT_ID: 'community',
  CommunitySnapshot: {
    findById: () => lean(db.snap),
    updateOne: vi.fn((f, u) => { db.incs.push([f, u]); return { catch: () => {} }; }),
  },
}));
vi.mock('@/lib/models/Lesson', () => ({ Lesson: {} }));
vi.mock('@/lib/models/Unit', () => ({ Unit: {} }));
vi.mock('@/lib/models/announcement', () => ({ Announcement: {} }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn(async (to, n, o) => { db.told.push({ to, n, o }); return to.length; }) }));

const { cleanThanksText, pieceLabel, recipientsOf, giveThanks } = await import('@/lib/thanks');
const { subjectBars, deriveMoments, weekOf, leadLinesOf } = await import('@/lib/community');
const { weekLines } = await import('@/components/together/Moments');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const me = { id: A, name: 'منى أحمد', subject: 'GEOGRAPHY' };

describe('thanks rules', () => {
  beforeEach(() => {
    Object.assign(db, { block: null, section: null, people: [], created: [], dup: false, snap: null, incs: [] });
  });

  it('keeps the line to one line of 140', () => {
    expect(cleanThanksText('  شكراً\n\nجزيلاً  ')).toBe('شكراً جزيلاً');
    expect(cleanThanksText('x'.repeat(300))).toHaveLength(140);
    expect(cleanThanksText(null)).toBe('');
  });

  it('quotes a block without its markup or math', () => {
    expect(pieceLabel('**القلب** مضخة $$x^2$$ ماء')).toBe('القلب مضخة … ماء');
    expect(pieceLabel('ب'.repeat(100), 10)).toHaveLength(10);
  });

  it('never reaches the sender, each maker once', () => {
    expect(recipientsOf([A, B, B, null], A)).toEqual([B]);
    expect(recipientsOf([A], A)).toEqual([]);
  });

  it('reaches the block’s maker with a quote of it', async () => {
    db.block = { createdBy: B, subjectId: 'BIOLOGY', sectionContentId: 's1', type: 'TEXT', content: 'القلب مضخة' };
    db.section = { lessonContentId: 'BIOLOGY_U1_L1' };
    db.people = [{ _id: B, name: 'سارة علي' }];
    const r = await giveThanks(me, { kind: 'block', id: 'b1', text: ' سهّل الفكرة ' });
    expect(r).toEqual({ ok: true, to: ['سارة'] });
    // And in their inbox, gathered with this person's other unread thanks only.
    expect(db.told.at(-1)).toMatchObject({
      to: [B], n: { kind: 'thanks', ref: `thanks:${A}`, body: 'سهّل الفكرة', link: '/editor/profile' }, o: { skip: A },
    });
    expect(db.told.at(-1).n.title).toContain('القلب مضخة');
    expect(db.created[0]).toMatchObject({
      fromId: A, fromSubject: 'GEOGRAPHY', toIds: [B], text: 'سهّل الفكرة',
      target: { kind: 'block', id: 'b1', lessonId: 'BIOLOGY_U1_L1', subjectId: 'BIOLOGY', label: 'القلب مضخة' },
    });
  });

  it('refuses your own piece, a second thanks and a bad target', async () => {
    db.block = { createdBy: A, subjectId: 'X', sectionContentId: 's1', type: 'TEXT', content: '' };
    db.people = [{ _id: A, name: 'منى' }];
    expect(await giveThanks(me, { kind: 'block', id: 'b1' })).toMatchObject({ ok: false, code: 'own' });

    db.block.createdBy = B; db.people = [{ _id: B, name: 'سارة' }]; db.dup = true;
    expect(await giveThanks(me, { kind: 'block', id: 'b1' })).toMatchObject({ ok: false, status: 409, code: 'already' });

    expect(await giveThanks(me, { kind: 'lesson', id: 'x' })).toMatchObject({ ok: false, status: 400 });
    db.block = null;
    expect(await giveThanks(me, { kind: 'block', id: 'gone' })).toMatchObject({ ok: false, status: 404 });
  });

  it('a 👏 on a moment reaches its people and counts in the snapshot', async () => {
    db.snap = { moments: [{ id: `unit:U1`, text: 'أنهى فريق الفيزياء وحدة', people: [B] }] };
    db.people = [{ _id: B, name: 'عمر' }];
    expect(await giveThanks(me, { kind: 'moment', id: 'unit:U1' })).toMatchObject({ ok: true });
    expect(db.incs[0][1]).toEqual({ $inc: { 'moments.$.claps': 1 } });
  });
});

describe('the shared picture', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const daysAgo = (n) => new Date(now.getTime() - n * 86_400_000);

  it('keeps book order and leaves out subjects with no plan', () => {
    const catalog = [{ id: 'B', nameAr: 'ب', order: 2 }, { id: 'A', nameAr: 'أ', order: 1 }, { id: 'C', nameAr: 'ج', order: 3 }];
    const bars = subjectBars([{ _id: 'B', planned: 10, approved: 9 }, { _id: 'A', planned: 4, approved: 0 }], catalog);
    expect(bars.map((b) => b.id)).toEqual(['A', 'B']);
    expect(bars[1]).toEqual({ id: 'B', name: 'ب', planned: 10, approved: 9 });
  });

  it('marks a first approved lesson and a finished unit, recent ones only', () => {
    const lessons = [
      { subjectId: 'PHYSICS', unitContentId: 'U1', status: 'approved', reviewedAt: daysAgo(2), createdBy: B },
      { subjectId: 'PHYSICS', unitContentId: 'U1', status: 'draft', revising: true, reviewedAt: daysAgo(3), createdBy: B },
      // Her first was long ago: no moment.
      { subjectId: 'BIOLOGY', unitContentId: 'U2', status: 'approved', reviewedAt: daysAgo(90), createdBy: A },
      { subjectId: 'BIOLOGY', unitContentId: 'U2', status: 'review', reviewedAt: null, createdBy: A },
      // Not a real person: left out.
      { subjectId: 'PHYSICS', unitContentId: 'U3', status: 'approved', reviewedAt: daysAgo(1), createdBy: 'seed' },
    ];
    const people = new Map([[A, 'منى أحمد'], [B, 'عمر حسن']]);
    const units = [{ contentId: 'U1', title: 'الحركة' }];
    const moments = deriveMoments({ lessons, units, people, now });
    expect(moments.map((m) => m.id)).toEqual(['unit:U3', 'unit:U1', `first:${B}`]);
    expect(moments.find((m) => m.id === 'unit:U1').text).toBe('أنهى فريق فيزياء وحدة «الحركة»');
    expect(moments.find((m) => m.id === `first:${B}`)).toMatchObject({ people: [B], text: 'اعتُمد أول درس لعمر في مادة فيزياء' });
    expect(moments.find((m) => m.id === 'unit:U3').people).toEqual([]);
  });

  it('says the week in plain lines', () => {
    const lessons = [
      { subjectId: 'A', status: 'approved', reviewedAt: daysAgo(1) },
      { subjectId: 'B', status: 'approved', reviewedAt: daysAgo(6) },
      { subjectId: 'B', status: 'approved', reviewedAt: daysAgo(9) },
    ];
    const week = weekOf(lessons, 3, now);
    expect(week).toEqual({ lessons: 2, subjects: 2, joined: 3 });
    expect(weekLines(week)).toEqual(['اعتُمد درسان في مادتين', 'انضم 3 أعضاء']);
    expect(weekLines({ lessons: 0, subjects: 0, joined: 0 })).toEqual([]);
  });

  it('keeps one lead line per subject, the newest', () => {
    const lines = leadLinesOf([
      { _id: 1, body: 'أنهينا الخرائط', authorName: 'سارة علي', targetSubjects: ['GEOGRAPHY'], createdAt: daysAgo(1) },
      { _id: 2, body: 'قديم', authorName: 'سارة', targetSubjects: ['GEOGRAPHY'], createdAt: daysAgo(3) },
      { _id: 3, body: 'بدأنا', authorName: 'خالد', targetSubjects: ['PHYSICS'], createdAt: daysAgo(2) },
    ]);
    expect(lines.map((l) => [l.id, l.by])).toEqual([['1', 'سارة'], ['3', 'خالد']]);
  });
});

describe('a first lesson with a buddy (C6)', () => {
  it('names the buddy in the moment, and counts them in it', () => {
    const N = '65f000000000000000000aaa';
    const Bd = '65f000000000000000000bbb';
    const lessons = [{ subjectId: 'GEOGRAPHY', status: 'approved', reviewedAt: new Date(Date.now() - 86_400_000), createdBy: N }];
    const people = new Map([[N, 'منى أحمد'], [Bd, 'عمر حسن']]);
    const [m] = deriveMoments({ lessons, units: [], people, buddies: new Map([[N, Bd]]) });
    expect(m.text).toBe('اعتُمد أول درس لمنى في مادة جغرافيا — بمرافقة عمر');
    expect(m.people).toEqual([N, Bd]);
  });
});
