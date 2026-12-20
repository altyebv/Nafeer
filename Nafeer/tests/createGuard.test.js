import { expect, test, vi } from 'vitest';
import { createUnlessDeleted, markDeleted } from '@/lib/createGuard';

test('creates an item nobody deleted, with no delete', async () => {
  const remove = vi.fn();
  expect(await createUnlessDeleted('a', async () => 'made', remove)).toBe('made');
  expect(remove).not.toHaveBeenCalled();
});

test('creates nothing for an item deleted before its POST', async () => {
  const post = vi.fn();
  markDeleted('b');
  expect(await createUnlessDeleted('b', post, vi.fn())).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('deletes again an item deleted while its POST was in flight', async () => {
  const remove = vi.fn();
  expect(await createUnlessDeleted('c', async () => { markDeleted('c'); return 'made'; }, remove)).toBeNull();
  expect(remove).toHaveBeenCalledOnce();
});
