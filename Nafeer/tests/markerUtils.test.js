import { describe, it, expect } from 'vitest';
import {
  sanitiseMarkers, clampNorm, markerKind, isArea, areaContains, markerBounds,
  lassoLabelPoint, pointInPolygon, simplifyStroke, AREA_LIMITS, moveMarker, resizeArea,
  AREA_COLORS, areaColor, calloutValid, placeCallout, calloutLineEnd, calloutHandle, defaultCallout,
} from '@/lib/markerUtils';

const square = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.6 }, { x: 0.2, y: 0.6 }];

describe('sanitiseMarkers — points stay as they were', () => {
  it('leaves a stored point exactly as it is', () => {
    const point = { id: 'mk_1', x: 0.123456789, y: 0.5, label: 'النواة', description: 'شرح' };
    expect(sanitiseMarkers([point])).toEqual([point]);
    expect(markerKind(point)).toBe('point');
    expect(isArea(point)).toBe(false);
  });
});

describe('sanitiseMarkers — ellipse and rect areas', () => {
  it('keeps a valid area, rounded to 4 decimals', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'ellipse', x: 0.512345, y: 0.4, w: 0.2000004, h: 0.3, label: 'النواة' }]);
    expect(m).toEqual({ id: 'a', kind: 'area', shape: 'ellipse', x: 0.5123, y: 0.4, w: 0.2, h: 0.3, label: 'النواة', description: '' });
    expect(isArea(m)).toBe(true);
  });

  it('holds the centre so the whole box stays on the picture', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'rect', x: 0.98, y: 0.01, w: 0.2, h: 0.1 }]);
    expect(m.x).toBe(0.9);
    expect(m.y).toBe(0.05);
  });

  it('caps a box at the picture', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 3, h: 1.4 }]);
    expect(m).toMatchObject({ x: 0.5, y: 0.5, w: 1, h: 1 });
  });

  it('turns a box too small to see, or with no size, into a point that keeps its words', () => {
    const out = sanitiseMarkers([
      { id: 'a', kind: 'area', shape: 'ellipse', x: 0.3, y: 0.3, w: 0.01, h: 0.2, label: 'أ', answer: 'x' },
      { id: 'b', kind: 'area', shape: 'rect', x: 0.4, y: 0.4, label: 'ب' },
    ]);
    expect(out).toEqual([
      { id: 'a', x: 0.3, y: 0.3, label: 'أ', description: '', answer: 'x' },
      { id: 'b', x: 0.4, y: 0.4, label: 'ب', description: '' },
    ]);
  });

  it('drops lasso points from an ellipse', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'ellipse', x: 0.5, y: 0.5, w: 0.2, h: 0.2, points: square }]);
    expect(m.points).toBeUndefined();
  });
});

describe('sanitiseMarkers — lasso areas', () => {
  it('keeps the outline and puts the anchor inside it', () => {
    const [m] = sanitiseMarkers([{ id: 'l', kind: 'area', shape: 'lasso', x: 0, y: 0, w: 0.5, h: 0.5, points: square }]);
    expect(m.points).toEqual(square);
    expect(m.x).toBeCloseTo(0.4);
    expect(m.y).toBeCloseTo(0.4);
    expect(m.w).toBeUndefined();
    expect(m.h).toBeUndefined();
  });

  it('clamps, rounds, drops bad and repeated points and an explicit closing point', () => {
    const [m] = sanitiseMarkers([{ id: 'l', kind: 'area', shape: 'lasso', x: 0.5, y: 0.5, points: [
      { x: -0.1, y: 0.2 }, { x: -0.1, y: 0.2 }, { x: 0.6, y: 0.200001 }, null, { x: NaN, y: 1 },
      { x: 0.6, y: 1.5 }, { x: 0, y: 0.2 },
    ] }]);
    expect(m.points).toEqual([{ x: 0, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 1 }]);
  });

  it('thins an outline with too many points', () => {
    const many = Array.from({ length: 200 }, (_, i) => {
      const t = (i / 200) * 2 * Math.PI;
      return { x: 0.5 + 0.3 * Math.cos(t), y: 0.5 + 0.3 * Math.sin(t) };
    });
    const [m] = sanitiseMarkers([{ id: 'l', kind: 'area', shape: 'lasso', x: 0.5, y: 0.5, points: many }]);
    expect(m.points.length).toBe(AREA_LIMITS.lassoMax);
    expect(m.x).toBeCloseTo(0.5, 2);
  });

  it('turns a lasso with under 3 points, or no area, into a point', () => {
    const out = sanitiseMarkers([
      { id: 'a', kind: 'area', shape: 'lasso', x: 0.2, y: 0.2, points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.3 }], label: 'أ' },
      { id: 'b', kind: 'area', shape: 'lasso', x: 0.2, y: 0.2, points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }, { x: 0.3, y: 0.3 }] },
      { id: 'c', kind: 'area', shape: 'lasso', x: 0.2, y: 0.2, points: 'nope' },
    ]);
    expect(out.map((m) => m.kind)).toEqual([undefined, undefined, undefined]);
    expect(out[0]).toEqual({ id: 'a', x: 0.2, y: 0.2, label: 'أ', description: '' });
  });
});

