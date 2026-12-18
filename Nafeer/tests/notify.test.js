import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── The inbox (docs/notifications.md N0) ─────────────────────────────────────
// notify() writes one row per real, approved recipient; rows on the same thing
// collapse while unread; it never throws into the action that caused it.

const db = vi.hoisted(() => ({ people: [], leads: [], writes: [], query: null, fail: false, lesson: null, mails: [], stamped: null, seenSet: null, rows: [], pushed: [], selected: null }));
const lean = (v) => ({ lean: async () => v });

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/push', () => ({ sendPush: vi.fn(async (people, n) => { db.pushed.push({ people, n }); return people.length; }) }));
vi.mock('@/lib/SeedActor', () => ({ REAL_PEOPLE: { real: true } }));
vi.mock('@/lib/email/emailService', () => ({ sendEmail: vi.fn(async (m) => { db.mails.push(m); return { ok: true }; }) }));
vi.mock('@/lib/models/Lesson', () => ({ Lesson: { findOne: () => lean(db.lesson) } }));
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: {
    find: (q) => {
      db.query = q;
      const rows = q['lead.active'] ? db.leads : db.people;
      return { select: (f) => { db.selected = f; return lean(rows); }, lean: async () => rows };
    },
    updateMany: async (q, u) => { db.stamped = { q, u }; },
    findOneAndUpdate: (q, u) => { db.seenSet = { q, u }; return lean({ notifSeenAt: seen }); },
  },
}));
vi.mock('@/lib/models/Notification', () => ({
  Notification: {
    bulkWrite: vi.fn(async (ops) => {
      if (db.fail) throw new Error('down');
      db.writes.push(...ops);
      return {};
    }),
    find: () => ({ sort: () => ({ limit: () => ({ select: () => lean(db.rows) }) }) }),
    updateMany: vi.fn(async (q, u) => { db.settled = { q, u }; }),
  },
}));

const { notify, notificationOps, recipientIds, clip, reviewersOf, openInbox, KINDS } = await import('@/lib/notify');
const { hasUnread, inboxGroups } = await import('@/shared/inbox');
const { notifyLessonReviewed, notifyReviewRequested, notifyConversation, notesCount } = await import('@/lib/reviewNotify');

const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
const C = 'c'.repeat(24);
const now = new Date('2026-12-18T10:00:00Z');
const seen = new Date('2026-12-17T10:00:00Z');

beforeEach(() => {
  db.people = []; db.leads = []; db.writes = []; db.query = null; db.fail = false; db.lesson = null; db.mails = [];
  db.stamped = null; db.seenSet = null; db.rows = []; db.pushed = []; db.selected = null;
});

describe('the pure parts', () => {
  it('clips to the limit with an ellipsis, and squeezes spaces', () => {
    expect(clip('  سطر   واحد ', 20)).toBe('سطر واحد');
    expect(clip('أ'.repeat(30), 10)).toBe(`${'أ'.repeat(9)}…`);
    expect(clip(null, 10)).toBe('');
  });

  it('keeps each valid recipient once, without the one who acted', () => {
    expect(recipientIds([A, B, A, 'nope', null, C], C)).toEqual([A, B]);
    expect(recipientIds(A)).toEqual([A]);
    expect(recipientIds([], A)).toEqual([]);
  });

  it('collapses onto the unread row about the same thing', () => {
    const [op] = notificationOps([{ _id: A, notifSeenAt: seen }], { kind: 'thanks', title: 't', ref: 'thanks' }, now);
    expect(op.updateOne.upsert).toBe(true);
    expect(op.updateOne.filter).toEqual({ to: A, kind: 'thanks', ref: 'thanks', at: { $gt: seen } });
    expect(op.updateOne.update.$inc).toEqual({ count: 1 });
    expect(op.updateOne.update.$set).toMatchObject({ title: 't', at: now });
  });

  it('collapses from the beginning for someone who never opened the inbox', () => {
    const [op] = notificationOps([{ _id: A }], { kind: 'thanks', title: 't', ref: 'x' }, now);
    expect(op.updateOne.filter.at.$gt).toEqual(new Date(0));
  });

  it('adds a fresh row when there is nothing to collapse onto', () => {
    const [op] = notificationOps([{ _id: A }], { kind: 'welcome', title: 'أهلاً', body: 'ب' }, now);
    expect(op.insertOne.document).toMatchObject({ to: A, kind: 'welcome', ref: null, count: 1, title: 'أهلاً', body: 'ب', at: now });
  });

  it('pushes only what waits on the person, or a person asking after them', () => {
    expect(Object.keys(KINDS).filter((k) => KINDS[k].push).sort())
      .toEqual(['checkin', 'lesson.approved', 'lesson.returned', 'member.paused', 'review.requested']);
  });
});

