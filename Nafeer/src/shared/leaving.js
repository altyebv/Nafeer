// ─── Leaving Nafeer: what both the server and the pages need ────────────────
// (docs/leaving.md). lib/leaving.js holds the rules; this is only words and
// numbers, safe to import in a client component.

export const RETURN_DAYS = 14;

/** The reasons offered as chips. Optional; only the owner sees them. */
export const LEAVE_REASONS = {
  time:  'ضاق وقتي',
  fit:   'لم أجد ما يناسبني',
  work:  'انتقلت لعمل آخر',
  other: 'سبب آخر',
};

/** How a friend with no name is credited. */
export const FRIEND_NAME = 'أحد أصدقاء بشير';