describe('sanitiseMarkers — kinds and shapes it does not know', () => {
  it('turns an area of an unknown shape into a point', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'star', x: 0.5, y: 0.5, w: 0.2, h: 0.2, label: 'x' }]);
    expect(m).toEqual({ id: 'a', x: 0.5, y: 0.5, label: 'x', description: '' });
  });

  it('leaves a kind from a newer editor alone', () => {
    const later = { id: 'z', kind: 'arrow', x: 0.5, y: 0.5, tail: { x: 0.9, y: 0.1 }, label: '', description: '' };
    expect(sanitiseMarkers([later])).toEqual([later]);
    expect(markerKind(later)).toBe('arrow');
    expect(isArea(later)).toBe(false);
  });

  it('is stable: sanitising twice changes nothing', () => {
    const once = sanitiseMarkers([
      { id: 'a', kind: 'area', shape: 'rect', x: 0.99, y: 0.5, w: 0.33333, h: 0.2 },
      { id: 'b', kind: 'area', shape: 'lasso', x: 0, y: 0, points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.12 }, { x: 0.3, y: 0.6 }] },
      { id: 'c', x: 0.2, y: 0.2 },
    ]);
    expect(sanitiseMarkers(once)).toEqual(once);
  });
});

describe('area geometry', () => {
  const ellipse = { id: 'e', kind: 'area', shape: 'ellipse', x: 0.5, y: 0.5, w: 0.4, h: 0.2 };
  const rect = { id: 'r', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 0.4, h: 0.2 };
  const lasso = { id: 'l', kind: 'area', shape: 'lasso', x: 0.4, y: 0.4, points: square };

  it('hit-tests each shape', () => {
    expect(areaContains(ellipse, { x: 0.69, y: 0.5 })).toBe(true);
    expect(areaContains(ellipse, { x: 0.69, y: 0.59 })).toBe(false);   // inside the box, outside the curve
    expect(areaContains(rect, { x: 0.69, y: 0.59 })).toBe(true);
    expect(areaContains(rect, { x: 0.71, y: 0.5 })).toBe(false);
    expect(areaContains(lasso, { x: 0.3, y: 0.5 })).toBe(true);
    expect(areaContains(lasso, { x: 0.7, y: 0.5 })).toBe(false);
    expect(areaContains({ id: 'p', x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 })).toBe(false);
  });

  it('gives each kind its box', () => {
    expect(markerBounds(rect)).toEqual({ left: 0.3, top: 0.4, right: 0.7, bottom: 0.6 });
    expect(markerBounds(lasso)).toEqual({ left: 0.2, top: 0.2, right: 0.6, bottom: 0.6 });
    expect(markerBounds({ id: 'p', x: 0.1, y: 0.2 })).toEqual({ left: 0.1, top: 0.2, right: 0.1, bottom: 0.2 });
  });

  it('puts a crescent’s label inside it, not in its hollow', () => {
    // A "C": its centroid falls in the opening.
    const c = [
      { x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.3 }, { x: 0.3, y: 0.3 },
      { x: 0.3, y: 0.7 }, { x: 0.8, y: 0.7 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 },
    ];
    const p = lassoLabelPoint(c);
    expect(pointInPolygon(p, c)).toBe(true);
  });
});

