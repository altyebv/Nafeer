// ─── Drawing a share card (browser only) ──────────────────────────────────────
// Paints a card onto a <canvas> and returns it as a PNG blob. Everything comes
// from this origin (the art, the logo, the page's own fonts) plus the
// contributor's photo from Supabase storage, which serves CORS headers.
// A photo that fails to load falls back to initials instead of failing the card.

import { FORMATS, SCALE, SITE_LABEL, columnLayout, fitSize, initials, joinCardText } from './content';

const INK   = '#2b1602';
const MUTED = '#4a2603';
const CREAM = '#fff1dc';
const RIM   = '#fff8ec';
const UI    = '"IBM Plex Sans Arabic", "Noto Naskh Arabic", sans-serif';
const NASKH = '"Noto Naskh Arabic", serif';

function loadImage(src, { cors = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image failed: ${src}`));
    img.src = src;
  });
}

// The page loads these faces from Google Fonts; a canvas only uses a face the
// document has already loaded, so ask for each weight with the text it draws.
async function loadFonts(text) {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  const sample = text.join(' ');
  await Promise.all([
    document.fonts.load(`700 40px ${UI}`, sample),
    document.fonts.load(`500 18px ${UI}`, sample),
    document.fonts.load(`600 15px ${UI}`, `${sample} ${SITE_LABEL}`),
    document.fonts.load(`700 24px ${NASKH}`, sample),
  ]).catch(() => {});
}

function drawCover(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

function drawAvatar(ctx, { cx, cy, size, photo, name }) {
  const r = size / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(140,60,0,0.25)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
  ctx.fillStyle = RIM;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (photo) {
    drawCover(ctx, photo, cx - r, cy - r, size, size);
  } else {
    ctx.fillStyle = CREAM;
    ctx.fillRect(cx - r, cy - r, size, size);
    ctx.fillStyle = INK;
    ctx.font = `700 ${Math.round(size * 0.32)}px ${UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(name), cx, cy + 1);
  }
  ctx.restore();
}

/**
 * @param {object} p
 * @param {'story'|'wide'} p.format
 * @param {string} p.name
 * @param {string} [p.subjectName]
 * @param {string} [p.avatarUrl]
 * @returns {Promise<Blob>}
 */
export async function drawJoinCard({ format = 'story', name, subjectName, avatarUrl }) {
  const f = FORMATS[format] || FORMATS.story;
  const text = joinCardText({ name, subjectName });

  const [art, logo, photo] = await Promise.all([
    loadImage(f.art),
    loadImage('/logo.png').catch(() => null),
    avatarUrl ? loadImage(avatarUrl, { cors: true }).catch(() => null) : null,
    loadFonts([text.headline, ...text.lines, text.name, text.meta, 'بشير']),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = f.width * SCALE;
  canvas.height = f.height * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = 'high';
  ctx.direction = 'rtl';

  ctx.fillStyle = f.ground;
  ctx.fillRect(0, 0, f.width, f.height);
  drawCover(ctx, art, 0, 0, f.width, f.height);

  // ── Centre column ──
  const cx = f.width / 2;
  const { rows, top } = columnLayout(f, { hasMeta: !!text.meta });
  let y = top;
  let lineIndex = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;

  for (const [kind, h] of rows) {
    const mid = y + h / 2;
    if (kind === 'avatar') {
      drawAvatar(ctx, { cx, cy: mid, size: f.avatar, photo, name: text.name });
    } else if (kind === 'headline') {
      ctx.font = `700 ${f.headline}px ${UI}`;
      ctx.fillText(text.headline, cx, mid);
    } else if (kind === 'line') {
      ctx.font = `500 ${f.line}px ${UI}`;
      ctx.fillText(text.lines[lineIndex++] || '', cx, mid);
    } else if (kind === 'rule') {
      ctx.fillRect(cx - 20, y, 40, 2);
    } else if (kind === 'name') {
      const size = fitSize((s) => { ctx.font = `700 ${s}px ${NASKH}`; return ctx.measureText(text.name).width; }, f.name, f.column);
      ctx.font = `700 ${size}px ${NASKH}`;
      ctx.fillText(text.name, cx, mid);
    } else if (kind === 'meta') {
      ctx.fillStyle = MUTED;
      ctx.font = `500 ${f.meta}px ${UI}`;
      ctx.fillText(text.meta, cx, mid);
      ctx.fillStyle = INK;
    }
    y += h;
  }

  // ── Corners: the mark top-left, the address bottom-right ──
  const L = f.logo;
  if (logo) ctx.drawImage(logo, L.x, L.y, L.size, L.size);
  ctx.font = `700 ${L.text}px ${UI}`;
  ctx.textAlign = 'left';
  ctx.fillText('بشير', L.x + (logo ? L.size + 10 : 0), L.y + L.size / 2);

  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 ${f.url.size}px ${UI}`;
  ctx.fillText(SITE_LABEL, f.width - f.url.inset, f.height - f.url.bottom);

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('export failed'))), 'image/png');
  });
}
