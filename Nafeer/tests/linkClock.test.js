import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── Interview clock (lib/linkClock.js) ──────────────────────────────────
// The window counts from delivery; a reminder is scheduled 48h in and moved
// when delivery is confirmed; answering, renewing or deciding cancels it.

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/email/emailService', () => ({
  sendEmail: vi.fn(async () => ({ ok: true, id: 'reminder-1' })),
  cancelScheduledEmail: vi.fn(async () => ({ ok: true })),
  rescheduleEmail: vi.fn(async () => ({ ok: true })),
  providerIdOf: (r) => (r?.ok && r.id && r.id !== 'dev-not-sent' ? r.id : null),
}));
const { q } = vi.hoisted(() => {
  const q = (v) => ({ select: () => q(v), lean: async () => v, then: (r, j) => Promise.resolve(v).then(r, j) });
  return { q };
});
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: { updateOne: vi.fn(async () => ({})), findOneAndUpdate: vi.fn(() => q(null)) },
}));

import { Contributor } from '@/lib/models/Contributor';
import { sendEmail, cancelScheduledEmail, rescheduleEmail } from '@/lib/email/emailService';
import { startInterviewClock, interviewDelivered, stopInterviewReminder, startOnboardingClock, onboardingDelivered } from '@/lib/linkClock';

const HOUR = 3_600_000;
const NOW = new Date('2026-12-02T10:00:00Z');
const person = { _id: 'c1', name: 'منى', email: 'm@x', gender: 'female' };

beforeEach(() => vi.clearAllMocks());

describe('startInterviewClock', () => {
  it('schedules the reminder 48h in and runs the window from the send', async () => {
    await startInterviewClock(person, { ok: true, id: 'invite-1' }, 'https://x/interview?t=1', NOW);
    const call = sendEmail.mock.calls[0][0];
    expect(call.template).toBe('interview_reminder');
    expect(call.data).toEqual({ name: 'منى', gender: 'female', link: 'https://x/interview?t=1' });
    expect(call.scheduledAt.getTime()).toBe(NOW.getTime() + 48 * HOUR);
    expect(Contributor.updateOne).toHaveBeenCalledWith({ _id: 'c1' }, { $set: {
      interviewEmailId: 'invite-1', interviewDeliveredAt: null,
      interviewExpiresAt: new Date(NOW.getTime() + 72 * HOUR), interviewReminderId: 'reminder-1',
    } });
  });

  it('cancels the earlier reminder, even when the new send failed', async () => {
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ interviewReminderId: 'old' }));
    await startInterviewClock(person, { ok: false, error: 'x' }, 'l', NOW);
    expect(cancelScheduledEmail).toHaveBeenCalledWith('old');
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('interviewDelivered', () => {
  it('restarts the window from delivery and moves the reminder', async () => {
    const at = new Date('2026-12-02T13:00:00Z');
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ interviewReminderId: 'reminder-1' }));
    await interviewDelivered('invite-1', at);
    const [filter, update] = Contributor.findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ interviewEmailId: 'invite-1', interviewDeliveredAt: null, status: 'pending', dynamicAnswersSubmittedAt: null });
    expect(update.$set.interviewExpiresAt.getTime()).toBe(at.getTime() + 72 * HOUR);
    expect(rescheduleEmail).toHaveBeenCalledWith('reminder-1', new Date(at.getTime() + 48 * HOUR));
  });

  it('ignores an email that carried nobody\'s interview', async () => {
    await interviewDelivered('other');
    expect(rescheduleEmail).not.toHaveBeenCalled();
  });
});

describe('stopInterviewReminder', () => {
  it('cancels a scheduled reminder once', async () => {
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ interviewReminderId: 'reminder-1' }));
    await stopInterviewReminder('c1');
    expect(Contributor.findOneAndUpdate.mock.calls[0][1]).toEqual({ $set: { interviewReminderId: null } });
    expect(cancelScheduledEmail).toHaveBeenCalledWith('reminder-1');
  });
});

describe('interview_reminder', () => {
  it('renders in either gender and names no date', async () => {
    const { renderTemplate } = await vi.importActual('@/lib/email/templates');
    const m = renderTemplate('interview_reminder', { name: 'أحمد', link: 'https://x/i' }).text;
    const f = renderTemplate('interview_reminder', { name: 'منى', gender: 'female', link: 'https://x/i' }).text;
    expect(m).toContain('أكمل المقابلة');
    expect(f).toContain('أكملي المقابلة');
    expect(f).toContain('وتقدري تكملي من حيث وقفتي');
    expect(m).toContain('يوم واحد (24 ساعة)');
    expect(m).not.toMatch(/[0-9]{4}/);   // no date: moving it never makes it wrong
  });
});

describe('onboarding clock', () => {
  it('runs 3 days from the send, then from delivery', async () => {
    await startOnboardingClock('c1', { ok: true, id: 'accept-1' }, NOW);
    expect(Contributor.updateOne).toHaveBeenCalledWith({ _id: 'c1' }, { $set: {
      onboardingEmailId: 'accept-1', onboardingDeliveredAt: null, onboardingExpiresAt: new Date(NOW.getTime() + 72 * HOUR),
    } });
    const at = new Date('2026-12-02T15:00:00Z');
    await onboardingDelivered('accept-1', at);
    expect(Contributor.updateOne.mock.calls[1]).toEqual([
      { onboardingEmailId: 'accept-1', onboardingDeliveredAt: null, onboarded: { $ne: true } },
      { $set: { onboardingDeliveredAt: at, onboardingExpiresAt: new Date(at.getTime() + 72 * HOUR) } },
    ]);
  });

  it('does nothing for a failed send', async () => {
    await startOnboardingClock('c1', { ok: false }, NOW);
    expect(Contributor.updateOne).not.toHaveBeenCalled();
  });
});

describe('onboarding_invite', () => {
  it('the acceptance: your text, either gender, deadline outside the editable body', async () => {
    const { renderTemplate } = await vi.importActual('@/lib/email/templates');
    const m = renderTemplate('onboarding_invite', { name: 'أحمد', link: 'https://x/onboard', body: 'نص معدّل' }).text;
    expect(m).toContain('استكمل الانضمام');
    expect(m).toContain('خلال 3 أيام من استلام الرسالة');
    expect(m).toContain('أهلاً بيك في نفير');
    expect(m).not.toContain('عندنا ليك خبر جميل');            // the edit replaced the body
    const f = renderTemplate('onboarding_invite', { name: 'منى', gender: 'female', link: 'https://x/onboard' }).text;
    expect(f).toContain('اتقبلتي للانضمام');
    expect(f).toContain('استكملي الانضمام');
    expect(f).toContain('أهلاً بيكي في نفير');
  });

  it('the direct invite keeps its own short letter', async () => {
    const { renderTemplate } = await vi.importActual('@/lib/email/templates');
    const t = renderTemplate('onboarding_invite', { name: 'أحمد', link: 'https://x/o', isDirectInvite: true }).text;
    expect(t).toContain('ندعوك للانضمام');
    expect(t).toContain('3 أيام');
    expect(t).not.toContain('اتقبلت');
  });
});
