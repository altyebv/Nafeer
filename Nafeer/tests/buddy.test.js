import { describe, it, expect, vi } from 'vitest';

// ─── The buddy (docs/together.md C6): the pure rules ─────────────────────────

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('next/server', () => ({ after: (fn) => fn() }));

const { cleanWhatsapp, waLink, pickBuddy, pathSteps, stepLine, isQuiet, canBeNewcomer, MAX_LOAD } = await import('@/lib/buddy');

const DAY = 86_400_000;
const now = new Date('2026-12-12T12:00:00Z');
const ago = (d) => new Date(now.getTime() - d * DAY);

describe('the WhatsApp number', () => {
  it('keeps digits in international form, refuses a local number', () => {
    expect(cleanWhatsapp('+249 912-345-678')).toBe('249912345678');
    expect(cleanWhatsapp('00249912345678')).toBe('249912345678');
    expect(cleanWhatsapp('')).toBe('');
    expect(cleanWhatsapp('0912345678')).toBeNull();
    expect(cleanWhatsapp('abc')).toBeNull();
  });

  it('links to a chat, with a first line when given', () => {
    expect(waLink('249912345678')).toBe('https://wa.me/249912345678');
    expect(waLink('249912345678', 'أهلاً')).toBe(`https://wa.me/249912345678?text=${encodeURIComponent('أهلاً')}`);
    expect(waLink('')).toBeNull();
  });
});

describe('who is paired with whom', () => {
  const newcomer = { _id: 'n', subject: 'GEOGRAPHY' };
  const v = (id, subject, extra = {}) => ({ _id: id, subject, ...extra });

  it('a newcomer is a member of a subject who is not its lead', () => {
    expect(canBeNewcomer({ status: 'approved', subject: 'GEOGRAPHY' })).toBe(true);
    expect(canBeNewcomer({ status: 'approved', subject: '' })).toBe(false);
    expect(canBeNewcomer({ status: 'pending', subject: 'GEOGRAPHY' })).toBe(false);
    expect(canBeNewcomer({ status: 'approved', subject: 'GEOGRAPHY', lead: { active: true, subject: 'GEOGRAPHY' } })).toBe(false);
  });

  it('always from another subject, never a paused one', () => {
    const pool = [v('a', 'GEOGRAPHY'), v('b', 'PHYSICS', { paused: { active: true, until: null } }), v('c', 'CHEMISTRY')];
    expect(pickBuddy(newcomer, pool, new Map(), now)._id).toBe('c');
    expect(pickBuddy(newcomer, [v('a', 'GEOGRAPHY')], new Map(), now)).toBeNull();
  });

  it('the least busy first, then the one who waited longest; never past the cap', () => {
    const pool = [v('a', 'PHYSICS'), v('b', 'CHEMISTRY'), v('c', 'BIOLOGY')];
    const loads = new Map([['a', { open: 1, lastAt: ago(30) }], ['b', { open: 0, lastAt: ago(2) }], ['c', { open: 0, lastAt: ago(10) }]]);
    expect(pickBuddy(newcomer, pool, loads, now)._id).toBe('c');
    const full = new Map([['a', { open: MAX_LOAD }]]);
    expect(pickBuddy(newcomer, [v('a', 'PHYSICS')], full, now)).toBeNull();
  });
});

describe('the way to a first lesson', () => {
  it('in words, each step done or not', () => {
    const steps = pathSteps([{ title: 'المناخ', status: 'draft' }], { blocksAdded: 3 });
    expect(steps.map((s) => [s.key, s.done])).toEqual([['chose', true], ['wrote', true], ['sent', false], ['approved', false]]);
    expect(steps[0].label).toBe('اخترت درسك: «المناخ»');
    expect(stepLine(steps)).toBe('بدأ الكتابة في درسه');
    expect(stepLine(pathSteps([], {}))).toBe('لم يختر درسه بعد');
    expect(stepLine(pathSteps([{ title: 'س', status: 'draft', reviewState: { submittedAt: ago(1) } }], {}))).toBe('أرسل درسه للمراجعة');
  });

  it('quiet: nothing for a week since the pairing or their last activity', () => {
    expect(isQuiet({ startedAt: ago(10) }, ago(8), now)).toBe(true);
    expect(isQuiet({ startedAt: ago(10) }, ago(2), now)).toBe(false);
    expect(isQuiet({ startedAt: ago(3) }, null, now)).toBe(false);
  });
});

describe('sent, even when returned', () => {
  it('a lesson returned with notes counts as sent', () => {
    const steps = pathSteps([{ title: 'س', status: 'draft', reviewState: { returned: true, round: 1 } }], {});
    expect(steps.find((s) => s.key === 'sent').done).toBe(true);
  });
});

describe('«تحب ترحّب بالجدد؟»', () => {
  it('yes turns on welcomes; either answer is remembered, so it is asked once', async () => {
    const { buddyAction } = await import('@/lib/buddy');
    const { Contributor } = await import('@/lib/models/Contributor');
    const spy = vi.spyOn(Contributor, 'updateOne').mockResolvedValue({});
    expect((await buddyAction({ id: 'u1' }, { action: 'welcome' })).ok).toBe(true);
    expect(spy.mock.calls[0][1].$set).toMatchObject({ 'buddy.welcomes': true });
    expect(spy.mock.calls[0][1].$set['buddy.askedAt']).toBeInstanceOf(Date);
    await buddyAction({ id: 'u1' }, { action: 'not-now' });
    expect(spy.mock.calls[1][1].$set['buddy.welcomes']).toBeUndefined();
    expect(spy.mock.calls[1][1].$set['buddy.askedAt']).toBeInstanceOf(Date);
    spy.mockRestore();
  });
});