describe('moveMarker / resizeArea', () => {
  const rect = { id: 'r', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 0.4, h: 0.2 };
  const lasso = { id: 'l', kind: 'area', shape: 'lasso', x: 0.4, y: 0.4, points: square };

  it('moves a point and an area whole, kept on the picture', () => {
    expect(moveMarker({ id: 'p', x: 0.9, y: 0.5 }, 0.3, -0.1)).toEqual({ id: 'p', x: 1, y: 0.4 });
    expect(moveMarker(rect, 0.5, 0)).toMatchObject({ x: 0.8, y: 0.5 });   // right edge stops at 1
    const moved = moveMarker(lasso, -0.5, 0.1);
    expect(moved.points[0]).toEqual({ x: 0, y: 0.3 });
    expect(moved.x).toBeCloseTo(0.2);
  });

  it('fits a box, in any corner order, with a minimum size', () => {
    expect(resizeArea(rect, { left: 0.6, top: 0.5, right: 0.2, bottom: 0.1 })).toMatchObject({ x: 0.4, y: 0.3, w: 0.4, h: 0.4 });
    expect(resizeArea(rect, { left: 0.5, top: 0.5, right: 0.5, bottom: 0.5 })).toMatchObject({ w: AREA_LIMITS.minSize, h: AREA_LIMITS.minSize });
  });

  it('stretches a lasso to the box and moves its label point with it', () => {
    const out = resizeArea(lasso, { left: 0, top: 0, right: 0.8, bottom: 0.4 });
    expect(markerBounds(out)).toEqual({ left: 0, top: 0, right: 0.8, bottom: 0.4 });
    expect(out.x).toBeCloseTo(0.4);
    expect(out.y).toBeCloseTo(0.2);
  });

  it('leaves a point alone', () => {
    const p = { id: 'p', x: 0.1, y: 0.1 };
    expect(resizeArea(p, { left: 0, top: 0, right: 1, bottom: 1 })).toBe(p);
  });
});

describe('simplifyStroke', () => {
  it('smooths a drawn stroke to the editor’s limit and keeps its shape', () => {
    const stroke = Array.from({ length: 400 }, (_, i) => {
      const t = (i / 400) * 2 * Math.PI;
      const wobble = (i % 2 ? 1 : -1) * 0.0005;
      return { x: 0.5 + (0.3 + wobble) * Math.cos(t), y: 0.5 + (0.2 + wobble) * Math.sin(t) };
    });
    const out = simplifyStroke(stroke);
    expect(out.length).toBeLessThanOrEqual(AREA_LIMITS.lassoDraw);
    expect(out.length).toBeGreaterThanOrEqual(AREA_LIMITS.lassoMin);
    expect(out[0]).toEqual(stroke[0]);
    for (const p of out) expect(Math.abs(((p.x - 0.5) / 0.3) ** 2 + ((p.y - 0.5) / 0.2) ** 2 - 1)).toBeLessThan(0.02);
  });

  it('keeps a short stroke as it is and ignores bad points', () => {
    expect(simplifyStroke([{ x: 0.1, y: 0.1 }, null, { x: 0.2, y: 0.2 }])).toEqual([{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }]);
    expect(simplifyStroke(undefined)).toEqual([]);
  });
});