describe('notify', () => {
  it('writes a row for each real, approved recipient', async () => {
    db.people = [{ _id: A, notifSeenAt: seen }, { _id: B, notifSeenAt: null }];
    const n = await notify([A, B, C], { kind: 'thanks', title: 'شكراً', ref: 'thanks' }, { skip: C, now });
    expect(n).toBe(2);
    expect(db.query).toMatchObject({ _id: { $in: [A, B] }, status: 'approved', real: true });
    expect(db.writes).toHaveLength(2);
    // The dot's date moves for them, and only them.
    expect(db.stamped).toEqual({ q: { _id: { $in: [A, B] } }, u: { $set: { notifAt: now } } });
  });

  it('writes nothing for nobody, an unknown kind or no title', async () => {
    db.people = [{ _id: A }];
    expect(await notify([A], { kind: 'thanks', title: 't' }, { skip: A })).toBe(0);
    expect(await notify([A], { kind: 'party', title: 't' })).toBe(0);
    expect(await notify([A], { kind: 'thanks', title: '  ' })).toBe(0);
    db.people = [];
    expect(await notify([A], { kind: 'thanks', title: 't' })).toBe(0);
    expect(db.writes).toHaveLength(0);
  });

  it('sends the push kinds to the phones of those who have one, and only those kinds', async () => {
    db.people = [{ _id: A, push: [{ endpoint: 'https://p/1' }] }, { _id: B, push: [] }];
    await notify([A, B], { kind: 'lesson.returned', title: 'أُعيد', ref: 'L1' }, { now });
    expect(db.selected).toContain('+push');
    expect(db.pushed).toHaveLength(1);
    expect(db.pushed[0].people.map((p) => p._id)).toEqual([A]);
    expect(db.pushed[0].n.title).toBe('أُعيد');

    await notify([A], { kind: 'thanks', title: 'شكراً' }, { now });
    expect(db.selected).not.toContain('+push');
    expect(db.pushed).toHaveLength(1);
  });

  it('leaves out whoever muted the kind, in the same lookup; never for a return', async () => {
    db.people = [{ _id: A }];
    await notify([A], { kind: 'thanks', title: 'شكراً' }, { now });
    expect(db.query.notifMute).toEqual({ $ne: 'thanks' });
    await notify([A], { kind: 'lesson.returned', title: 'أُعيد', ref: 'L1' }, { now });
    expect(db.query).not.toHaveProperty('notifMute');
  });

  it('never throws when the database does', async () => {
    db.people = [{ _id: A }];
    db.fail = true;
    await expect(notify([A], { kind: 'thanks', title: 't' })).resolves.toBe(0);
  });
});

describe('who reviews', () => {
  const lead = (id, extra = {}) => ({ _id: id, subject: 'BIOLOGY', lead: { active: true, subject: 'BIOLOGY', ...extra }, stats: { lastActiveAt: now } });

  it('the subject’s leads who may review and are around', async () => {
    db.leads = [
      lead(A, { canReview: true }),
      lead(B, { canReview: false }),
      lead(C, { canReview: true, awayUntil: new Date('2026-12-30') }),
    ];
    expect(await reviewersOf('BIOLOGY', now)).toEqual([A]);
    expect(await reviewersOf(null, now)).toEqual([]);
  });
});

