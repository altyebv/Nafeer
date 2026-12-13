import { describe, it, expect, vi } from 'vitest';

// ─── Leaving Nafeer (docs/leaving.md): the pure rules and the goodbye email ──

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('next/server', () => ({ after: (fn) => fn() }));

const { cleanLeaveChoices, lessonFate, canReturn, erasure, RETURN_DAYS, LEAVE_REASONS } = await import('@/lib/leaving');
const { renderTemplate } = await import('@/lib/email/templates');
const { AUDIT_ACTIONS } = await import('@/lib/audit');

const now = new Date('2026-12-13T12:00:00Z');
const days = (d) => new Date(now.getTime() + d * 86_400_000);

describe('what the dialog sends', () => {
  it('keeps a known reason, the note, and how they are remembered', () => {
    expect(cleanLeaveChoices({ reason: 'time', note: '  شكراً  ', remembered: 'friend' }))
      .toMatchObject({ reason: 'time', note: 'شكراً', remembered: 'friend' });
  });

  it('drops an unknown reason and defaults to being remembered by name', () => {
    const c = cleanLeaveChoices({ reason: 'hack', remembered: 'ghost' });
    expect(c.reason).toBe('');
    expect(c.remembered).toBe('named');
  });

  it('clips notes and refuses a nominee that is not an id', () => {
    const c = cleanLeaveChoices({ note: 'x'.repeat(5000), handoffNote: 'y'.repeat(5000), nomineeId: '{"$ne":1}' });
    expect(c.note).toHaveLength(1000);
    expect(c.handoffNote).toHaveLength(1000);
    expect(c.nomineeId).toBe('');
    expect(cleanLeaveChoices({ nomineeId: 'a'.repeat(24) }).nomineeId).toBe('a'.repeat(24));
  });

  it('offers four reasons', () => {
    expect(Object.keys(LEAVE_REASONS)).toEqual(['time', 'fit', 'work', 'other']);
  });
});

describe('what becomes of their lessons', () => {
  it('a draft is freed; one sent back with notes is freed with them', () => {
    expect(lessonFate({ status: 'draft' })).toBe('freed');
    expect(lessonFate({ status: 'draft', reviewState: { returned: true } })).toBe('returned');
  });

  it('a lesson in review stays with its reviewer; a revision keeps the approved copy', () => {
    expect(lessonFate({ status: 'review' })).toBe('review');
    expect(lessonFate({ status: 'approved', revising: true })).toBe('revising');
  });

  it('an approved or archived lesson needs no line', () => {
    expect(lessonFate({ status: 'approved' })).toBeNull();
    expect(lessonFate({ status: 'archived' })).toBeNull();
    expect(lessonFate(null)).toBeNull();
  });
});

describe('the return window', () => {
  const leaver = (left) => ({ status: 'left', left: { returnUntil: days(RETURN_DAYS), erasedAt: null, ...left } });

  it('is 14 days', () => {
    expect(RETURN_DAYS).toBe(14);
  });

  it('is open until returnUntil, then closed', () => {
    expect(canReturn(leaver(), now)).toBe(true);
    expect(canReturn(leaver(), days(RETURN_DAYS + 0.01))).toBe(false);
  });

  it('is closed once erased, or for anyone who has not left', () => {
    expect(canReturn(leaver({ erasedAt: now }), now)).toBe(false);
    expect(canReturn({ status: 'approved', left: null }, now)).toBe(false);
  });
});

describe('the erasure', () => {
  const e = erasure('64b7f0c2a1b2c3d4e5f60718', now);

  it('frees the email for a fresh application', () => {
    expect(e.$set.email).toBe('left-64b7f0c2a1b2c3d4e5f60718@erased.nafeer.invalid');
  });

  it('clears contact, login and application data, and the return token', () => {
    expect(e.$set['buddy.whatsapp']).toBe('');
    expect(e.$set.town).toBe('');
    expect(e.$set.dynamicAnswers).toEqual([]);
    expect(e.$set['left.returnTokenHash']).toBeNull();
    expect(e.$set['left.erasedAt']).toBe(now);
    expect(e.$unset).toMatchObject({ passwordHash: 1, statusToken: 1, interviewToken: 1 });
  });

  it('keeps what credits their work', () => {
    for (const kept of ['name', 'username', 'avatarUrl', 'certificateToken', 'left.remembered']) {
      expect(e.$set).not.toHaveProperty(kept);
      expect(e.$unset).not.toHaveProperty(kept);
    }
  });
});

