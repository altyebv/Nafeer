import { getPublicContributor } from '@/lib/api/contributors';
import { SUBJECTS_CATALOG } from '@/shared/curriculum';
import { initials, JOIN } from '@/lib/shareCard/content';
import {
  MUTED, OG_SIZE, avatarImage, imageResponse, renderBareCard, renderCard, renderSiteCard,
} from '@/lib/og/render';

// ── A contributor's link preview (docs/share-cards.md §5) ─────────────────────
//
// The wide joining card: what a chat shows when someone pastes a profile link.
// Same words as the card they share themselves, drawn on the server with sharp
// (lib/og/render.js) so WhatsApp and Telegram get a real image.
//
// Cost: drawn on the first crawl of each profile, then cached for a day like
// the profile page itself. The photo is fetched once per drawing.

export const runtime     = 'nodejs';
export const revalidate  = 86400;
export const alt         = 'بطاقة مساهم في بشير';
export const size        = OG_SIZE;
export const contentType = 'image/jpeg';

const SUBJECT_NAME = Object.fromEntries(SUBJECTS_CATALOG.map((s) => [s.id, s.nameAr]));

async function fetchPhoto(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export default async function Image({ params }) {
  const { username } = await params;
  const contributor = await getPublicContributor(decodeURIComponent(username)).catch(() => null);

  try {
    if (!contributor) return imageResponse(await renderSiteCard());

    const photo = await fetchPhoto(contributor.avatarUrl);
    const avatar = await avatarImage({ photo, initials: initials(contributor.name), size: 112 })
      .catch(() => avatarImage({ photo: null, initials: initials(contributor.name), size: 112 }));
    const subject = SUBJECT_NAME[contributor.subject];

    const img = await renderCard([
      { image: avatar.data, width: avatar.width, height: avatar.height },
      { gap: 16 },
      { text: JOIN.headline, font: 'bold', size: 54 },
      { gap: 2 },
      { text: JOIN.lines.join('\n'), font: 'medium', size: 24 },
      { gap: 16 },
      { rule: true },
      { gap: 12 },
      { text: contributor.name, font: 'naskh', size: 34 },
      ...(subject ? [{ text: subject, font: 'medium', size: 21, color: MUTED }] : []),
    ], { column: 440, logoCorner: true });

    return imageResponse(img);
  } catch (e) {
    console.error('[contributor opengraph-image] failed:', e);
    return imageResponse(await renderBareCard(), { maxAge: 600 });
  }
}
