import { describe, it, expect } from 'vitest';
import { adminLabel, isFounderToken, FOUNDER_LABEL } from '@/lib/adminAuth';

// How an admin is named to members and leads (decided 2026-12-19).
describe('adminLabel', () => {
  it('the founder is «المؤسس», whatever their display name', () => {
    expect(adminLabel({ founder: true, displayName: 'Admin' })).toBe(FOUNDER_LABEL);
    expect(FOUNDER_LABEL).toBe('المؤسس');
  });

  it('a token from before the founder flag is the founder’s', () => {
    expect(isFounderToken({ displayName: 'Admin' })).toBe(true);
    expect(adminLabel({ displayName: 'Admin' })).toBe('المؤسس');
  });

  it('another admin goes by their own name', () => {
    expect(adminLabel({ founder: false, displayName: 'أحمد', username: 'ahmed' })).toBe('أحمد');
    expect(adminLabel({ founder: false, username: 'ahmed' })).toBe('ahmed');
    expect(isFounderToken({ founder: false })).toBe(false);
  });
});