describe('sanitiseMarkers', () => {
  it('keeps fields it does not know', () => {
    const [m] = sanitiseMarkers([{ id: 'mk_1', x: 0.2, y: 0.4, label: 'النواة', answer: 'a', kind: 'question' }]);
    expect(m).toEqual({ id: 'mk_1', x: 0.2, y: 0.4, label: 'النواة', description: '', answer: 'a', kind: 'question' });
  });

  it('clamps positions and drops malformed markers', () => {
    const out = sanitiseMarkers([
      { id: 'a', x: -0.5, y: 1.7 },
      { id: 'b', x: NaN, y: 0.5 },
      { x: 0.1, y: 0.1 },
      null,
    ]);
    expect(out).toEqual([{ id: 'a', x: 0, y: 1, label: '', description: '' }]);
  });

  it('is empty for anything but an array', () => {
    expect(sanitiseMarkers(undefined)).toEqual([]);
    expect(sanitiseMarkers('[]')).toEqual([]);
  });
});

describe('clampNorm', () => {
  it('holds a value inside [0, 1]', () => {
    expect(clampNorm(-1)).toBe(0);
    expect(clampNorm(0.3)).toBe(0.3);
    expect(clampNorm(2)).toBe(1);
  });
});

// ── K5: callouts and colours (docs/question-markers.md §8) ──────────────────

describe('sanitiseMarkers — callouts', () => {
  const point = { id: 'p', x: 0.5, y: 0.5, label: '', description: '' };
  const ellipse = { id: 'e', kind: 'area', shape: 'ellipse', x: 0.5, y: 0.5, w: 0.4, h: 0.2, label: '', description: '' };

  it('keeps a valid callout on a point and on an area, rounded', () => {
    const [p, e] = sanitiseMarkers([
      { ...point, callout: { x: 0.123456, y: 0.3 } },
      { ...ellipse, callout: { x: 0.9, y: 0.1 } },
    ]);
    expect(p.callout).toEqual({ x: 0.1235, y: 0.3 });
    expect(e.callout).toEqual({ x: 0.9, y: 0.1 });
  });

  it('leaves a marker without a callout exactly as it was', () => {
    expect(sanitiseMarkers([point])).toEqual([point]);
  });

  it('drops a callout without finite x and y', () => {
    const out = sanitiseMarkers([
      { ...point, callout: { x: 0.1 } },
      { ...point, id: 'q', callout: { x: NaN, y: 0.1 } },
      { ...point, id: 'r', callout: 'left' },
      { ...point, id: 's', callout: null },
    ]);
    for (const m of out) expect(m).not.toHaveProperty('callout');
  });

  it('clamps a callout to the picture', () => {
    const [m] = sanitiseMarkers([{ ...point, callout: { x: -0.4, y: 1.7 } }]);
    expect(m.callout).toEqual({ x: 0, y: 1 });
  });

  it('keeps only its x and y', () => {
    const [m] = sanitiseMarkers([{ ...point, callout: { x: 0.1, y: 0.1, side: 'left' } }]);
    expect(m.callout).toEqual({ x: 0.1, y: 0.1 });
  });

  it('drops a callout closer than 0.03 to the anchor in both x and y', () => {
    const [near, farX, farY] = sanitiseMarkers([
      { ...point, callout: { x: 0.52, y: 0.48 } },
      { ...point, id: 'q', callout: { x: 0.55, y: 0.5 } },
      { ...point, id: 'r', callout: { x: 0.5, y: 0.45 } },
    ]);
    expect(near).not.toHaveProperty('callout');
    expect(farX.callout).toEqual({ x: 0.55, y: 0.5 });
    expect(farY.callout).toEqual({ x: 0.5, y: 0.45 });
  });

  it('drops a callout inside its area, for every shape', () => {
    const out = sanitiseMarkers([
      { ...ellipse, callout: { x: 0.65, y: 0.5 } },
      { id: 'r', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 0.4, h: 0.2, callout: { x: 0.69, y: 0.59 } },
      { id: 'l', kind: 'area', shape: 'lasso', x: 0, y: 0, points: square, callout: { x: 0.25, y: 0.25 } },
    ]);
    for (const m of out) expect(m).not.toHaveProperty('callout');
    // Inside the ellipse's box but outside the curve: fine.
    const [corner] = sanitiseMarkers([{ ...ellipse, callout: { x: 0.69, y: 0.59 } }]);
    expect(corner.callout).toEqual({ x: 0.69, y: 0.59 });
  });

  it('checks a lasso callout against the recomputed anchor and outline', () => {
    const [m] = sanitiseMarkers([{ id: 'l', kind: 'area', shape: 'lasso', x: 0.9, y: 0.9, points: square, callout: { x: 0.9, y: 0.9 } }]);
    expect(m.callout).toEqual({ x: 0.9, y: 0.9 });
  });

  it('checks the callout of an area that became a point as a point', () => {
    const [m] = sanitiseMarkers([{ id: 'a', kind: 'area', shape: 'rect', x: 0.3, y: 0.3, w: 0.01, h: 0.2, callout: { x: 0.3, y: 0.35 } }]);
    expect(m.kind).toBeUndefined();
    expect(m.callout).toEqual({ x: 0.3, y: 0.35 });
  });

  it('leaves the callout and colour of a kind it does not know alone', () => {
    const later = { id: 'z', kind: 'arrow', x: 0.5, y: 0.5, callout: { x: 0.5, y: 0.5 }, color: 'pink', label: '', description: '' };
    expect(sanitiseMarkers([later])).toEqual([later]);
  });
});

