// ─── Deleted while still being created ────────────────────────────────────────
// A new item's first save is a PUT that 404s and then a POST. A delete sent in
// between also 404s, and the POST would bring the item back for good. So the
// ids deleted in this tab are remembered: nothing is created for one, and one
// deleted while its POST was in flight is deleted again. No request is added
// in the normal case.

const deleted = new Set();

export const markDeleted = (id) => { deleted.add(id); };

/** Runs [post] unless [id] was deleted; null when the item must not exist. */
export async function createUnlessDeleted(id, post, remove) {
  if (deleted.has(id)) return null;
  const created = await post();
  if (!deleted.has(id)) return created;
  await remove();
  return null;
}