describe('review notifications', () => {
  it('a returned lesson: the owner hears who returned it, how many notes, and lands on them', async () => {
    db.lesson = { title: 'الخرائط', ownerId: A };
    db.people = [{ _id: A, name: 'منى علي', email: 'm@example.com' }];
    await notifyLessonReviewed('GEO_U1_L1', 'returned', { comments: 3, by: 'سارة' });
    const row = db.writes[0].updateOne;
    expect(row.filter).toMatchObject({ to: A, kind: 'lesson.returned', ref: 'GEO_U1_L1' });
    expect(row.update.$set).toMatchObject({ title: 'أُعيد «الخرائط» إليك', body: 'مع 3 ملاحظات من سارة.', link: '/editor/lessons/GEO_U1_L1?review=1' });
    expect(db.mails).toHaveLength(1);
  });

  it('a decided lesson stops asking the other leads to review it', async () => {
    db.lesson = { title: 'الخرائط', ownerId: A };
    db.people = [{ _id: A, name: 'منى' }];
    await notifyLessonReviewed('GEO_U1_L1', 'approved', { by: 'خالد' });
    expect(db.settled.q).toEqual({ kind: 'review.requested', ref: 'GEO_U1_L1' });
    expect(db.settled.u.$set).toEqual({ title: 'اعتُمد «الخرائط»', body: 'بمراجعة خالد.' });
    expect(db.settled.u.$set.at).toBeUndefined();
  });

  it('reaches the inbox even with no email address', async () => {
    db.lesson = { title: 'الخرائط', ownerId: A };
    db.people = [{ _id: A, name: 'منى' }];
    await notifyLessonReviewed('GEO_U1_L1', 'approved', { by: 'المؤسس' });
    expect(db.writes[0].updateOne.filter.kind).toBe('lesson.approved');
    expect(db.mails).toHaveLength(0);
  });

  it('counts notes in proper Arabic', () => {
    expect([1, 2, 3, 10, 11].map(notesCount)).toEqual(['ملاحظة واحدة', 'ملاحظتين', '3 ملاحظات', '10 ملاحظات', '11 ملاحظة']);
  });

  it('a lesson sent for review reaches its leads, not the lead who sent it', async () => {
    db.leads = [
      { _id: A, subject: 'GEO', lead: { active: true, subject: 'GEO', canReview: true }, stats: {} },
      { _id: B, subject: 'GEO', lead: { active: true, subject: 'GEO', canReview: true }, stats: {} },
    ];
    db.people = [{ _id: A }];
    await notifyReviewRequested({ contentId: 'GEO_U1_L1', subjectId: 'GEO', title: 'الخرائط', reviewState: { round: 1 } }, { id: B, name: 'عمر' });
    expect(db.query._id.$in).toEqual([A]);
    expect(db.writes[0].updateOne.update.$set).toMatchObject({ title: '«الخرائط» عاد بعد التعديل', link: '/editor/lead?c=GEO_U1_L1' });
  });

  it('a question from the reviewer, and the author’s reply, reach the other side', async () => {
    db.people = [{ _id: A }];
    const lesson = { contentId: 'GEO_U1_L1', title: 'الخرائط' };
    await notifyConversation({ lesson, toId: A, by: { id: B, name: 'سارة' }, text: 'ما مصدر الخريطة؟', asking: true });
    expect(db.writes[0].updateOne.update.$set).toMatchObject({ title: 'سؤال من سارة عن «الخرائط»', body: 'ما مصدر الخريطة؟' });
    await notifyConversation({ lesson, toId: B, by: { id: B, name: 'سارة' }, text: 'x' });
    expect(db.writes).toHaveLength(1); // never to yourself
  });

  it('a question reaches the author’s phone; a reply does not', async () => {
    db.people = [{ _id: A, push: [{ endpoint: 'https://p/1' }] }];
    const lesson = { contentId: 'GEO_U1_L1', title: 'الخرائط' };
    await notifyConversation({ lesson, toId: A, by: { id: B, name: 'سارة' }, text: 'ما المصدر؟', asking: true });
    expect(db.pushed).toHaveLength(1);
    expect(db.selected).toContain('+push');
    await notifyConversation({ lesson, toId: A, by: { id: C, name: 'منى' }, text: 'من الهيئة' });
    expect(db.pushed).toHaveLength(1);
  });
});

describe('the dot', () => {
  it('is on when something came after the last look', () => {
    expect(hasUnread({ notifAt: now, notifSeenAt: seen })).toBe(true);
    expect(hasUnread({ notifAt: now, notifSeenAt: null })).toBe(true);
    expect(hasUnread({ notifAt: seen, notifSeenAt: now })).toBe(false);
    expect(hasUnread({ notifAt: null, notifSeenAt: null })).toBe(false);
    expect(hasUnread()).toBe(false);
  });
});

describe('opening the inbox', () => {
  it('lists the newest and marks them seen, returning the look before', async () => {
    db.rows = [{ _id: 'n1', kind: 'thanks', title: 'شكرٌ من سارة', count: 2, at: now }];
    const r = await openInbox(A, now);
    expect(db.seenSet).toEqual({ q: { _id: A }, u: { $set: { notifSeenAt: now } } });
    expect(r.seenAt).toEqual(seen);
    expect(r.items).toEqual([{ id: 'n1', kind: 'thanks', title: 'شكرٌ من سارة', body: '', link: '', actorName: '', count: 2, at: now }]);
  });

  it('groups by Sudan day and marks what was new', () => {
    const at = (iso) => ({ at: new Date(iso) });
    const groups = inboxGroups([
      { id: 1, ...at('2026-12-18T08:00:00Z') },
      { id: 2, ...at('2026-12-17T21:30:00Z') }, // 23:30 in Khartoum: yesterday
      { id: 3, ...at('2026-12-14T09:00:00Z') },
      { id: 4, ...at('2026-11-01T09:00:00Z') },
    ], seen, now);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ['اليوم', [1]], ['هذا الأسبوع', [2, 3]], ['أقدم', [4]],
    ]);
    expect(groups[0].items[0].unread).toBe(true);
    expect(groups[1].items.map((i) => i.unread)).toEqual([true, false]);
    expect(inboxGroups([], null, now)).toEqual([]);
  });
});