describe('sanitiseMarkers — area colours', () => {
  const rect = { id: 'r', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 0.2, h: 0.2, label: '', description: '' };

  it('keeps every named colour but amber on an area', () => {
    for (const color of AREA_COLORS.filter((c) => c !== 'amber')) {
      expect(sanitiseMarkers([{ ...rect, color }])[0].color).toBe(color);
    }
  });

  it('stores amber, the default, by leaving it out', () => {
    expect(sanitiseMarkers([{ ...rect, color: 'amber' }])[0]).toEqual(rect);
    expect(areaColor(rect)).toBe('amber');
  });

  it('drops an unknown colour, a hex value and a point’s colour', () => {
    const out = sanitiseMarkers([
      { ...rect, color: 'pink' },
      { ...rect, id: 's', color: '#ff0000' },
      { id: 'p', x: 0.1, y: 0.1, color: 'red' },
      { id: 'a', kind: 'area', shape: 'rect', x: 0.3, y: 0.3, w: 0.01, h: 0.2, color: 'red' },  // became a point
    ]);
    for (const m of out) expect(m).not.toHaveProperty('color');
    expect(areaColor({ ...rect, color: 'pink' })).toBe('amber');
  });

  it('is stable with callouts and colours: sanitising twice changes nothing', () => {
    const once = sanitiseMarkers([
      { id: 'a', x: 0.123456, y: 0.5, callout: { x: 0.0000001, y: 0.333333 } },
      { id: 'b', kind: 'area', shape: 'lasso', x: 0, y: 0, color: 'teal', points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.12 }, { x: 0.3, y: 0.6 }], callout: { x: 0.9, y: 0.9 } },
      { id: 'c', kind: 'area', shape: 'ellipse', x: 0.99, y: 0.5, w: 0.33333, h: 0.2, color: 'amber', callout: { x: 0.2, y: 0.5 } },
    ]);
    expect(once[0].callout).toBeDefined();
    expect(once[1]).toMatchObject({ color: 'teal', callout: { x: 0.9, y: 0.9 } });
    expect(sanitiseMarkers(once)).toEqual(once);
  });
});

