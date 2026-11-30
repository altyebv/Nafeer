'use client';
import { useState, useRef, useCallback } from 'react';
import {
  randomId, clampNorm, sanitiseMarkers, isArea, markerBounds, moveMarker, resizeArea, simplifyStroke,
  placeCallout, defaultCallout, calloutHandle, calloutValid, AREA_COLORS, DEFAULT_AREA_COLOR, areaColor,
} from '@/lib/markerUtils';
import { LOCATE_RADIUS } from '@/lib/markerQuestion';
import { MarkerPin, MarkerAreas } from '@/components/media/MarkerPin';
import { MousePointer2, CircleDot, Circle, Square, Lasso, X, Check, Spline } from 'lucide-react';

// ─── ImageMarkerEditor ────────────────────────────────────────────────────────
// Props:
//   imageUrl  — the image src to render the canvas on
//   markers   — array of marker objects (lib/markerUtils.js: points and areas)
//   onChange  — called with the new markers array on every mutation
//   readOnly  — if true, shows markers but disables editing
//   mode      — what a marker is for, which decides its fields and tools:
//                 explain    lesson images: label + explanation (default)
//                 reference  pins a question refers to: label only
//                 label      a question pin: its right answer (shown as a number)
//                 locate     the one target of a find-it question: name + radius (points only)
//   onImageSize({ width, height }) — the picture's natural size, once loaded
//
// Tools (docs/question-markers.md §7): Select, and one drawing tool per kind.
// Each drawing tool takes one gesture, then hands back to Select with the new
// marker selected:
//   point    tap to place
//   ellipse  drag corner to corner — a circle; Shift lets it be an oval
//   rect     the same — a square; Shift lets it be a rectangle
//   lasso    draw around the region; it closes on release
// A tap with the circle or square tool drops a default-sized one.
//
// In Select a press that doesn't travel selects a marker (or deselects it), a
// press that travels moves it; an area's four corner handles resize it.
// Pointer capture keeps a drag on its target when the finger leaves it.
// `touch-none` is only on markers, handles and the drawing layer, so the page
// still scrolls over the picture in Select.
//
// Lines and colours (docs/question-markers.md §8; lesson images and
// reference pins only, not label or find-it questions yet):
//   - a marker's number can sit beside it with a line (`callout`): the panel's
//     switch places it, the author drags the number to where it goes, or drags
//     the selected marker's small handle out to make one. Dropping the number
//     back on its marker removes the line. Arrows move a focused number (1%,
//     Shift 5%), hopping over its marker; Delete removes the line.
//   - moving the marker leaves its number where it is, unless the marker
//     would then cover it (lib/markerUtils.js, moveMarker).
//   - an area has one of eight colours; new areas take the last one picked.
// A number being dragged is held here and only written when it is dropped:
// the markers are sanitised on the way back in, which would drop it while it
// passes over its marker.

// Keep a drag on its target; a pointer the browser no longer tracks can't be captured.
const capture = (e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not active */ } };

const DRAG_SLOP = 4; // px a press may wander and still count as a tap

const MAX_PINS = { explain: Infinity, reference: Infinity, label: Infinity, locate: 1 };

const TOOLS = [
  { id: 'select',  label: 'تحديد',  Icon: MousePointer2 },
  { id: 'point',   label: 'نقطة',   Icon: CircleDot },
  { id: 'ellipse', label: 'دائرة',  Icon: Circle },
  { id: 'rect',    label: 'مربع',   Icon: Square },
  { id: 'lasso',   label: 'رسم حر', Icon: Lasso },
];
const TOOLS_FOR = { locate: ['select', 'point'] };

const HINT = {
  point:   'انقر على الصورة لوضع العلامة',
  ellipse: 'اسحب لرسم دائرة — اضغط Shift لشكل بيضاوي',
  rect:    'اسحب لرسم مربع — اضغط Shift لمستطيل',
  lasso:   'ارسم حول المنطقة دون رفع الإصبع',
  redraw:  'أعد رسم حدود المنطقة — تبقى التسمية كما هي',
};

const KIND_NAME = { point: 'علامة', ellipse: 'منطقة بيضاوية', rect: 'منطقة مستطيلة', lasso: 'منطقة حرة' };
const kindOf = (m) => (isArea(m) ? m.shape : 'point');
const KIND_ICON = { point: CircleDot, ellipse: Circle, rect: Square, lasso: Lasso };

const DEFAULT_SIZE = 0.15;

// Lines and colours are for these modes; label questions don't send them yet.
const EXTRAS_MODES = ['explain', 'reference'];

const COLOR_NAME = {
  amber: 'كهرماني', red: 'أحمر', green: 'أخضر', blue: 'أزرق',
  purple: 'بنفسجي', teal: 'فيروزي', brown: 'بني', gray: 'رمادي',
};

const AREA_TOOLS = ['ellipse', 'rect', 'lasso'];

/** The marker with colour c; amber is stored by leaving it out. */
const withColor = (m, c) => {
  const out = { ...m };
  delete out.color;
  return c && c !== DEFAULT_AREA_COLOR ? { ...out, color: c } : out;
};

