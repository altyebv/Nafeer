import path from 'node:path';
import sharp from 'sharp';

// ─── Open Graph images, drawn with sharp (docs/share-cards.md §5) ─────────────
//
// Why not ImageResponse: Satori lays Arabic out left to right. The old card
// shipped «السودانية الشهادة رفيق», words reversed, letters spaced apart.
// sharp renders text through Pango and HarfBuzz, which shape and order Arabic
// properly, from the font files in assets/fonts (OFL; read from disk, so no
// network at build or request time).
//
// The layout is a centred column on the reaching-hands art, the same family
// as the share cards. Lengths are pixels on the 1200×630 card.

export const OG_SIZE = { width: 1200, height: 630 };

const ROOT  = process.cwd();
const FONTS = {
  medium: { family: 'IBM Plex Sans Arabic Medium', file: 'IBMPlexSansArabic-Medium.ttf' },
  bold:   { family: 'IBM Plex Sans Arabic Bold',   file: 'IBMPlexSansArabic-Bold.ttf' },
  naskh:  { family: 'Noto Naskh Arabic Bold',      file: 'NotoNaskhArabic-Bold.ttf' },
};
const ART    = path.join(ROOT, 'public', 'share', 'join-wide.webp');
const LOGO   = path.join(ROOT, 'public', 'logo.png');
const GROUND = '#fc8e13';
export const INK   = '#2b1602';
export const MUTED = '#4a2603';

const escapeMarkup = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function textImage(str, { font = 'medium', size, color = INK, width }) {
  const f = FONTS[font];
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}">${escapeMarkup(str)}</span>`,
      font: `${f.family} ${size}`,
      fontfile: path.join(ROOT, 'assets', 'fonts', f.file),
      rgba: true,
      dpi: 72,               // 72 dpi: a point is a pixel
      align: 'centre',
      ...(width ? { width, wrap: 'word' } : {}),
    },
  }).png().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function artBackground() {
  return sharp(ART)
    .resize(OG_SIZE.width, OG_SIZE.height, { fit: 'cover', position: 'centre' })
    .flatten({ background: GROUND })
    .toBuffer();
}

// A round photo with a cream rim, or cream initials when there is no photo.
export async function avatarImage({ photo, initials, size = 112 }) {
  const rim = 6;
  const outer = size + rim * 2;
  const circle = (d, fill) => Buffer.from(
    `<svg width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" fill="${fill}"/></svg>`,
  );
  let inner;
  if (photo) {
    inner = await sharp(photo).resize(size, size, { fit: 'cover' })
      .composite([{ input: circle(size, '#fff'), blend: 'dest-in' }])
      .png().toBuffer();
  } else {
    const t = await textImage(initials || 'م', { font: 'bold', size: Math.round(size * 0.32) });
    inner = await sharp(circle(size, '#fff1dc'))
      .composite([{ input: t.data, top: Math.round((size - t.height) / 2), left: Math.round((size - t.width) / 2) }])
      .png().toBuffer();
  }
  const data = await sharp(circle(outer, '#fff8ec'))
    .composite([{ input: inner, top: rim, left: rim }])
    .png().toBuffer();
  return { data, width: outer, height: outer };
}

/**
 * Draws a card: the art, then `rows` stacked and centred in the free band
 * between the hands, then the address in the bottom-right corner.
 * A row is { text, font, size, color } | { image, width, height } | { gap } | { rule }.
 */
export async function renderCard(rows, { column = 520, corner = 'nafeer4sudan.site', logoCorner = false } = {}) {
  const parts = [];
  for (const r of rows) {
    if (r.gap) parts.push({ height: r.gap });
    else if (r.rule) parts.push({ height: 3, rule: true });
    else if (r.image) parts.push({ ...r, height: r.height });
    else if (r.text) parts.push(await textImage(r.text, { ...r, width: column }));
  }
  const total = parts.reduce((s, p) => s + p.height, 0);
  let y = Math.round((OG_SIZE.height - total) / 2);
  const cx = OG_SIZE.width / 2;

  const layers = [];
  for (const p of parts) {
    if (p.rule) {
      layers.push({
        input: { create: { width: 56, height: 3, channels: 4, background: INK } },
        top: y, left: Math.round(cx - 28),
      });
    } else if (p.data || p.image) {
      layers.push({ input: p.data || p.image, top: y, left: Math.round(cx - p.width / 2) });
    }
    y += p.height;
  }

  const url = await textImage(corner, { font: 'bold', size: 22 });
  layers.push({ input: url.data, top: OG_SIZE.height - 34 - url.height, left: OG_SIZE.width - 40 - url.width });

  if (logoCorner) {
    const logo = await sharp(LOGO).resize(52, 52).png().toBuffer();
    const name = await textImage('بشير', { font: 'bold', size: 26 });
    layers.push({ input: logo, top: 34, left: 40 });
    layers.push({ input: name.data, top: 34 + Math.round((52 - name.height) / 2), left: 40 + 52 + 14 });
  }

  // JPEG: a fraction of the PNG's size, and WhatsApp drops previews over ~300 KB.
  return sharp(await artBackground()).composite(layers).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

export async function logoImage(size) {
  const data = await sharp(LOGO).resize(size, size).png().toBuffer();
  return { image: data, width: size, height: size };
}

// The site card, also the fallback for a profile whose card fails to draw.
export async function renderSiteCard() {
  return renderCard([
    await logoImage(96),
    { gap: 18 },
    { text: 'رفيق الشهادة السودانية', font: 'medium', size: 30, color: MUTED },
    { gap: 2 },
    { text: 'بَشير', font: 'naskh', size: 96 },
    { gap: 10 },
    { rule: true },
    { gap: 18 },
    { text: 'المنهج كما يجب أن يكون،\nواضح وبدون إنترنت.', font: 'medium', size: 28 },
  ]);
}

// Plain art with no text: the last resort if text rendering is unavailable.
export async function renderBareCard() {
  return sharp(await artBackground()).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

export function imageResponse(buffer, { maxAge = 86400 } = {}) {
  return new Response(buffer, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 7}`,
    },
  });
}
