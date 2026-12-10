import { describe, it, expect } from 'vitest';
import { nextUnitNumber, nextLessonNumber } from '@/lib/curriculumIds';

describe('curriculum ids are never reused', () => {
  it('takes one past the highest unit, local or published', () => {
    expect(nextUnitNumber('MATH_SCIENCE', [], [])).toBe(1);
    expect(nextUnitNumber('MATH_SCIENCE', ['MATH_SCIENCE_U1'], ['MATH_SCIENCE_U1', 'MATH_SCIENCE_U3'])).toBe(4);
  });

  it('does not reuse a deleted, published lesson number', () => {
    const local = ['GEO_U1_L1', 'GEO_U2_L2'];
    const published = ['GEO_U1_L1', 'GEO_U2_L2', 'GEO_U2_L3'];
    expect(nextLessonNumber('GEO', local, published)).toBe(4);
  });

  it('ignores other subjects and ids outside the pattern', () => {
    expect(nextLessonNumber('MATH', ['MATH_SCIENCE_U1_L9', 'geo_u1_l1', 'MATH_U1_L2'], [])).toBe(3);
  });
});
