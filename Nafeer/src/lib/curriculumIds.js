import { getManifest } from '@/lib/FirebaseAdmin';

// ─── Unit and lesson ids ──────────────────────────────────────────────────────
// Units are `${subjectId}_U${n}` and lessons `${subjectId}_U${u}_L${n}`. The
// format is load-bearing: a lesson Nafeer publishes under a bundled id replaces
// the app's launch copy (docs/contract.md §6). A number is never given out
// twice, not even after a delete: a published id that came back would carry
// students' records on the old item over to the new one. So the next number is
// one past the highest in use here AND in the subject's last published
// entityIndex.

/** Highest trailing number of `ids` that match `re` (whose group 1 is the number). */
export function highestNumber(ids, re) {
  let max = 0;
  for (const id of ids) {
    const n = Number(String(id).match(re)?.[1]);
    if (Number.isInteger(n) && n > max) max = n;
  }
  return max;
}

/** Ids of one entity kind in the subject's last publish; [] if never published. */
export async function publishedIds(subjectId, kind) {
  try {
    const manifest = await getManifest();
    const entry = (manifest?.subjects || []).find((s) => s.id === subjectId);
    return Object.keys(entry?.entityIndex?.[kind] || {});
  } catch (err) {
    // A subject can only have been published with Firestore reachable, so
    // without it there is nothing published to collide with.
    console.warn('[curriculumIds] manifest unreadable, using local ids only:', err?.message);
    return [];
  }
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const unitIdRe   = (subjectId) => new RegExp(`^${esc(subjectId)}_U(\\d+)$`);
export const lessonIdRe = (subjectId) => new RegExp(`^${esc(subjectId)}_U\\d+_L(\\d+)$`);

/** Next unit number, never reusing one in `localIds` or `published`. */
export function nextUnitNumber(subjectId, localIds, published) {
  return highestNumber([...localIds, ...published], unitIdRe(subjectId)) + 1;
}

/**
 * Next lesson number. Numbered across the whole subject, as the dashboard
 * always has, so ids stay unique even when a lesson moves to another unit.
 */
export function nextLessonNumber(subjectId, localIds, published) {
  return highestNumber([...localIds, ...published], lessonIdRe(subjectId)) + 1;
}
