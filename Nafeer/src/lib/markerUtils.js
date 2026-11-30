// ─── markerUtils ──────────────────────────────────────────────────────────────
// Shared helpers for the interactive media / marker system.

/**
 * Generate a short prefixed ID for a marker.
 * @param {string} prefix — e.g. 'mk'
 */
export function randomId(prefix = 'mk') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Clamp a normalised coordinate to [0, 1].
 */
export function clampNorm(v) {
  return Math.min(1, Math.max(0, v));
}

/**
 * Convert a normalised (0–1) coordinate pair to a percentage string for CSS.
 * @returns {{ left: string, top: string }}
 */
export function normToPercent(x, y) {
  return {
    left: `${(x * 100).toFixed(2)}%`,
    top:  `${(y * 100).toFixed(2)}%`,
  };
}

// ─── Marker kinds ─────────────────────────────────────────────────────────────
// A marker is a point (no `kind`, as every marker stored before areas) or an
// area that highlights a region (docs/question-markers.md §7):
//
//   point   { id, x, y, label, description }
//   area    { id, kind: 'area', shape: 'ellipse' | 'rect', x, y, w, h, … }
//           { id, kind: 'area', shape: 'lasso', points: [{ x, y }, …], x, y, … }
//
// Everything is a fraction of the image's width and height from its top-left.
// (x, y) is always the ANCHOR: the point, an ellipse or rect's centre, a
// lasso's label point inside it. An app that doesn't know areas draws a pin
// there, and that pin is still true (docs/contract.md, INTERACTIVE_IMAGE).

export const AREA_SHAPES = ['ellipse', 'rect', 'lasso'];

export const AREA_LIMITS = {
  minSize:   0.02,  // smallest w or h of an ellipse or rect
  lassoMin:  3,     // fewest points a lasso can have
  lassoMax:  64,    // most points stored; more are thinned
  lassoDraw: 48,    // what the editor smooths a drawn stroke to
};

/** 'point' for a marker with no kind; otherwise its kind, known or not. */
export function markerKind(m) {
  return m?.kind ?? 'point';
}

export const isArea = (m) => m?.kind === 'area' && AREA_SHAPES.includes(m.shape);

/** Rounded to 4 decimals: 0.01% of the image, and short in stored JSON. */
export const round4 = (v) => Math.round(v * 1e4) / 1e4;

const AREA_FIELDS = ['kind', 'shape', 'w', 'h', 'points'];

/** An area that can't be drawn keeps its id, place and words as a point. */
function asPoint(m) {
  const out = { ...m };
  for (const k of AREA_FIELDS) delete out[k];
  return out;
}

// ── Lasso geometry ───────────────────────────────────────────────────────────

/** Signed area (shoelace); its sign is the winding. */
function signedArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
  }
  return a / 2;
}

/** Even-odd test: is p inside the closed outline? */
export function pointInPolygon(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Where a lasso's label goes: its centroid when that falls inside it, else
 * the middle of the widest span across the outline at the centroid's height
 * (a crescent's centroid sits in its hollow).
 */
export function lassoLabelPoint(pts) {
  const a = signedArea(pts);
  let c;
  if (Math.abs(a) < 1e-9) {
    c = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  } else {
    let cx = 0, cy = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
      cx += (pts[j].x + pts[i].x) * f;
      cy += (pts[j].y + pts[i].y) * f;
    }
    c = { x: cx / (6 * a), y: cy / (6 * a) };
  }
  if (pointInPolygon(c, pts)) return c;

  const xs = [];
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const p = pts[i], q = pts[j];
    if ((p.y > c.y) !== (q.y > c.y)) xs.push(p.x + ((c.y - p.y) * (q.x - p.x)) / (q.y - p.y));
  }
  xs.sort((m, n) => m - n);
  let best = null;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  }
  return best ? { x: (best[0] + best[1]) / 2, y: c.y } : pts[0];
}

/** Every n-th point so at most `max` remain, the first always kept. */
function thin(pts, max) {
  if (pts.length <= max) return pts;
  const step = pts.length / max;
  return Array.from({ length: max }, (_, i) => pts[Math.floor(i * step)]);
}

function distToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  let maxD = 0, idx = 0;
  const last = pts.length - 1;
  for (let i = 1; i < last; i++) {
    const d = distToSegment(pts[i], pts[0], pts[last]);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD <= eps) return [pts[0], pts[last]];
  return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
}

/**
 * A drawn lasso stroke (normalised points, in drawing order) smoothed to at
 * most `max` points, dropping wobble smaller than 0.2% of the image first.
 * The outline is closed implicitly; the closing point isn't repeated.
 */
