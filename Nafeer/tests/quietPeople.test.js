import { describe, it, expect } from 'vitest';
import { quietPeople, withReachOut } from '@/lib/quietPeople';

// The founder's «هدأوا مؤخراً»: quiet means 14 days with nothing, counted from
// the last activity or, for someone who never started, from joining.

const DAY = 86_400_000;
const now = new Date('2026-12-18T12:00:00Z').getTime();
const ago = (d) => new Date(now - d * DAY);

describe('quietPeople', () => {
  it('counts a newcomer from the day they joined, not as quiet at once', () => {
    const people = [
      { _id: 'a', name: 'ليلى', onboarded: true, onboardedAt: ago(7), stats: {} },
      { _id: 'b', name: 'أحمد', onboarded: true, onboardedAt: ago(30), stats: {} },
      { _id: 'c', name: 'هالة', onboarded: true, onboardedAt: ago(60), stats: { lastActiveAt: ago(20) } },
      { _id: 'd', name: 'منى', onboarded: true, onboardedAt: ago(60), stats: { lastActiveAt: ago(2) } },
      { _id: 'e', name: 'سامي', onboarded: false, createdAt: ago(60), stats: {} },
    ];
    expect(quietPeople(people, now).map((p) => p.name)).toEqual(['أحمد', 'هالة']);
  });

  it('notes what their lead already sent', () => {
    const quiet = quietPeople([{ _id: 'b', name: 'أحمد', onboarded: true, onboardedAt: ago(30), stats: {} }], now);
    const [p] = withReachOut(quiet, [{ _id: 'b', kind: 'checkin', actorName: 'سارة', at: ago(3) }]);
    expect(p.reachedOut).toEqual({ kind: 'checkin', by: 'سارة', at: ago(3) });
    expect(withReachOut(quiet, [])[0].reachedOut).toBeUndefined();
  });
});
