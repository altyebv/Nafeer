import { describe, it, expect } from 'vitest';
import {
  sanitiseMarkers, clampNorm, markerKind, isArea, areaContains, markerBounds,
  lassoLabelPoint, pointInPolygon, simplifyStroke, AREA_LIMITS, moveMarker, resizeArea,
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