describe('callout helpers', () => {
  const point = { id: 'p', x: 0.2, y: 0.4 };
  const ellipse = { id: 'e', kind: 'area', shape: 'ellipse', x: 0.5, y: 0.5, w: 0.4, h: 0.2 };
  const rect = { id: 'r', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 0.4, h: 0.2 };
  const lasso = { id: 'l', kind: 'area', shape: 'lasso', x: 0.4, y: 0.4, points: square };

  it('ends a point’s line on the point', () => {
    expect(calloutLineEnd(point, { x: 0.05, y: 0.4 })).toEqual({ x: 0.2, y: 0.4 });
  });

  it('ends an area’s line where it first meets the outline', () => {
    const e = calloutLineEnd(ellipse, { x: 0.9, y: 0.5 });
    expect(e.x).toBeCloseTo(0.7);
    expect(e.y).toBeCloseTo(0.5);
    const r = calloutLineEnd(rect, { x: 0.5, y: 0.1 });
    expect(r.x).toBeCloseTo(0.5);
    expect(r.y).toBeCloseTo(0.4);
    const corner = calloutLineEnd(rect, { x: 0.9, y: 0.9 });   // enters through the bottom side
    expect(corner.x).toBeCloseTo(0.6);
    expect(corner.y).toBeCloseTo(0.6);
    const l = calloutLineEnd(lasso, { x: 0.9, y: 0.4 });
    expect(l.x).toBeCloseTo(0.6);
    expect(l.y).toBeCloseTo(0.4);
  });

  it('puts a new number 0.12 away, toward the nearest edge, kept on the picture', () => {
    expect(defaultCallout(point)).toEqual({ x: 0.08, y: 0.4 });
    expect(defaultCallout({ id: 'q', x: 0.5, y: 0.95 })).toEqual({ x: 0.5, y: 1 });
    // A centred area: every edge is as near, so the first (left); 0.12 past its outline.
    const c = defaultCallout(ellipse);
    expect(c).toEqual({ x: 0.18, y: 0.5 });
    expect(calloutValid(ellipse, c)).toBe(true);
  });

  it('tries the next edge when the nearest leaves no room', () => {
    expect(defaultCallout({ id: 'q', x: 0.01, y: 0.3 })).toEqual({ x: 0.01, y: 0.18 });   // left is 0.01 away; then top
    const full = { id: 'f', kind: 'area', shape: 'rect', x: 0.5, y: 0.5, w: 1, h: 1 };
    expect(defaultCallout(full)).toBeNull();
  });

  it('places, moves and removes a callout through placeCallout', () => {
    expect(placeCallout(point, { x: 0.0512345, y: 0.4 }).callout).toEqual({ x: 0.0512, y: 0.4 });
    expect(placeCallout({ ...point, callout: { x: 0, y: 0 } }, { x: 0.21, y: 0.41 })).not.toHaveProperty('callout');
    expect(placeCallout({ ...point, callout: { x: 0, y: 0 } }, null)).toEqual(point);
  });

  it('keeps a callout where it is when its marker moves, unless it becomes invalid', () => {
    const p = { ...point, callout: { x: 0.05, y: 0.4 } };
    expect(moveMarker(p, 0.1, 0).callout).toEqual({ x: 0.05, y: 0.4 });
    expect(moveMarker(p, -0.14, 0)).not.toHaveProperty('callout');   // onto its number
    const r = { ...rect, callout: { x: 0.9, y: 0.5 } };
    expect(moveMarker(r, 0.1, 0).callout).toEqual({ x: 0.9, y: 0.5 });
    expect(moveMarker(r, 0.25, 0)).not.toHaveProperty('callout');    // the box now covers it
    expect(resizeArea(r, { left: 0.3, top: 0.4, right: 0.95, bottom: 0.6 })).not.toHaveProperty('callout');
    expect(resizeArea(r, { left: 0.3, top: 0.4, right: 0.8, bottom: 0.6 }).callout).toEqual({ x: 0.9, y: 0.5 });
  });

  it('sits the line handle on the outline facing the nearest edge', () => {
    expect(calloutHandle(point)).toMatchObject({ x: 0.2, y: 0.4, dir: { x: -1, y: 0 } });
    const h = calloutHandle({ ...rect, y: 0.3 });   // nearest edge: top
    expect(h.dir).toEqual({ x: 0, y: -1 });
    expect(h.x).toBeCloseTo(0.5);
    expect(h.y).toBeCloseTo(0.2);
  });
});
