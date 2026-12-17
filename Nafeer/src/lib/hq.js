// ─── «نفير HQ»: the contributors' WhatsApp group ──────────────────────────────
// One group for everyone, used for onboarding and orientation. The founder
// pastes its invite link in the admin settings; it lives in SiteSettings,
// never in the code (the repository is public, and an invite link lets
// anyone in). Contributors get it with the editor's own read, signed in only:
// the public /api/site-setting does not return it.

const INVITE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;

/** '' clears it; a group invite link is kept as given; anything else is null (refused). */
export function cleanHqLink(value) {
  if (value == null) return null;
  const v = String(value).trim().replace(/\/+$/, '').replace(/\?.*$/, '');
  if (!v) return '';
  return INVITE.test(v) ? v : null;
}

/** On the dashboard as a card, not a line, for this long after joining. */
export const HQ_NEWCOMER_DAYS = 14;
