import { describe, it, expect, beforeEach, vi } from 'vitest';

// ─── «أصدقاء بشير» and «مجموعة المواهب» ────────────────────────────────────────────────────────────
// The public list is gated by site settings (no names leave the server while
// it's off), lists only opted-in rejected applicants, names only; and the
// status page's opt-in only works for a rejected applicant's own link.

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/email/emailService', () => ({ sendEmail: vi.fn(async () => ({ ok: true })) }));
const { q, settings } = vi.hoisted(() => {
  const q = (v) => ({ select: () => q(v), sort: () => q(v), limit: () => q(v), lean: async () => v });
  return { q, settings: { showFriendsOnLanding: false } };
});
vi.mock('@/lib/models/SiteSettings', () => ({ SiteSettings: { getGlobal: vi.fn(async () => settings) } }));
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: { find: vi.fn(() => q([])), findOneAndUpdate: vi.fn(() => q(null)) },
}));

import { Contributor } from '@/lib/models/Contributor';
import { GET } from '@/app/api/friends/route';
import { PATCH } from '@/app/api/contributors/status/route';

const TOKEN = 'a'.repeat(64);
const patch = (body) => PATCH(new Request('http://x/api/contributors/status', { method: 'PATCH', body: JSON.stringify(body) }));

beforeEach(() => { vi.clearAllMocks(); settings.showFriendsOnLanding = false; });

describe('GET /api/friends', () => {
  it('returns no names and never queries while the setting is off', async () => {
    const j = await (await GET()).json();
    expect(j).toEqual({ ok: true, visible: false, friends: [] });
    expect(Contributor.find).not.toHaveBeenCalled();
  });

  it('lists opted-in rejected applicants, names only, when on', async () => {
    settings.showFriendsOnLanding = true;
    Contributor.find.mockReturnValueOnce(q([{ name: ' منى ', email: 'm@x', friendSince: new Date() }]));
    const j = await (await GET()).json();
    expect(Contributor.find).toHaveBeenCalledWith({ status: 'rejected', friendSince: { $ne: null } });
    expect(j.friends).toEqual([{ name: 'منى' }]);
  });
});

describe('PATCH /api/contributors/status (friends opt-in)', () => {
  it('rejects a bad token or a missing choice', async () => {
    expect((await patch({ token: 'nope', friend: true })).status).toBe(400);
    expect((await patch({ token: TOKEN })).status).toBe(400);
  });

  it('only matches a rejected application', async () => {
    expect((await patch({ token: TOKEN, friend: true })).status).toBe(404);
    expect(Contributor.findOneAndUpdate.mock.calls[0][0]).toEqual({ statusToken: TOKEN, status: 'rejected' });
  });

  it('joins and leaves', async () => {
    const at = new Date('2026-12-01');
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ friendSince: at }));
    expect((await (await patch({ token: TOKEN, friend: true })).json()).data.friendSince).toBe(at.toISOString());
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ friendSince: null }));
    await patch({ token: TOKEN, friend: false });
    expect(Contributor.findOneAndUpdate.mock.calls[1][1]).toEqual({ $set: { friendSince: null } });
  });

  it('pool consent only matches someone invited to the pool', async () => {
    Contributor.findOneAndUpdate.mockReturnValueOnce(q({ talentPool: { joinedAt: new Date('2026-12-01') } }));
    const j = await (await patch({ token: TOKEN, pool: true })).json();
    const [filter, update] = Contributor.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ statusToken: TOKEN, status: 'rejected', 'talentPool.invitedAt': { $ne: null } });
    expect(Object.keys(update.$set)).toEqual(['talentPool.joinedAt']);   // friends untouched
    expect(j.data.poolJoinedAt).toBeTruthy();
  });

  it('rejects a non-boolean pool choice', async () => {
    expect((await patch({ token: TOKEN, pool: 'yes' })).status).toBe(400);
  });
});

describe('talent_pool_invite', () => {
  it('renders the two choices and the options link, and is editable', async () => {
    const { renderTemplate, templateDefaults } = await import('@/lib/email/templates');
    const r = renderTemplate('talent_pool_invite', { name: 'منى', optionsLink: 'https://x/join/status?token=a#options' });
    expect(r.text).toContain('مجموعة المواهب (Talent Pool)');
    expect(r.text).toContain('أصدقاء بشير (Friends of Basheer)');
    expect(r.text).toContain('https://x/join/status?token=a#options');
    expect(r.text).not.toContain('نفير (Friends');
    expect(templateDefaults('talent_pool_invite')).not.toBeNull();
  });

  it('speaks to a woman in the feminine, and defaults to masculine', async () => {
    const { renderTemplate } = await import('@/lib/email/templates');
    for (const key of ['talent_pool_invite', 'application_rejected']) {
      const f = renderTemplate(key, { name: 'منى', gender: 'female' }).text;
      const m = renderTemplate(key, { name: 'أحمد' }).text;
      expect(f).toContain('حابة تكوني');
      expect(f).not.toContain('حابب');
      expect(m).toContain('حابب تكون');
    }
    const pool = renderTemplate('talent_pool_invite', { gender: 'female' }).text;
    expect(pool).toContain('اختاري ما يناسبك');
    expect(pool).toContain('استوفى معايير الاختيار');
    expect(pool).toContain('ونعرض اسمك ضمن قائمة أصدقاء بشير');
    expect(pool).toContain('وتقدري تطلعي منها في أي وقت');
  });
});

describe('interview_invite', () => {
  it('carries the link and its validity outside the editable body, in either gender', async () => {
    const { renderTemplate } = await import('@/lib/email/templates');
    const m = renderTemplate('interview_invite', { name: 'أحمد', link: 'https://x/interview?token=a', body: 'نص معدّل' }).text;
    expect(m).toContain('ابدأ المقابلة');
    expect(m).toContain('https://x/interview?token=a');
    expect(m).toContain('نتمنى تكمل المقابلة وترسل إجاباتك خلال 3 أيام (72 ساعة) من استلام الرسالة');   // survives an edited body
    expect(m).not.toContain('اجتزت مرحلة');                       // the edit replaced the body
    const f = renderTemplate('interview_invite', { name: 'منى', gender: 'female', link: 'https://x/i', expiresIn: '7 أيام' }).text;
    expect(f).toContain('اجتزتي مرحلة المراجعة الأولية');
    expect(f).toContain('ابدئي المقابلة');
    expect(f).toContain('نتمنى تكملي المقابلة وترسلي إجاباتك خلال 7 أيام من استلام الرسالة');
    expect(f).toContain('تقدري تبدئي المقابلة');
  });
});
