import { describe, it, expect } from 'vitest';
import { isJoinWeek } from '@/components/profile/JoinMoment';

describe('the share note is a first-week thing', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('shows in the first week only, and never without a join date', () => {
    expect(isJoinWeek(new Date(now - 2 * 86_400_000), now)).toBe(true);
    expect(isJoinWeek(new Date(now - 8 * 86_400_000), now)).toBe(false);
    expect(isJoinWeek(null, now)).toBe(false);
  });
});
