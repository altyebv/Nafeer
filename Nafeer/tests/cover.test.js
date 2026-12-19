import { describe, it, expect } from 'vitest';
import { cleanCovers, canCover, normaliseLead, MAX_COVERS } from '@/lib/leads';
import { uncoveredReviews } from '@/lib/digest';

// Cover assigned by the founder (decided 2026-12-19): a lead the founder
// named reviews a subject while none of its own leads can. Nothing is
// covered by default.

const NOW = new Date('2026-12-19T10:00:00Z');
const lead = (subject, extra = {}) => ({ id: 'x', role: 'contributor', subject, lead: { active: true, subject, canReview: true, covers: [], ...extra } });

describe('cover', () => {
  it('nothing is covered until the founder says so', () => {
    expect(normaliseLead({ active: true, subject: 'BIOLOGY' }, 'BIOLOGY').covers).toEqual([]);
    expect(canCover(lead('BIOLOGY'), 'CHEMISTRY', NOW)).toBe(false);
  });

  it('stored covers are cleaned: no own subject, no junk, at most MAX_COVERS', () => {
    expect(cleanCovers(['CHEMISTRY', 'BIOLOGY', 'CHEMISTRY', 7, '$ne'], 'BIOLOGY')).toEqual(['CHEMISTRY']);
    expect(cleanCovers(['A_A', 'B_B', 'C_C', 'D_D'], 'X')).toHaveLength(MAX_COVERS);
    expect(cleanCovers(null, 'X')).toEqual([]);
  });

  it('an assigned, reviewing lead who is not away', () => {
    expect(canCover(lead('BIOLOGY', { covers: ['CHEMISTRY'] }), 'CHEMISTRY', NOW)).toBe(true);
    expect(canCover(lead('BIOLOGY', { covers: ['CHEMISTRY'] }), 'PHYSICS', NOW)).toBe(false);
    expect(canCover(lead('BIOLOGY', { covers: ['CHEMISTRY'], canReview: false }), 'CHEMISTRY', NOW)).toBe(false);
    expect(canCover(lead('BIOLOGY', { covers: ['CHEMISTRY'], awayUntil: new Date(NOW.getTime() + 86_400_000) }), 'CHEMISTRY', NOW)).toBe(false);
    expect(canCover({ id: 'm', subject: 'BIOLOGY', lead: null }, 'CHEMISTRY', NOW)).toBe(false);
    expect(canCover({ role: 'admin' }, 'CHEMISTRY', NOW)).toBe(false);
  });

  it('a covered subject no longer waits for the founder', () => {
    const waiting = [
      { subjectId: 'CHEMISTRY', owner: 'nader', count: 2 },  // no chemistry lead; bio covers it
      { subjectId: 'MATH', owner: 'a', count: 1 },           // the math lead's own; ms covers it
      { subjectId: 'PHYSICS', owner: 'b', count: 1 },        // nobody assigned: the founder
    ];
    const reviewers = { BIOLOGY: ['bio'], MATH: ['a'], MATH_SCIENCE: ['ms'] };
    expect(uncoveredReviews(reviewers, waiting, { CHEMISTRY: ['bio'], MATH: ['ms'] })).toEqual([
      { subjectId: 'PHYSICS', count: 1 },
    ]);
    expect(uncoveredReviews(reviewers, waiting.slice(0, 1))).toEqual([{ subjectId: 'CHEMISTRY', count: 2 }]);
  });
});
