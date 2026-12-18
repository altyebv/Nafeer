// ─── Share card content (docs/share-cards.md) ─────────────────────────────────
// What a card says and how it is laid out, kept free of the DOM so it can be
// tested. draw.js turns this into pixels.
//
// Lengths are in design units: the canvas boards were drawn at half size
// (540×960 and 960×540), and every card is exported at SCALE× that.

export const SCALE = 2;

export const FORMATS = {
  story: {
    id: 'story', labelAr: 'قصة', width: 540, height: 960,
    art: '/share/join-story.webp', ground: '#fc8f0f',
    column: 348,                       // the free band between the two hands
    avatar: 76, headline: 46, line: 19, name: 25, meta: 15,
    logo: { x: 36, y: 32, size: 40, text: 18 },
    url:  { inset: 36, bottom: 32, size: 15 },
  },
  wide: {
    id: 'wide', labelAr: 'عريضة', width: 960, height: 540,
    art: '/share/join-wide.webp', ground: '#fc8e13',
    column: 280,
    avatar: 64, headline: 40, line: 17, name: 22, meta: 14,
    logo: { x: 32, y: 28, size: 38, text: 17 },
    url:  { inset: 32, bottom: 26, size: 15 },
  },
};

export const SITE_LABEL = 'nafeer4sudan.site';

// The joining card. Every line is gender-neutral, so one text fits everyone.
export const JOIN = {
  headline: 'مدّيت إيدي.',
  lines: ['لطالب ما بعرفه،', 'عشان يقدر يغيّر العالم.'],
};

// Two initials, spaced so Arabic letters don't join into a word («س أ»).
// The article «ال» is skipped: «سارة القائدة» is «س ق», not «س ا».
export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (!parts.length) return 'م';
  return parts.map((w) => [...(w.length > 3 ? w.replace(/^ال/, '') : w)][0]).join(' ');
}

export function joinCardText({ name, subjectName }) {
  return {
    headline: JOIN.headline,
    lines: JOIN.lines,
    name: String(name || '').trim() || 'مساهم',
    meta: subjectName || '',
  };
}

export function fileName(username, format) {
  const safe = String(username || 'card').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-');
  return `basheer-${safe}-${format}.png`;
}

// The centre column, top to bottom, as [kind, height] pairs. Heights include
// the gaps, so the column can be centred before anything is drawn.
export function columnLayout(f, { hasMeta = true } = {}) {
  const lh = (size, ratio) => Math.round(size * ratio);
  const rows = [
    ['avatar',   f.avatar + 6],
    ['gap',      Math.round(f.avatar * 0.24)],
    ['headline', lh(f.headline, 1.4)],
    ['gap',      6],
    ['line',     lh(f.line, 1.7)],
    ['line',     lh(f.line, 1.7)],
    ['gap',      16],
    ['rule',     2],
    ['gap',      12],
    ['name',     lh(f.name, 1.5)],
  ];
  if (hasMeta) rows.push(['meta', lh(f.meta, 1.6)]);
  const total = rows.reduce((s, [, h]) => s + h, 0);
  return { rows, total, top: Math.round((f.height - total) / 2) };
}

// Shrinks a font size until `measure(size)` fits `max`, never below `min`.
export function fitSize(measure, size, max, min = Math.round(size * 0.6)) {
  let s = size;
  while (s > min && measure(s) > max) s -= 1;
  return s;
}
