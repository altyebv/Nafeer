import { OG_SIZE, renderBareCard, renderSiteCard, imageResponse } from '@/lib/og/render';

// ── Default Open Graph card ───────────────────────────────────────────────────
//
// What WhatsApp, Facebook and Telegram show when someone shares a link, which,
// for this audience, is how the site travels. Every route names it through
// OG_IMAGE in lib/seo.js; contributor profiles have their own
// (contributor/[username]/opengraph-image.js).
//
// Drawn with sharp, not ImageResponse: Satori reversed the Arabic word order
// (lib/og/render.js). No params, so Next renders it once at build time and
// serves the file: no function call per crawl.

export const runtime     = 'nodejs';
export const alt         = 'بشير — رفيق الشهادة السودانية';
export const size        = OG_SIZE;
export const contentType = 'image/jpeg';

export default async function Image() {
  let img;
  try {
    img = await renderSiteCard();
  } catch (e) {
    // A card without words still beats a failed build.
    console.error('[opengraph-image] text rendering failed:', e);
    img = await renderBareCard();
  }
  return imageResponse(img, { maxAge: 604800 });
}
