import { describe, it, expect } from 'vitest';
import { roundChanges, requestLine } from '@/shared/widgets';
import { claimCache, OWNER_KEY } from '@/store/cacheOwner';
import { onboardingInviteDefaults } from '@/lib/email/templates/onboarding_invite';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

describe('widget rounds', () => {
  it('lists only the files that changed, with lines added and removed', () => {
    const before = { js: 'a\nb\nc', json: '{}', html: 'x', svg: '<svg/>' };
    const after = { js: 'a\nB\nc\nd', json: '{}', html: 'x', svg: '<svg/>' };
    expect(roundChanges(before, after)).toEqual([{ key: 'js', file: 'widget.js', added: 2, removed: 1 }]);
    expect(roundChanges(before, before)).toEqual([]);
    expect(roundChanges(null, after)).toEqual([]);
  });
});

describe('editor cache owner', () => {
  it('clears another account’s cache and keeps one’s own', () => {
    const s = memStorage({ [OWNER_KEY]: 'mona', 'basheer-subject': '{}', 'basheer-content': '{}', 'nafeer.me': 'mona' });
    expect(claimCache('mona', s)).toBe(false);
    expect(s.getItem('basheer-content')).toBe('{}');
    expect(claimCache('yousif', s)).toBe(true);
    expect(s.getItem('basheer-subject')).toBeNull();
    expect(s.getItem('basheer-content')).toBeNull();
    expect(s.getItem(OWNER_KEY)).toBe('yousif');
  });

  it('claims an unowned cache without dropping it', () => {
    const s = memStorage({ 'basheer-content': '{"pending":1}' });
    expect(claimCache('mona', s)).toBe(false);
    expect(s.getItem('basheer-content')).toBe('{"pending":1}');
    expect(s.getItem(OWNER_KEY)).toBe('mona');
  });
});

describe('a requested widget, collapsed', () => {
  it('says where the request is', () => {
    expect(requestLine({ status: 'open' })).toMatch('لم يأخذها أحد');
    expect(requestLine({ status: 'taken', takenBy: 'يوسف' })).toBe('يكتبها يوسف في نفير.');
    expect(requestLine({ status: 'taken', takenBy: 'يوسف', returnNote: 'x' })).toMatch('أُعيدت إلى يوسف');
    expect(requestLine({ status: 'delivered', takenBy: 'يوسف' })).toMatch('تنتظر المراجعة');
    expect(requestLine({ status: 'accepted' })).toMatch('اضبطها');
    expect(requestLine(undefined)).toMatch('تُكتب في نفير');
  });
});

describe('a lead’s specialist invite', () => {
  it('names who invited and for what', () => {
    const d = onboardingInviteDefaults({ isDirectInvite: true, invitedBy: 'سارة', skills: 'برمجة' });
    expect(d.subject).toBe('دعوة من سارة إلى نفير');
    expect(String(d.body[0])).toMatch(/^دعوة من سارة للانضمام إلى نفير في برمجة/);
  });
  it('keeps the plain invitation otherwise', () => {
    const d = onboardingInviteDefaults({ isDirectInvite: true });
    expect(d.subject).toBe('دعوة للانضمام إلى منصة نفير');
    expect(String(d.body[0])).toMatch(/^ندعوك للانضمام كمساهم/);
  });
});

import { specialistCanOpen } from '@/components/editor/layout/nav';
describe('a specialist’s pages', () => {
  it('opens home, the board and its workshop, the profile; not a subject’s pages', () => {
    for (const p of ['/editor', '/editor/board', '/editor/board/widget/abc', '/editor/profile', '/editor/together']) expect(specialistCanOpen(p)).toBe(true);
    for (const p of ['/editor/lessons', '/editor/lessons/X_U1_L1', '/editor/quizbank', '/editor/lead']) expect(specialistCanOpen(p)).toBe(false);
  });
});