describe('the goodbye email', () => {
  const base = {
    name: 'عمر الطيب', lessons: 9, questions: 42, guided: 2,
    returnLink: 'https://nafeer.example/return#token=abc', returnUntil: '27 ديسمبر 2026', returnDays: 14,
  };

  it('thanks them by first name and lists what they gave', () => {
    const m = renderTemplate('goodbye', base);
    expect(m.subject).toBe('شكراً يا عمر، ورافقتك السلامة');
    expect(m.text).toContain('يعزّ علينا أن تغادر');
    expect(m.text).toContain('9');
    expect(m.text).toContain('42');
  });

  it('carries the return link and the 14-day rule', () => {
    const m = renderTemplate('goodbye', base);
    expect(m.text).toContain('أعد فتح حسابي');
    expect(m.text).toContain(base.returnLink);
    expect(m.text).toContain('27 ديسمبر 2026');
    expect(m.text).toContain('بطلب انضمام جديد');
  });

  it('says how they chose to be remembered, and that a reply changes it', () => {
    expect(renderTemplate('goodbye', base).text).toContain('اخترت أن تُذكر باسمك');
    const friend = renderTemplate('goodbye', { ...base, remembered: 'friend' }).text;
    expect(friend).toContain('أحد أصدقاء بشير');
    expect(friend).toContain('ردّ على هذه الرسالة');
  });

  it('shows the certificate only when there is one, and skips empty numbers', () => {
    expect(renderTemplate('goodbye', base).text).not.toContain('شهادتك في نفير');
    expect(renderTemplate('goodbye', { ...base, certificateLink: 'https://x/c/1' }).text).toContain('شهادتك في نفير');
    expect(renderTemplate('goodbye', { ...base, lessons: 0, questions: 0, guided: 0 }).text).not.toContain('هذا بعض ما تركته');
  });
});

describe('the audit log', () => {
  it('knows leaving and coming back', () => {
    expect(AUDIT_ACTIONS).toContain('member.leave');
    expect(AUDIT_ACTIONS).toContain('member.return');
  });
});

describe('the admin pipeline', () => {
  it('puts someone who left in their own stage, at the end', async () => {
    const { pipelineStage, PIPELINE_STAGES } = await import('@/lib/adminPipeline');
    expect(pipelineStage({ status: 'left', onboarded: true })).toBe('left');
    expect(PIPELINE_STAGES.at(-1)).toBe('left');
  });
});

describe('how they are remembered', () => {
  it('a friend is credited as «أحد أصدقاء بشير»; anyone else by name', async () => {
    const { creditName } = await import('@/lib/credits');
    expect(creditName({ name: 'عمر', status: 'left', left: { remembered: 'friend' } })).toBe('أحد أصدقاء بشير');
    expect(creditName({ name: 'عمر', status: 'left', left: { remembered: 'named' } })).toBe('عمر');
    expect(creditName({ name: 'عمر', status: 'approved' })).toBe('عمر');
  });

  it('the profile page admits the active and named leavers, never a friend', async () => {
    const { PROFILE_FILTER, PUBLIC_FILTER } = await import('@/lib/api/contributors');
    expect(PROFILE_FILTER.$or).toEqual([{ status: 'approved' }, { status: 'left', 'left.remembered': 'named' }]);
    expect(PROFILE_FILTER.onboarded).toBe(true);
    // Rosters and ranks still count only the active.
    expect(PUBLIC_FILTER.status).toBe('approved');
  });
});

describe('«المسيرة»', () => {
  it('signs a line by a lead who left as a friend «أحد أصدقاء بشير»', async () => {
    const { leadLinesOf } = await import('@/lib/community');
    const lines = leadLinesOf([
      { _id: 'a', body: 'أهلاً بالجدد', authorName: 'سارة أحمد', targetSubjects: ['GEOGRAPHY'], createdAt: new Date(), fromFriend: true },
      { _id: 'b', body: 'وحدة جديدة', authorName: 'خالد عمر', targetSubjects: ['PHYSICS'], createdAt: new Date() },
    ]);
    expect(lines.map((l) => l.by)).toEqual(['أحد أصدقاء بشير', 'خالد']);
  });
});
