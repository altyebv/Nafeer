import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ filter: null, profile: null }));

vi.mock('@/lib/db', () => ({ connectDB: vi.fn(async () => {}) }));
vi.mock('@/lib/models/Contributor', () => ({
  Contributor: {
    findOne: (filter) => {
      state.filter = filter;
      return { lean: async () => state.profile };
    },
  },
}));

const { getPublicContributor, PROFILE_FILTER } = await import('@/lib/api/contributors');

beforeEach(() => {
  state.filter = null;
  state.profile = {
    _id: 'contributor-1',
    name: 'أواب حليم',
    username: 'أواب_حليم',
    status: 'approved',
  };
});

describe('getPublicContributor', () => {
  it('looks up Arabic usernames passed as encoded route parameters', async () => {
    const contributor = await getPublicContributor('%D8%A3%D9%88%D8%A7%D8%A8_%D8%AD%D9%84%D9%8A%D9%85');

    expect(contributor?.username).toBe('أواب_حليم');
    expect(state.filter).toEqual({ ...PROFILE_FILTER, username: 'أواب_حليم' });
  });
});