export function simplifyStroke(stroke, max = AREA_LIMITS.lassoDraw) {
  let pts = (stroke || []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (pts.length < 3) return pts;
  // Close it so the first and last stay fixed ends of one open run.
  let eps = 0.002;
  let out = rdp([...pts, pts[0]], eps).slice(0, -1);
  while (out.length > max) {
    eps *= 1.5;
    out = rdp([...pts, pts[0]], eps).slice(0, -1);
  }
  return out;
}

// ── Areas ────────────────────────────────────────────────────────────────────

function sanitiseArea(m) {
  if (m.shape === 'ellipse' || m.shape === 'rect') {
    if (!Number.isFinite(m.w) || !Number.isFinite(m.h)) return asPoint(m);
    const w = round4(Math.min(1, m.w)), h = round4(Math.min(1, m.h));
    if (w < AREA_LIMITS.minSize || h < AREA_LIMITS.minSize) return asPoint(m);
    const rest = { ...m };
    delete rest.points;
    return {
      ...rest, w, h,
      // The centre is held so the whole box stays on the picture.
      x: round4(Math.min(1 - w / 2, Math.max(w / 2, m.x))),
      y: round4(Math.min(1 - h / 2, Math.max(h / 2, m.y))),
    };
  }

  if (m.shape === 'lasso') {
    let pts = (Array.isArray(m.points) ? m.points : [])
      .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      .map((p) => ({ x: round4(clampNorm(p.x)), y: round4(clampNorm(p.y)) }))
      .filter((p, i, all) => i === 0 || p.x !== all[i - 1].x || p.y !== all[i - 1].y);
    if (pts.length > 1 && pts[0].x === pts.at(-1).x && pts[0].y === pts.at(-1).y) pts = pts.slice(0, -1);
    pts = thin(pts, AREA_LIMITS.lassoMax);
    if (pts.length < AREA_LIMITS.lassoMin || Math.abs(signedArea(pts)) < 1e-6) return asPoint(m);
    const anchor = lassoLabelPoint(pts);
    const rest = { ...m };
    delete rest.w;
    delete rest.h;
    return { ...rest, points: pts, x: round4(anchor.x), y: round4(anchor.y) };
  }

  return asPoint(m);
}

/**
 * Is p (normalised) inside this area? false for a point. Ellipse and rect
 * work in the image's own fractions, so they need no aspect.
 */
export function areaContains(m, p) {
  if (!isArea(m) || !p) return false;
  if (m.shape === 'ellipse') {
    const dx = (p.x - m.x) / (m.w / 2), dy = (p.y - m.y) / (m.h / 2);
    return dx * dx + dy * dy <= 1;
  }
  if (m.shape === 'rect') return Math.abs(p.x - m.x) <= m.w / 2 && Math.abs(p.y - m.y) <= m.h / 2;
  return pointInPolygon(p, m.points);
}

/** The box around a marker: a point's is just itself. */
export function markerBounds(m) {
  if (isArea(m) && m.shape !== 'lasso') {
    return { left: m.x - m.w / 2, top: m.y - m.h / 2, right: m.x + m.w / 2, bottom: m.y + m.h / 2 };
  }
  if (isArea(m)) {
    const xs = m.points.map((p) => p.x), ys = m.points.map((p) => p.y);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }
  return { left: m.x, top: m.y, right: m.x, bottom: m.y };
}

/**
 * The marker shifted by (dx, dy), held so all of it stays on the picture.
 * Works for every kind: a point or an area moves whole. Its callout stays
 * where it is (the author put it there) unless the move makes it invalid.
 */
export function moveMarker(m, dx, dy) {
  const b = markerBounds(m);
  const ddx = Math.min(1 - b.right, Math.max(-b.left, dx));
  const ddy = Math.min(1 - b.bottom, Math.max(-b.top, dy));
  if (!isArea(m)) return keepValidCallout({ ...m, x: clampNorm(m.x + ddx), y: clampNorm(m.y + ddy) });
  const out = { ...m, x: round4(m.x + ddx), y: round4(m.y + ddy) };
  if (m.shape === 'lasso') out.points = m.points.map((p) => ({ x: round4(p.x + ddx), y: round4(p.y + ddy) }));
  return keepValidCallout(out);
}

/**
 * The area fitted to a new box { left, top, right, bottom } (corners in any
 * order), clamped to the picture and at least AREA_LIMITS.minSize each way.
 * A lasso is stretched to it; a point is returned as it is. A callout the
 * new outline covers is dropped, as in moveMarker.
 */
export function resizeArea(m, box) {
  if (!isArea(m)) return m;
  const min = AREA_LIMITS.minSize;
  let left = clampNorm(Math.min(box.left, box.right)), right = clampNorm(Math.max(box.left, box.right));
  let top = clampNorm(Math.min(box.top, box.bottom)), bottom = clampNorm(Math.max(box.top, box.bottom));
  if (right - left < min) { if (left + min <= 1) right = left + min; else left = right - min; }
  if (bottom - top < min) { if (top + min <= 1) bottom = top + min; else top = bottom - min; }

  if (m.shape !== 'lasso') {
    return keepValidCallout({ ...m, x: round4((left + right) / 2), y: round4((top + bottom) / 2), w: round4(right - left), h: round4(bottom - top) });
  }
  const b = markerBounds(m);
  const sx = (right - left) / (b.right - b.left || 1), sy = (bottom - top) / (b.bottom - b.top || 1);
  const points = m.points.map((p) => ({ x: round4(left + (p.x - b.left) * sx), y: round4(top + (p.y - b.top) * sy) }));
  const anchor = lassoLabelPoint(points);
  return keepValidCallout({ ...m, points, x: round4(anchor.x), y: round4(anchor.y) });
}

// ── Callouts and colours (docs/question-markers.md §8) ───────────────────────
// A marker may put its number beside it, with a line to it:
//   callout { x, y }  where the number (an area: its chip) is drawn, 0–1 like
//                     x, y. The line runs to the point, or to where it first
//                     meets an area's outline; a small dot sits there.
// An area may have a colour: one of AREA_COLORS, by name. Amber, the
// default, is stored by leaving `color` out.

export const CALLOUT_LIMITS = {
  minGap:     0.03,  // closer than this to the anchor (in x and in y): no line to see
  defaultGap: 0.12,  // how far the editor first puts a number
};

export const AREA_COLORS = ['amber', 'red', 'green', 'blue', 'purple', 'teal', 'brown', 'gray'];
export const DEFAULT_AREA_COLOR = 'amber';

/** An area's colour name: its own when known, else amber. */
export const areaColor = (m) => (AREA_COLORS.includes(m?.color) ? m.color : DEFAULT_AREA_COLOR);

/** Can marker m have its number at c? On the picture, off its anchor, outside its area. */
export function calloutValid(m, c) {
  if (!m || !c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return false;
  if (c.x < 0 || c.x > 1 || c.y < 0 || c.y > 1) return false;
  const near = Math.abs(c.x - m.x) < CALLOUT_LIMITS.minGap && Math.abs(c.y - m.y) < CALLOUT_LIMITS.minGap;
  return !near && !(isArea(m) && areaContains(m, c));
}

/**
 * The marker with its number at c (clamped, rounded) when that is valid;
 * otherwise without a callout. c = null removes it.
 */
export function placeCallout(m, c) {
  const out = { ...m };
  delete out.callout;
  if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return out;
  const callout = { x: round4(clampNorm(c.x)), y: round4(clampNorm(c.y)) };
  return calloutValid(out, callout) ? { ...out, callout } : out;
}

function keepValidCallout(m) {
  return m.callout && !calloutValid(m, m.callout) ? placeCallout(m, null) : m;
}

/**
 * Where the line from c ends on marker m: the point itself, or where the
 * straight line from c to an area's anchor first meets its outline. A
 * straight line stays straight when the picture is stretched, so this works
 * in the 0–1 fractions directly.
 */
export function calloutLineEnd(m, c) {
  const a = { x: m.x, y: m.y };
  if (!isArea(m) || !c) return a;
  const dx = a.x - c.x, dy = a.y - c.y;
  let t = null;
  if (m.shape === 'ellipse') {
    const rx = m.w / 2, ry = m.h / 2;
    const ux = (c.x - m.x) / rx, uy = (c.y - m.y) / ry, vx = dx / rx, vy = dy / ry;
    const A = vx * vx + vy * vy, B = 2 * (ux * vx + uy * vy), C = ux * ux + uy * uy - 1;
    const disc = B * B - 4 * A * C;
    if (A > 0 && disc >= 0) {
      const r = (-B - Math.sqrt(disc)) / (2 * A);
      if (r >= 0 && r <= 1) t = r;
    }
  } else if (m.shape === 'rect') {
    // How far along c → anchor the line enters the box on one axis.
    const enter = (c0, d, lo, hi) => (c0 < lo ? (lo - c0) / d : c0 > hi ? (hi - c0) / d : 0);
    const r = Math.max(
      dx ? enter(c.x, dx, m.x - m.w / 2, m.x + m.w / 2) : 0,
      dy ? enter(c.y, dy, m.y - m.h / 2, m.y + m.h / 2) : 0,
    );
    if (r >= 0 && r <= 1) t = r;
  } else {
    const pts = m.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const p = pts[j], ex = pts[i].x - p.x, ey = pts[i].y - p.y;
      const den = dx * ey - dy * ex;
      if (!den) continue;
      const r = ((p.x - c.x) * ey - (p.y - c.y) * ex) / den;   // along c → anchor
      const s = ((p.x - c.x) * dy - (p.y - c.y) * dx) / den;   // along the edge
      if (r >= 0 && r <= 1 && s >= 0 && s <= 1 && (t === null || r < t)) t = r;
    }
  }
  return t === null ? a : { x: c.x + t * dx, y: c.y + t * dy };
}

// Toward each picture edge, the one nearest the anchor first.
function edgeDirections(m) {
  return [
    { x: -1, y: 0, d: m.x }, { x: 1, y: 0, d: 1 - m.x },
    { x: 0, y: -1, d: m.y }, { x: 0, y: 1, d: 1 - m.y },
  ].sort((p, q) => p.d - q.d);
}

// Where the marker's outline faces direction dir (a point: the point).
const outlineToward = (m, dir) => calloutLineEnd(m, { x: m.x + dir.x * 3, y: m.y + dir.y * 3 });

/**
 * Where the editor's "drag to make a line" handle sits: on the marker's
 * outline facing the picture edge nearest its anchor (a point: the point),
 * with that direction as `dir`.
 */
export function calloutHandle(m) {
  const dir = edgeDirections(m)[0];
  return { ...outlineToward(m, dir), dir: { x: dir.x, y: dir.y } };
}

/**
 * Where the editor first puts a marker's number: CALLOUT_LIMITS.defaultGap
 * beyond the marker (a point: from it; an area: from its outline), toward
 * the picture edge nearest the anchor, kept on the picture. When that edge
 * leaves no room, the next is tried; null when none does.
 */
export function defaultCallout(m) {
  const gap = CALLOUT_LIMITS.defaultGap;
  for (const dir of edgeDirections(m)) {
    const from = outlineToward(m, dir);
    const c = { x: round4(clampNorm(from.x + dir.x * gap)), y: round4(clampNorm(from.y + dir.y * gap)) };
    if (calloutValid(m, c)) return c;
  }
  return null;
}

/** The callout and colour checks, on a point or an area. */
function sanitiseExtras(m) {
  let out = m;
  if ('color' in out && (!isArea(out) || !AREA_COLORS.includes(out.color) || out.color === DEFAULT_AREA_COLOR)) {
    out = { ...out };
    delete out.color;
  }
  return 'callout' in out ? placeCallout(out, out.callout) : out;
}

/**
 * Validate that a markers array is well-formed.
 * Drops any item missing id/x/y; clamps x/y and defaults label/description.
 * Any other field on a marker is kept as it is — the editor runs this on every
 * edit, so a field it doesn't know (a question's answer, say) must survive.
 *
 * Areas are checked here too: an area that can't be drawn (too small, too few
 * points, a shape it doesn't know) becomes a point with the same id, anchor
 * and words, so an author's label is never lost. A `kind` it doesn't know is
 * left as it is.
 *
 * Callouts and colours (docs/question-markers.md §8): a callout without
 * finite x and y, too close to the anchor or inside its area is dropped;
 * otherwise it is clamped and rounded. A colour is kept only on an area and
 * only when it is a known name other than amber (the default, stored by
 * leaving it out).
 *
 * Anchor: (x, y) is where the pin's dot is centred, as a fraction of the
 * image's width and height from its top-left. Every renderer draws it so
 * (components/media/MarkerPin.jsx).
 *
 * @param {any[]} raw
 * @returns {Array<{ id: string, x: number, y: number, label: string, description: string, [k: string]: any }>}
 */
export function sanitiseMarkers(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m.id === 'string' && Number.isFinite(m.x) && Number.isFinite(m.y))
    .map((m) => {
      const base = {
        ...m,
        x:           clampNorm(m.x),
        y:           clampNorm(m.y),
        label:       typeof m.label       === 'string' ? m.label       : '',
        description: typeof m.description === 'string' ? m.description : '',
      };
      const shaped = m.kind === 'area' ? sanitiseArea(base) : base;
      return shaped.kind === undefined || isArea(shaped) ? sanitiseExtras(shaped) : shaped;
    });
}