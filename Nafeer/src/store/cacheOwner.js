// ─── Whose editor cache is this? ──────────────────────────────────────────────
// The five domain stores persist to localStorage (persistConfig.js): the
// subject, its lessons, and unsaved edits. Sign-out keeps them on purpose, so
// the same person comes back to their drafts. But on a shared phone or an
// internet café the next account would open the editor on the previous
// person's subject and drafts (the server refuses their writes; the reading
// is the leak). So the cache records its owner, and another account clears
// it before anything is shown.

export const OWNER_KEY = 'nafeer.cacheOwner';
export const CACHE_PREFIX = 'basheer-';

/**
 * Claims the cache for `username`. Returns true when it belonged to someone
 * else and was cleared: the caller reloads, since the stores were already
 * filled from it. A cache with no recorded owner (from before this) is kept
 * and claimed: dropping it could lose its owner's unsaved edits.
 */
export function claimCache(username, storage = globalThis.localStorage) {
  if (!username || !storage) return false;
  const owner = storage.getItem(OWNER_KEY);
  if (owner === username) return false;
  let cleared = false;
  if (owner) {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => storage.removeItem(k));
    cleared = keys.length > 0;
  }
  storage.setItem(OWNER_KEY, username);
  return cleared;
}
