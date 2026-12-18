import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Control and the signal (docs/notifications.md N3) ────────────────────────
// What a member can mute, the first touch after a return, and the founder's
// return-to-edit number.

const db = vi.hoisted(() => ({ lessons: [], stamped: null }));
const lean = (v) => ({ select: () => ({ lean: async () => v }), lean: async () => v });

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/models/Lesson', () => ({
  Lesson: {
    find: () => lean(db.lessons),
    updateMany: vi.fn(async (q, u) => { db.stamped = { q, u }; return {}; }),
  },
}));
vi.mock('@/lib/models/Section', () => ({ Section: {} }));
vi.mock('@/lib/models/Block', () => ({ Block: {} }));
vi.mock('@/lib/models/Contributor', () => ({ Contributor: {} }));
vi.mock('@/lib/SeedActor', () => ({ REAL_PEOPLE: {}, ensureSystemSeedContributor: async () => null }));

const { ALWAYS_ON, MUTE_GROUPS, cleanMutes, isMutable } = await import('@/shared/inbox');
const { KINDS } = await import('@/lib/notify');
const { assertCanEditLessons } = await import('@/lib/lessonAccess');
const { returnSignal, median } = await import('@/lib/returnSignal');

const ME = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);
const now = new Date('2026-12-18T10:00:00Z');
const H = 3_600_000;
const ago = (h) => new Date(now - h * H);

beforeEach(() => { db.lessons = []; db.stamped = null; });

describe('muting', () => {
  it('covers every kind exactly once: muteable in a group, or always on', () => {
    const grouped = [...MUTE_GROUPS, ...ALWAYS_ON].flatMap((g) => g.kinds);
    expect(grouped.sort()).toEqual(Object.keys(KINDS).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('never mutes a return or a waiting review', () => {
    expect(isMutable('lesson.returned')).toBe(false);
    expect(isMutable('review.requested')).toBe(false);
    expect(isMutable('thanks')).toBe(true);
  });

  it('keeps only known, muteable kinds, once', () => {
    expect(cleanMutes(['thanks', 'thanks', 'lesson.returned', 'party', 3, 'honour'])).toEqual(['thanks', 'honour']);
    expect(cleanMutes('thanks')).toEqual([]);
  });
});

describe('the first touch after a return', () => {
  const returned = (extra = {}) => ({
    contentId: 'L1', status: 'draft', ownerId: ME, createdBy: ME,
    reviewState: { returned: true, answeredAt: null }, ...extra,
  });

  it('is stamped once, when the owner writes', async () => {
    db.lessons = [returned()];
    await assertCanEditLessons({ id: ME }, ['L1'], now);
    expect(db.stamped).toEqual({
      q: { contentId: { $in: ['L1'] }, 'reviewState.returned': true, 'reviewState.answeredAt': null },
      u: { $set: { 'reviewState.answeredAt': now } },
    });
  });

  it('costs nothing once stamped, or on a lesson that was not returned', async () => {
    db.lessons = [returned({ reviewState: { returned: true, answeredAt: ago(2) } }), { ...returned(), contentId: 'L2', reviewState: {} }];
    await assertCanEditLessons({ id: ME }, ['L1', 'L2'], now);
    expect(db.stamped).toBeNull();
  });

  it('does not count a lead writing during an intervention', async () => {
    db.lessons = [returned({ ownerId: OTHER, createdBy: OTHER, subjectId: 'GEOGRAPHY', intervention: { leadId: ME, until: new Date(now.getTime() + 24 * H) } })];
    await assertCanEditLessons({ id: ME, subject: 'GEOGRAPHY', lead: { active: true, subject: 'GEOGRAPHY', canIntervene: true } }, ['L1'], now).catch(() => {});
    expect(db.stamped).toBeNull();
  });
});

describe('the return-to-edit number', () => {
  const l = (owner, returnedH, answeredH) => ({
    ownerId: owner, reviewState: { returnedAt: ago(returnedH), answeredAt: answeredH == null ? null : ago(answeredH) },
  });

  it('takes the middle value', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('splits by push, and counts returns left untouched past 3 days', () => {
    const r = returnSignal([
      l(ME, 10, 8),       // 2 hours, with push
      l(ME, 30, 24),      // 6 hours, with push
      l(OTHER, 100, 52),  // 48 hours, without
      l(OTHER, 24 * 5, null), // waiting 5 days
      l(OTHER, 24, null),     // only a day: not yet waiting
    ], [ME], now);
    expect(r.answered).toBe(3);
    expect(r.medianHours).toBe(6);
    expect(r.withPush).toEqual({ n: 2, medianHours: 4 });
    expect(r.withoutPush).toEqual({ n: 1, medianHours: 48 });
    expect(r.waiting).toBe(1);
    expect(r.oldestWaitingAt).toEqual(ago(24 * 5));
  });

  it('is empty with nothing returned', () => {
    expect(returnSignal([], [], now)).toMatchObject({ answered: 0, medianHours: null, waiting: 0, oldestWaitingAt: null });
  });
});