/**
 * The callout moved by (dx, dy), hopping over the marker when the step lands
 * on it or inside it. null when there is nowhere valid that way.
 */
function stepCallout(m, dx, dy) {
  let c = { ...m.callout };
  for (let i = 0; i < 200; i++) {
    const next = { x: clampNorm(c.x + dx), y: clampNorm(c.y + dy) };
    if (next.x === c.x && next.y === c.y) return null;
    c = next;
    if (calloutValid(m, c)) return c;
  }
  return null;
}
// The selected area's handles: each corner drags against the opposite one.
const CORNERS = [
  { hx: 'left',  hy: 'top',    fx: 'right', fy: 'bottom', place: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2',  cursor: 'cursor-nwse-resize' },
  { hx: 'right', hy: 'top',    fx: 'left',  fy: 'bottom', place: 'right-0 top-0 translate-x-1/2 -translate-y-1/2',  cursor: 'cursor-nesw-resize' },
  { hx: 'left',  hy: 'bottom', fx: 'right', fy: 'top',    place: 'left-0 bottom-0 -translate-x-1/2 translate-y-1/2', cursor: 'cursor-nesw-resize' },
  { hx: 'right', hy: 'bottom', fx: 'left',  fy: 'top',    place: 'right-0 bottom-0 translate-x-1/2 translate-y-1/2', cursor: 'cursor-nwse-resize' },
];

/** A box in % of the picture, for positioning over it. */
const boundsBox = (b) => ({
  left: `${b.left * 100}%`, top: `${b.top * 100}%`,
  width: `${(b.right - b.left) * 100}%`, height: `${(b.bottom - b.top) * 100}%`,
}); // a tapped circle or square: 15% of the width

export default function ImageMarkerEditor({ imageUrl, markers = [], onChange, readOnly = false, mode = 'explain', onImageSize }) {
  const atMax = markers.length >= (MAX_PINS[mode] ?? Infinity);
  const tools = TOOLS.filter((t) => !TOOLS_FOR[mode] || TOOLS_FOR[mode].includes(t.id));
  const imgRef       = useRef(null);
  const gestureRef   = useRef(null);   // select: { id, kind: 'move'|'resize', snap, start, fixed?, startPx, moved }
  const draftRef     = useRef(null);   // drawing: { start, cur, startPx, moved, shift, points }
  const markersRef   = useRef(markers);
  markersRef.current = markers;
  const [imgLoaded,  setImgLoaded]  = useState(false);
  const [imgError,   setImgError]   = useState(false);
  const [activeId,   setActiveId]   = useState(null);
  const [tool,       setTool]       = useState('select');
  const [redrawId,   setRedrawId]   = useState(null);  // a lasso being redrawn
  const [draft,      setDraft]      = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [calloutDrag, setCalloutDrag] = useState(null);   // { id, x, y }: a number being dragged
  const [newColor,   setNewColor]   = useState(DEFAULT_AREA_COLOR);
  const extrasOn = EXTRAS_MODES.includes(mode);

  // ── helpers ────────────────────────────────────────────────────────────────

  const toNorm = useCallback((clientX, clientY) => {
    const rect = imgRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return null;
    return {
      x: clampNorm((clientX - rect.left) / rect.width),
      y: clampNorm((clientY - rect.top)  / rect.height),
    };
  }, []);

  // width / height of the picture on screen: a circle's h is its w × this.
  const aspect = () => {
    const r = imgRef.current?.getBoundingClientRect();
    return r?.width && r?.height ? r.width / r.height : 1;
  };

  // Always against the latest markers: a drag fires many updates in a row.
  const update  = (id, patch) => onChange(markersRef.current.map((m) => m.id === id ? { ...m, ...patch } : m));
  const replace = (id, next)  => onChange(markersRef.current.map((m) => m.id === id ? next : m));
  const remove  = (id)        => { onChange(markersRef.current.filter((m) => m.id !== id)); if (activeId === id) setActiveId(null); };

  const extras = () => ({
    ...(mode === 'label' ? { answer: '' } : {}),
    ...(mode === 'locate' ? { radius: LOCATE_RADIUS.default } : {}),
  });

  const chooseTool = (id) => {
    setRedrawId(null);
    setTool((cur) => (cur === id && id !== 'select' ? 'select' : id));
  };

  const cancelDrawing = () => { draftRef.current = null; setDraft(null); setTool('select'); setRedrawId(null); };

  // ── drawing ────────────────────────────────────────────────────────────────

  // The box from the press to the pointer; square in screen pixels unless
  // Shift frees it, so a circle looks round on any picture.
  const boxFrom = (d) => {
    let dx = d.cur.x - d.start.x;
    let dy = d.cur.y - d.start.y;
    if (!d.shift) {
      const a = aspect();
      const side = Math.max(Math.abs(dx) * a, Math.abs(dy));      // in height units
      dx = (dx < 0 ? -1 : 1) * (side / a);
      dy = (dy < 0 ? -1 : 1) * side;
    }
    return { left: d.start.x, top: d.start.y, right: d.start.x + dx, bottom: d.start.y + dy };
  };

  const shapeFromDraft = (d, shape) => {
    const base = { id: 'draft', kind: 'area', shape, x: d.start.x, y: d.start.y, w: 0.1, h: 0.1, label: '', description: '' };
    if (d.moved) return resizeArea(base, boxFrom(d));
    const w = DEFAULT_SIZE, h = DEFAULT_SIZE * aspect();
    const sized = resizeArea(base, { left: 0, top: 0, right: w, bottom: h });
    const b = markerBounds(sized);
    return moveMarker(sized, d.start.x - (b.left + b.right) / 2, d.start.y - (b.top + b.bottom) / 2);
  };

  const onDrawDown = (e) => {
    if (e.button > 0) return;
    const p = toNorm(e.clientX, e.clientY);
    if (!p) return;
    capture(e);
    const d = { start: p, cur: p, startPx: { x: e.clientX, y: e.clientY }, moved: false, shift: e.shiftKey, points: [p] };
    draftRef.current = d;
    setDraft({ ...d });
  };

  const onDrawMove = (e) => {
    const d = draftRef.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.startPx.x, e.clientY - d.startPx.y) < DRAG_SLOP) return;
    const p = toNorm(e.clientX, e.clientY);
    if (!p) return;
    d.moved = true;
    d.cur = p;
    d.shift = e.shiftKey;
    if (tool === 'lasso') d.points.push(p);
    setDraft({ ...d, points: d.points.slice() });
  };

  const onDrawUp = (e) => {
    const d = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (!d) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (e.type === 'pointercancel') return;

    let made = null;
    if (tool === 'point') {
      made = { id: randomId('mk'), x: d.cur.x, y: d.cur.y, label: '', description: '', ...extras() };
    } else if (tool === 'ellipse' || tool === 'rect') {
      made = { ...shapeFromDraft(d, tool), id: randomId('mk'), ...extras() };
      if (extrasOn) made = withColor(made, newColor);
    } else if (tool === 'lasso') {
      if (!d.moved) return;   // a tap draws nothing; stay in the tool
      const points = simplifyStroke(d.points);
      const old = redrawId && markersRef.current.find((m) => m.id === redrawId);
      const [clean] = sanitiseMarkers([{
        ...(old || withColor({ id: randomId('mk'), label: '', description: '', ...extras() }, extrasOn ? newColor : null)),
        kind: 'area', shape: 'lasso', points, x: d.start.x, y: d.start.y,
      }]);
      if (!isArea(clean)) return;   // encloses nothing — try again
      if (old) {
        replace(old.id, clean);
        setActiveId(old.id);
        setRedrawId(null);
        setTool('select');
        return;
      }
      made = clean;
    }
    if (!made) return;
    onChange([...markersRef.current, made]);
    setActiveId(made.id);
    setTool('select');
  };

  // ── select: tap to select, drag to move, handles to resize ─────────────────

  const startGesture = (e, id, extra = {}) => {
    if (readOnly || e.button > 0 || tool !== 'select') return;
    e.stopPropagation();
    const snap = markersRef.current.find((m) => m.id === id);
    const start = toNorm(e.clientX, e.clientY);
    if (!snap || !start) return;
    capture(e);
    gestureRef.current = { id, kind: 'move', snap, start, startPx: { x: e.clientX, y: e.clientY }, moved: false, ...extra };
  };

  const onGestureMove = (e) => {
    const g = gestureRef.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.startPx.x, e.clientY - g.startPx.y) < DRAG_SLOP) return;
    const p = toNorm(e.clientX, e.clientY);
    if (!p) return;
    if (!g.moved) { g.moved = true; setDraggingId(g.id); setActiveId(g.id); }
    if (g.kind === 'callout' || g.kind === 'newCallout') {
      // Shown here as it goes, written on release (see the note at the top).
      const c = g.kind === 'callout'
        ? { x: clampNorm(g.snap.callout.x + p.x - g.start.x), y: clampNorm(g.snap.callout.y + p.y - g.start.y) }
        : p;
      g.cur = c;
      setCalloutDrag({ id: g.id, ...c });
    } else if (g.kind === 'move') {
      replace(g.id, moveMarker(g.snap, p.x - g.start.x, p.y - g.start.y));
    } else {
      let { x, y } = p;
      if (e.shiftKey) {   // keep the shape's proportions
        const b = markerBounds(g.snap);
        const ratio = (b.right - b.left) / (b.bottom - b.top || 1);
        const dx = x - g.fixed.x;
        y = g.fixed.y + (Math.sign(y - g.fixed.y) || 1) * (Math.abs(dx) / ratio);
      }
      replace(g.id, resizeArea(g.snap, { left: g.fixed.x, top: g.fixed.y, right: x, bottom: y }));
    }
  };

  const onGestureUp = (e) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDraggingId(null);
    if (g.kind === 'callout' || g.kind === 'newCallout') {
      setCalloutDrag(null);
      const m = markersRef.current.find((x) => x.id === g.id);
      if (!m || e.type === 'pointercancel') return;
      setActiveId(g.id);
      // A drop on the marker removes the line (placeCallout drops what isn't valid);
      // a tap on the handle puts the number at its usual place.
      if (g.moved) replace(g.id, placeCallout(m, g.cur));
      else if (g.kind === 'newCallout') replace(g.id, placeCallout(m, defaultCallout(m)));
      return;
    }
    if (!g.moved && g.kind === 'move') setActiveId((cur) => (cur === g.id ? null : g.id));
  };

  const gestureHandlers = (id, extra) => ({
    onPointerDown:   (e) => startGesture(e, id, extra),
    onPointerMove:   onGestureMove,
    onPointerUp:     onGestureUp,
    onPointerCancel: onGestureUp,
  });

  const onMarkerKeyDown = (e, marker) => {
    if (readOnly) return;
    const step = e.shiftKey ? 0.05 : 0.005;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) {
      e.preventDefault();
      if (e.altKey && isArea(marker)) {
        // Alt: wider / narrower (→ ←), taller / shorter (↑ ↓), about the middle.
        const b = markerBounds(marker);
        const gw = dir[0] * step / 2, gh = -dir[1] * step / 2;
        replace(marker.id, resizeArea(marker, { left: b.left - gw, right: b.right + gw, top: b.top - gh, bottom: b.bottom + gh }));
      } else {
        replace(marker.id, moveMarker(marker, dir[0] * step, dir[1] * step));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActiveId((cur) => (cur === marker.id ? null : marker.id));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(marker.id);
    } else if (e.key === 'Escape') {
      setActiveId(null);
    }
  };

  // A focused number: arrows move it (1%, Shift 5%), Delete removes the line.
  const onCalloutKeyDown = (e, marker) => {
    if (readOnly || !marker.callout) return;
    const step = e.shiftKey ? 0.05 : 0.01;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) {
      e.preventDefault();
      const c = stepCallout(marker, dir[0] * step, dir[1] * step);
      if (c) replace(marker.id, placeCallout(marker, c));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setActiveId((cur) => (cur === marker.id ? null : marker.id));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      replace(marker.id, placeCallout(marker, null));
    } else if (e.key === 'Escape') {
      setActiveId(null);
    }
  };

  // ── render ────────────────────────────────────────────────────────────────
  // The markers as drawn: a number being dragged shows where the pointer is.
  const shown = calloutDrag
    ? markers.map((m) => (m.id === calloutDrag.id ? { ...m, callout: { x: calloutDrag.x, y: calloutDrag.y } } : m))
    : markers;
  const activeMarker = shown.find((m) => m.id === activeId);
  const drawing = !readOnly && tool !== 'select';
  const hint = redrawId ? HINT.redraw : HINT[tool];

  if (!imageUrl) {
    return (
      <div className="flex items-center justify-center py-10 border border-dashed border-ink-800 rounded-xl text-ink-500 text-sm font-arabic">
        اختر صورة أولاً لتتمكن من إضافة العلامات
      </div>
    );
  }

  // The marker being drawn, shown as it will come out.
  const draftShape = draft && (tool === 'ellipse' || tool === 'rect') && draft.moved ? shapeFromDraft(draft, tool) : null;
  const activeBounds = !readOnly && tool === 'select' && isArea(activeMarker) ? markerBounds(activeMarker) : null;
  // "Drag to make a line": on the selected marker while it has none.
  const committedActive = markers.find((m) => m.id === activeId);
  const lineHandle = !readOnly && extrasOn && tool === 'select' && committedActive && !committedActive.callout
    ? calloutHandle(committedActive) : null;

  return (
    <div className="space-y-3 font-arabic" dir="rtl"
      onKeyDown={(e) => { if (e.key === 'Escape' && drawing) { e.stopPropagation(); cancelDrawing(); } }}>

      {/* ── Toolbar ─────────────────────────────────────────────────────────── */}
      {!readOnly && (
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex rounded-control border border-line-strong overflow-hidden" role="toolbar" aria-label="أدوات العلامات">
            {tools.map(({ id, label, Icon }, i) => {
              const on = tool === id && !(id === 'lasso' && redrawId);
              const blocked = id !== 'select' && atMax && !on;
              return (
                <button key={id} type="button" aria-pressed={on} disabled={blocked}
                  title={blocked ? (mode === 'locate' ? 'لهذا النوع علامة واحدة — اسحبها لتغيير موضعها' : undefined) : undefined}
                  onClick={() => chooseTool(id)}
                  className={`flex items-center gap-1.5 min-h-11 px-3 t-caption font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                    i > 0 ? 'border-r border-line' : ''
                  } ${on ? 'bg-accent-wash text-fg-accent' : 'text-fg-muted hover:text-fg hover:bg-raised'}`}>
                  <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-ink-500">
            {markers.length === 0
              ? 'لا توجد علامات'
              : `${markers.length} ${markers.length === 1 ? 'علامة' : 'علامات'}`}
          </span>

          {/* The colour new areas take, while an area tool is on. */}
          {extrasOn && AREA_TOOLS.includes(tool) && !redrawId && (
            <ColorSwatches value={newColor} onPick={setNewColor} label="لون المنطقة الجديدة" small />
          )}

          {drawing && (
            <button type="button" onClick={cancelDrawing} className="text-xs text-ink-500 hover:text-ink-300 mr-auto min-h-11 px-2">
              إلغاء
            </button>
          )}
        </div>
      )}

      {/* ── Canvas ──────────────────────────────────────────────────────────── */}
      <div className={`relative rounded-xl overflow-hidden border border-ink-800 bg-ink-950 select-none ${draggingId ? 'cursor-grabbing' : ''}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={imageUrl}
          alt=""
          className="w-full h-auto block"
          draggable={false}
          onClick={() => { if (!drawing) setActiveId(null); }}
          onLoad={(e) => {
            setImgLoaded(true);
            const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
            if (width && height) onImageSize?.({ width, height });
          }}
          onError={() => setImgError(true)}
        />

        {!imgLoaded && !imgError && (
          <div className="absolute inset-0 flex items-center justify-center bg-ink-950">
            <span className="inline-block w-5 h-5 border-2 border-sand-600 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
        {imgError && (
          <div className="absolute inset-0 flex items-center justify-center bg-ink-950 text-red-500 text-sm">
            تعذّر تحميل الصورة
          </div>
        )}

        {/* ── The right area of a find-it target ──────────────────────────────
            A circle: its radius is a fraction of the WIDTH, so its height in
            % of the box comes from the same px — hence aspect-square. */}
        {imgLoaded && mode === 'locate' && markers.map((m) => (
          <span key={`ring-${m.id}`} aria-hidden="true"
            className="absolute rounded-full aspect-square border-2 border-dashed border-line-accent bg-accent-wash pointer-events-none -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${(m.radius ?? LOCATE_RADIUS.default) * 200}%` }} />
        ))}

        {/* ── Areas ────────────────────────────────────────────────────────── */}
        {imgLoaded && (
          <MarkerAreas markers={shown} activeId={activeId}
            shapeProps={readOnly || drawing ? undefined : (m) => gestureHandlers(m.id)} />
        )}

        {/* ── Pins, area labels and numbers on lines ───────────────────────── */}
        {imgLoaded && shown.map((marker, index) => (
          <MarkerPin
            key={marker.id}
            marker={mode === 'label' ? { ...marker, label: '' } : marker}
            index={index}
            active={marker.id === activeId}
            dragging={marker.id === draggingId}
            title={marker.label?.trim() || `علامة ${index + 1}`}
            calloutProps={readOnly || !marker.callout ? undefined : {
              ...gestureHandlers(marker.id, { kind: 'callout' }),
              onKeyDown: (e) => onCalloutKeyDown(e, markers[index]),
              onClick:   (e) => e.stopPropagation(),
              title:     'اسحب الرقم لتغيير مكانه — أفلته على العلامة لإزالة الخط',
              'aria-label': `رقم العلامة ${index + 1}${marker.label ? `: ${marker.label}` : ''} — الأسهم تحركه، Delete يزيل الخط`,
            }}
            {...(readOnly ? {} : {
              ...gestureHandlers(marker.id),
              onKeyDown: (e) => onMarkerKeyDown(e, marker),
              onClick:   (e) => e.stopPropagation(),
            })}
          />
        ))}

        {/* ── Drag to make a line ──────────────────────────────────────────────
            On the selected marker's edge, facing the nearest picture edge. A
            drag drops the number where it is let go; a tap or Enter puts it
            at its usual place. Look 16px, hit 32px. */}
        {imgLoaded && lineHandle && (
          <button type="button" aria-label="اسحب لعمل خط" title="اسحب لعمل خط"
            className="group absolute z-30 w-8 h-8 -ml-4 -mt-4 flex items-center justify-center touch-none cursor-crosshair focus-visible:outline-none"
            style={{
              left: `${lineHandle.x * 100}%`, top: `${lineHandle.y * 100}%`,
              // An area's sits on its outline; a point's just beside its dot,
              // toward the nearer side edge (its label hangs above or below).
              transform: isArea(committedActive) ? undefined : `translateX(${committedActive.x < 0.5 ? -20 : 20}px)`,
            }}
            {...gestureHandlers(committedActive.id, { kind: 'newCallout' })}
            onClick={(e) => {
              e.stopPropagation();
              if (e.detail === 0) replace(committedActive.id, placeCallout(committedActive, defaultCallout(committedActive)));
            }}>
            <span className="flex items-center justify-center w-4 h-4 rounded-full bg-page border-2 border-accent-hover shadow-lift group-focus-visible:ring-2 group-focus-visible:ring-accent-hover">
              <Spline size={9} strokeWidth={2.4} className="text-fg-accent" aria-hidden="true" />
            </span>
            {calloutDrag?.id !== committedActive.id && (
              <span aria-hidden="true"
                className="absolute top-full mt-0.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-chip bg-overlay border border-line text-[10px] text-fg-muted whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                اسحب لعمل خط
              </span>
            )}
          </button>
        )}

        {/* ── Resize handles of the selected area ──────────────────────────────
            Look 10px, hit 32px. Keyboard users resize with Alt + arrows. */}
        {activeBounds && (
          <div className="absolute z-30 pointer-events-none" style={boundsBox(activeBounds)}>
            {CORNERS.map(({ hx, hy, fx, fy, place, cursor }) => (
              <span key={`${hx}-${hy}`} aria-hidden="true"
                className={`absolute w-8 h-8 flex items-center justify-center touch-none pointer-events-auto ${place} ${cursor}`}
                {...gestureHandlers(activeMarker.id, { kind: 'resize', fixed: { x: activeBounds[fx], y: activeBounds[fy] } })}>
                <span className="block w-2.5 h-2.5 rounded-sm bg-page border-2 border-accent-hover shadow-lift" />
              </span>
            ))}
          </div>
        )}

        {/* ── Drawing layer: takes every press while a drawing tool is on ── */}
        {drawing && imgLoaded && (
          <div className="absolute inset-0 z-40 cursor-crosshair touch-none"
            onPointerDown={onDrawDown} onPointerMove={onDrawMove} onPointerUp={onDrawUp} onPointerCancel={onDrawUp}>
            {draftShape && <MarkerAreas markers={[draftShape]} activeId="draft" />}
            {draft && tool === 'lasso' && draft.points.length > 1 && (
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                <polyline points={draft.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgb(var(--sand-500) / 0.16)"
                  stroke="var(--accent-hover)" strokeWidth={2.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              </svg>
            )}
            {!draft && (
              <div className="absolute inset-0 bg-sand-900/10 pointer-events-none flex items-start justify-center pt-3">
                <span className="px-3 py-1.5 bg-sand-900/80 text-sand-300 text-xs rounded-full border border-sand-700/60 backdrop-blur-sm">
                  {hint}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Active marker edit panel ─────────────────────────────────────────── */}
      {activeMarker && !readOnly && (
        <MarkerEditPanel
          marker={activeMarker}
          mode={mode}
          extrasOn={extrasOn}
          onPickColor={setNewColor}
          index={markers.findIndex((m) => m.id === activeId)}
          total={markers.length}
          onChange={(patch) => update(activeMarker.id, patch)}
          onReplace={(next) => replace(activeMarker.id, next)}
          onRedraw={() => { setRedrawId(activeMarker.id); setTool('lasso'); }}
          onDelete={() => remove(activeMarker.id)}
          onClose={() => setActiveId(null)}
        />
      )}

      {/* ── Marker list summary ──────────────────────────────────────────────── */}
      {markers.length > 0 && (
        <div className="space-y-1">
          {markers.map((m, i) => {
            const KindIcon = KIND_ICON[kindOf(m)];
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveId(m.id === activeId ? null : m.id)}
                className={`
                  w-full flex items-center gap-2 px-3 py-2 rounded-lg border text-right text-xs transition-all
                  ${activeId === m.id
                    ? 'border-sand-700/60 bg-sand-900/20 text-sand-300'
                    : 'border-ink-800 bg-ink-900/30 text-ink-400 hover:border-ink-700 hover:text-ink-300'}
                `}
              >
                <span className={`
                  w-5 h-5 rounded-full border flex items-center justify-center text-[10px] font-bold shrink-0
                  ${activeId === m.id ? 'border-sand-600 text-sand-400' : 'border-ink-700 text-ink-600'}
                `}>
                  {i + 1}
                </span>
                <KindIcon size={13} strokeWidth={1.8} className="shrink-0 text-fg-subtle" aria-label={KIND_NAME[kindOf(m)]}
                  style={isArea(m) && areaColor(m) !== DEFAULT_AREA_COLOR ? { color: `var(--area-${areaColor(m)})` } : undefined} />
                {m.callout && <Spline size={12} strokeWidth={1.8} className="shrink-0 text-fg-subtle" aria-label="بخط" />}
                <span className="flex-1 truncate">
                  {(mode === 'label' ? m.answer : m.label) || <span className="text-fg-subtle italic">{mode === 'label' ? 'بلا إجابة بعد' : 'بدون عنوان'}</span>}
                </span>
                {m.description && (
                  <span className="text-ink-500 text-[10px] truncate max-w-[120px]">{m.description}</span>
                )}
                <span className="text-[10px] text-ink-800 font-mono shrink-0" dir="ltr">
                  ({(m.x * 100).toFixed(0)}%, {(m.y * 100).toFixed(0)}%)
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── MarkerEditPanel ──────────────────────────────────────────────────────────
// Inline panel that appears below the canvas when a marker is selected.
const FIELD = 'w-full px-3 py-2 bg-sunken border border-line rounded-control text-fg t-ui focus:border-line-accent focus:outline-none placeholder:text-fg-subtle hover:border-line-strong transition-colors';
const NUM = 'w-full px-2 py-1.5 bg-ink-950 border border-ink-800 rounded-lg text-sand-200 text-xs font-mono focus:ring-1 focus:ring-sand-600 focus:outline-none hover:border-ink-700 transition-colors';

function NumField({ axis, value, onValue }) {
  return (
    <div className="flex-1 flex items-center gap-1.5">
      <span className="text-[10px] text-ink-500 font-mono w-3">{axis}</span>
      <input type="number" min="0" max="100" step="0.1" dir="ltr" aria-label={axis}
        value={parseFloat((value * 100).toFixed(1))}
        onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onValue(clampNorm(v / 100)); }}
        className={NUM} />
    </div>
  );
}

// The eight area colours, as a row of swatches. small: the toolbar's.
function ColorSwatches({ value, onPick, label, small = false }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-1 flex-wrap">
      {AREA_COLORS.map((c) => {
        const on = value === c;
        return (
          <button key={c} type="button" role="radio" aria-checked={on} aria-label={COLOR_NAME[c]} title={COLOR_NAME[c]}
            onClick={() => onPick(c)}
            className={`touch-target relative flex items-center justify-center rounded-full transition-shadow ${small ? 'w-6 h-6' : 'w-8 h-8'} ${
              on ? 'ring-2 ring-offset-2 ring-offset-page ring-fg-strong' : 'hover:ring-2 hover:ring-line-strong'
            }`}>
            <span aria-hidden="true" className={`block rounded-full border border-ink-950/40 ${small ? 'w-4 h-4' : 'w-6 h-6'}`}
              style={{ backgroundColor: `var(--area-${c})` }} />
            {on && <Check aria-hidden="true" size={small ? 10 : 13} strokeWidth={3} className="absolute text-white drop-shadow" />}
          </button>
        );
      })}
    </div>
  );
}

function MarkerEditPanel({ marker, mode, extrasOn, onPickColor, index, total, onChange, onReplace, onRedraw, onDelete, onClose }) {
  const kind = kindOf(marker);
  const area = kind !== 'point';
  const b = area ? markerBounds(marker) : null;
  const lined = Boolean(marker.callout);
  const firstCallout = lined ? null : defaultCallout(marker);
  const setLine = (on) => onReplace(placeCallout(marker, on ? firstCallout : null));

  // Typed geometry goes through the same helpers as a drag.
  const setPos = (axis, v) => onReplace(moveMarker(marker, axis === 'x' ? v - marker.x : 0, axis === 'y' ? v - marker.y : 0));
  const setSize = (axis, v) => {
    const half = Math.max(v, 0) / 2;
    onReplace(resizeArea(marker, axis === 'w'
      ? { left: marker.x - half, right: marker.x + half, top: b.top, bottom: b.bottom }
      : { left: b.left, right: b.right, top: marker.y - half, bottom: marker.y + half }));
  };

  return (
    <div className="rounded-xl border border-sand-800/50 bg-sand-950/20 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-sand-800/40 bg-sand-900/10">
        <span className="w-5 h-5 rounded-full border border-sand-700 text-sand-400 text-[10px] font-bold flex items-center justify-center shrink-0">
          {index + 1}
        </span>
        <span className="text-xs text-sand-400 font-semibold">
          {KIND_NAME[kind]} {index + 1} من {total}
        </span>
        <span className="text-[10px] text-ink-500 font-mono mr-auto" dir="ltr">
          ({(marker.x * 100).toFixed(1)}%, {(marker.y * 100).toFixed(1)}%)
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="touch-target text-ink-600 hover:text-ink-400 transition-colors text-xs w-5 h-5 flex items-center justify-center"
        >
          <X size={15} strokeWidth={1.9} />
        </button>
      </div>

      {/* Fields */}
      <div className="p-3 space-y-2.5">
        {mode === 'label' ? (
          <div>
            <label className="block t-caption text-fg-subtle mb-1">الإجابة الصحيحة — يختارها الطالب من بنك الكلمات</label>
            <input autoFocus type="text" value={marker.answer || ''} onChange={(e) => onChange({ answer: e.target.value })}
              className={FIELD} placeholder="مثال: النواة" />
          </div>
        ) : (
          <div>
            <label className="block t-caption text-fg-subtle mb-1">
              {mode === 'locate' ? 'ما يبحث عنه الطالب — يظهر في السؤال' : area ? 'التسمية — تظهر على المنطقة' : 'التسمية — تظهر على الدبوس'}
            </label>
            <input autoFocus type="text" value={marker.label} onChange={(e) => onChange({ label: e.target.value })}
              className={FIELD} placeholder={mode === 'locate' ? 'مثال: نهر النيل' : 'مثال: النواة، الغشاء الخلوي…'} />
          </div>
        )}

        {mode === 'locate' && (
          <div>
            <label className="block t-caption text-fg-subtle mb-1">
              المنطقة المقبولة — {Math.round((marker.radius ?? LOCATE_RADIUS.default) * 100)}% من عرض الصورة
            </label>
            <input type="range" dir="ltr" min={LOCATE_RADIUS.min} max={LOCATE_RADIUS.max} step="0.005"
              value={marker.radius ?? LOCATE_RADIUS.default}
              onChange={(e) => onChange({ radius: Number(e.target.value) })}
              className="w-full accent-accent" aria-label="نصف قطر المنطقة المقبولة" />
          </div>
        )}

        {(mode === 'explain' || mode === 'label') && <div>
          <label className="block t-caption text-fg-subtle mb-1">{mode === 'label' ? 'ملاحظة بعد الإجابة (اختيارية)' : area ? 'الشرح — يظهر عند النقر على المنطقة' : 'الشرح — يظهر عند النقر على الدبوس'}</label>
          <textarea
            value={marker.description}
            onChange={(e) => onChange({ description: e.target.value })}
            rows={2}
            className="w-full px-3 py-2 bg-ink-950 border border-ink-800 rounded-lg text-sand-100 text-sm focus:ring-1 focus:ring-sand-600 focus:outline-none font-arabic placeholder-ink-600 resize-none hover:border-ink-700 transition-colors"
            placeholder={mode === 'label' ? 'تظهر للطالب بعد أن يجيب' : 'وصف مختصر يوضح أهمية هذا الجزء…'}
          />
        </div>}

        {/* Line to the marker, and an area's colour */}
        {extrasOn && (
          <div className="space-y-1.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-11">
              <span className="t-ui text-fg">خط يشير للعلامة</span>
              <button type="button" role="switch" aria-checked={lined}
                disabled={!lined && !firstCallout}
                onClick={() => setLine(!lined)}
                className={`relative shrink-0 w-10 h-6 rounded-chip transition-colors touch-target disabled:opacity-50 disabled:cursor-not-allowed ${
                  lined ? 'bg-accent' : 'bg-hover border border-line-strong'
                }`}>
                {/* As the dashboard's Switch (SubjectPage.jsx). */}
                <span aria-hidden="true" className={`absolute top-1 w-4 h-4 rounded-chip transition-all ${lined ? 'start-5 bg-fg-on-accent' : 'start-1 bg-fg-subtle'}`} />
              </button>
            </label>
            <p className="t-caption text-fg-subtle">
              {lined
                ? 'الرقم بجانب العلامة وخط يصله بها. اسحب الرقم لتغيير مكانه، أو أفلته على العلامة لإزالة الخط.'
                : firstCallout
                  ? 'الرقم على العلامة نفسها. شغّله ليظهر الرقم بجانبها مع خط، أو اسحب المقبض الصغير على حافتها.'
                  : 'لا مكان للرقم خارج هذه المنطقة: صغّرها لتضيف خطاً.'}
            </p>
          </div>
        )}

        {extrasOn && area && (
          <div>
            <span className="block t-caption text-fg-subtle mb-1.5">لون المنطقة — {COLOR_NAME[areaColor(marker)]}</span>
            <ColorSwatches value={areaColor(marker)} label="لون المنطقة"
              onPick={(c) => { onReplace(withColor(marker, c)); onPickColor(c); }} />
          </div>
        )}

        {/* Typed position and size — everything a drag does */}
        <div>
          <label className="block text-[11px] text-ink-500 mb-1.5">
            {area ? (kind === 'lasso' ? 'موضع المنطقة (المركز، 0 – 100%)' : 'الموضع (المركز) والحجم يدوياً (0 – 100%)') : 'ضبط الموضع يدوياً (0 – 100%)'}
          </label>
          <div className="flex gap-2" dir="ltr">
            <NumField axis="X" value={marker.x} onValue={(v) => setPos('x', v)} />
            <NumField axis="Y" value={marker.y} onValue={(v) => setPos('y', v)} />
            {area && kind !== 'lasso' && <>
              <NumField axis="W" value={marker.w} onValue={(v) => setSize('w', v)} />
              <NumField axis="H" value={marker.h} onValue={(v) => setSize('h', v)} />
            </>}
          </div>
          {area && (
            <p className="mt-1.5 text-[11px] text-ink-500">
              اسحب الزوايا لتغيير الحجم (Shift يحفظ النسبة)، أو Alt مع الأسهم.
            </p>
          )}
        </div>

        {/* Delete / redraw */}
        <div className="flex items-center justify-between gap-2 pt-1">
          {kind === 'lasso' ? (
            <button type="button" onClick={onRedraw}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-fg-accent hover:bg-accent-wash rounded-lg border border-line-accent transition-colors">
              <Lasso size={13} strokeWidth={1.9} /> إعادة الرسم
            </button>
          ) : <span />}
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-red-600 hover:text-red-400 hover:bg-red-900/20 rounded-lg border border-transparent hover:border-red-900/40 transition-all font-arabic"
          >
            <X size={13} strokeWidth={1.9} /> حذف هذه العلامة
          </button>
        </div>
      </div>
    </div>
  );
}
