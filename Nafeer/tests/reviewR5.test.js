import { describe, it, expect } from 'vitest';
import { validateQuestion, cleanAnchor, noteActionError, ReviewError } from '@/lib/review';
import { buildThread } from '@/lib/conversation';
import { itemGroups, authorState } from '@/lib/api/leadInbox';

describe('questions «اسأله عنها» (R5)', () => {
  it('trims and refuses empty or long text', () => {
    expect(validateQuestion('  لماذا؟ ')).toBe('لماذا؟');
    expect(() => validateQuestion('  ')).toThrow(ReviewError);
    expect(() => validateQuestion('x'.repeat(1001))).toThrow(ReviewError);
  });

  it('cleans an anchor', () => {
    expect(cleanAnchor({ kind: 'section', id: 'S1', label: ' أ ' })).toEqual({ kind: 'section', id: 'S1', label: 'أ' });
    expect(cleanAnchor({ kind: 'nope', id: 'x' })).toEqual({ kind: 'lesson', id: null, label: '' });
    expect(cleanAnchor({ kind: 'meta', id: 'x' }).id).toBe(null);
  });

  it('is replied to, never fixed', () => {
    const q = { noteType: 'message', state: 'open', round: 0 };
    expect(noteActionError('reply', q, 'author', {})).toBe(null);
    expect(noteActionError('reply', q, 'reviewer', {})).toBe(null);
    expect(noteActionError('fix', q, 'author', {})).toBeTruthy();
    expect(noteActionError('reply', { noteType: 'comment' }, 'author', {})).toBeTruthy();
  });

  it('shows in the thread as a question', () => {
    const at = new Date('2026-12-01');
    const events = buildThread({
      status: 'review', reviewState: { submittedAt: new Date('2026-11-30') },
      notes: [
        { _id: 'q1', noteType: 'message', authorRole: 'lead', authorName: 'سارة', text: 'لماذا؟', createdAt: at, round: 0 },
        { _id: 'm1', noteType: 'message', authorRole: 'contributor', text: 'مذكرة', createdAt: at },
      ],
    });
    const notes = events.filter((e) => e.kind === 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ id: 'q1', question: true, by: 'سارة' });
  });
});

describe('single items grouped (R5)', () => {
  const item = (contentId, lessonId, extra = {}) => ({
    contentId, type: 'feedItem', label: contentId, lessonId, mine: false, submittedAt: new Date(`2026-12-0${contentId.length}`), ...extra,
  });

  it('one conversation per lesson, the rest alone', () => {
    const groups = itemGroups([item('a', 'L1'), item('bb', 'L1'), item('ccc', null), item('d', 'GONE')], { L1: 'الدرس' });
    expect(groups.map((g) => g.contentId)).toEqual(['items:L1', 'items:alone']);
    expect(groups[0]).toMatchObject({ type: 'items', title: 'الدرس · عناصره', lessonId: 'L1' });
    expect(groups[0].items).toHaveLength(2);
    expect(groups[1].items.map((i) => i.contentId)).toEqual(['ccc', 'd']);
  });

  it('is the viewer’s own only when every item is', () => {
    const [g] = itemGroups([item('a', null, { mine: true }), item('b', null)], {});
    expect(g.mine).toBe(false);
    expect(g.turn).toBe('me');
    const [own] = itemGroups([item('a', null, { mine: true })], {});
    expect(own.mine).toBe(true);
  });

  it('starts at the oldest item', () => {
    const [g] = itemGroups([item('bbb', null), item('a', null)], {});
    expect(new Date(g.at).getDate()).toBe(1);
  });
});

describe('an author away (R5)', () => {
  const now = new Date('2026-12-11');
  const p = (extra) => ({ status: 'approved', subject: 'GEO', ...extra });
  it('gone when not an approved member of the subject', () => {
    expect(authorState(undefined, 'GEO', now)).toBe('gone');
    expect(authorState(p({ status: 'rejected' }), 'GEO', now)).toBe('gone');
    expect(authorState(p({ subject: 'MATH' }), 'GEO', now)).toBe('gone');
    expect(authorState(p(), 'GEO', now)).toBe(null);
  });
  it('paused until it ends', () => {
    expect(authorState(p({ paused: { active: true, until: null } }), 'GEO', now)).toBe('paused');
    expect(authorState(p({ paused: { active: true, until: new Date('2026-12-20') } }), 'GEO', now)).toBe('paused');
    expect(authorState(p({ paused: { active: true, until: new Date('2026-12-01') } }), 'GEO', now)).toBe(null);
  });
});
