'use client';
import { forwardRef, useState } from 'react';
import { X } from 'lucide-react';
import { cx } from '@/components/ui';
import { isArea, markerBounds, areaColor, calloutLineEnd, normToPercent, DEFAULT_AREA_COLOR } from '@/lib/markerUtils';

// ─── MarkerPin / MarkedImage ──────────────────────────────────────────────────
// The one way a marker is drawn — the lesson editor, its previews and the
// review screen all use it, so a marker lands on the same spot everywhere.
//
// Anchor: the dot's centre sits exactly on (x, y), fractions of the image's
// width and height from its top-left (lib/markerUtils.js). The label bubble
// hangs off the dot and never moves it; near an edge it turns inward so it
// isn't cut off. x and y are physical, so this ignores the page's direction.
//
// tone  'success' | 'danger' — a graded pin, right or wrong.
//
// An area (lib/markerUtils.js) is drawn by MarkerAreas, an SVG layer under the
// pins; its MarkerPin is only the label chip, centred on the area's anchor,
// with no dot.
//
// A marker with a `callout` (docs/question-markers.md §8) has its number (an
// area: its chip) at the callout, a line from there to the point, or to where
// it first meets the area's outline, and a small dot where the line ends.
//
// The image must fill its box exactly (w-full h-auto, no object-fit, no
// max-height): the pins are placed in % of that box.

const EDGE = 0.15;

function bubblePlacement(x, y) {
  const vertical = y < EDGE ? 'top-3' : 'bottom-3';
  if (x < EDGE)     return cx(vertical, 'left-0 -translate-x-2');
  if (x > 1 - EDGE) return cx(vertical, 'right-0 translate-x-2');
  return cx(vertical, 'left-0 -translate-x-1/2');
}

// The chip at a callout is centred on it, except at an edge, where it turns
// inward so it isn't cut off (it still covers the callout point).
function chipPlacement({ x, y }) {
  return cx(
    'left-0 top-0',
    x < 0.06 ? 'translate-x-0' : x > 0.94 ? '-translate-x-full' : '-translate-x-1/2',
    y < 0.04 ? 'translate-y-0' : y > 0.96 ? '-translate-y-full' : '-translate-y-1/2',
  );
}

const CHIP = 'absolute max-w-[11rem] truncate px-2 py-0.5 rounded-chip border t-caption font-semibold whitespace-nowrap shadow-lift';

function chipTone(tone, active) {
  return tone === 'success' ? 'bg-success-surface text-success border-success-border'
    : tone === 'danger' ? 'bg-danger-surface text-danger border-danger-border'
    : active ? 'bg-accent text-fg-on-accent border-line-accent' : 'bg-overlay text-fg-accent border-line-accent';
}

function dotTone(tone, active) {
  return tone === 'success' ? 'bg-success border-page'
    : tone === 'danger' ? 'bg-danger border-page'
    : active ? 'bg-accent-hover border-fg-strong' : 'bg-accent border-page';
}

const hasHandlers = (p) => Boolean(p && (p.onClick || p.onPointerDown));

/**
 * One pin. Renders a <button> when it has onClick/onPointerDown, a <span>
 * otherwise. Extra props go to that element (drag handlers, aria).
 *
 * With a callout, the number at the callout is its own element:
 *   calloutProps  props for it (the editor drags it apart from the marker).
 *                 Without them it takes the extra props, and a point's dot
 *                 is drawn but not interactive.
 *
 * The elements keep their places in the tree whether a callout is there or
 * not, so a drag holding one keeps it when the line comes or goes.
 */
export const MarkerPin = forwardRef(function MarkerPin(
  { marker, index, active = false, dragging = false, showLabel = true, tone, className, calloutProps, ...rest },
  ref,
) {
  const label = marker.label?.trim() || String(index + 1);
  const area = isArea(marker);
  const c = marker.callout && Number.isFinite(marker.callout.x) && Number.isFinite(marker.callout.y) ? marker.callout : null;
  const shade = !tone ? shadeOf(marker) : null;
  const z = active || dragging ? 20 : 10;
  const raised = active || dragging;

  // Who gets the extra props: the anchor element, or the number at the callout.
  const anchorProps = !c || calloutProps ? rest : {};
  const chipProps = c ? (calloutProps || rest) : {};
  const anchorLive = hasHandlers(anchorProps);
  const chipLive = hasHandlers(chipProps);
  const Comp = anchorLive ? 'button' : 'span';
  const Chip = chipLive ? 'button' : 'span';
  const aria = `علامة ${index + 1}${marker.label ? `: ${marker.label}` : ''}`;

  const end = c ? calloutLineEnd(marker, c) : null;
  const lineColor = TONE_STROKE[tone] || shade || (active ? 'var(--accent-hover)' : 'var(--accent)');

  return (
    <>
      {/* The line, from the number to the marker. */}
      {c && (
        <svg className={cx('absolute inset-0 w-full h-full pointer-events-none overflow-visible', raised ? 'z-[19]' : 'z-[9]')}
          viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke="rgb(var(--ink-950) / 0.55)" strokeWidth={3.5}
            vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke={lineColor} strokeWidth={active ? 2 : 1.5}
            vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          {/* An area's small dot, where the line meets its outline: a
              zero-length line with round caps is a circle that stays round
              however the picture is stretched. */}
          {area && <>
            <line x1={end.x} y1={end.y} x2={end.x} y2={end.y} stroke="var(--surface-page)" strokeWidth={10}
              vectorEffect="non-scaling-stroke" strokeLinecap="round" />
            <line x1={end.x} y1={end.y} x2={end.x} y2={end.y} stroke={lineColor} strokeWidth={6}
              vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          </>}
        </svg>
      )}

      {/* The anchor: a point's dot, or an area's chip when it has no callout. */}
      {!(area && c) && (
        <span className="absolute w-0 h-0" style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%`, zIndex: z }}>
          <Comp
            ref={!c || calloutProps ? ref : undefined}
            type={anchorLive ? 'button' : undefined}
            aria-label={anchorLive ? aria : undefined}
            aria-pressed={anchorLive ? active : undefined}
            aria-hidden={!anchorLive && c ? 'true' : undefined}
            className={cx(
              'group absolute left-0 top-0 block',
              anchorLive && 'touch-none focus-visible:outline-none',
              anchorLive && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
              className,
            )}
            {...anchorProps}
          >
            {/* Hit area: a 32px circle centred on the point. */}
            {!area && <span className="absolute w-8 h-8 -left-4 -top-4 rounded-full" aria-hidden="true" />}
            {/* The dot — its centre is the marked point. Smaller with a line. */}
            {!area && <span
              aria-hidden="true"
              className={cx(
                'absolute rounded-full border-2 shadow-lift transition-colors',
                c ? 'w-2.5 h-2.5 -left-[5px] -top-[5px]' : 'w-3.5 h-3.5 -left-[7px] -top-[7px]',
                dotTone(tone, active),
                anchorLive && 'group-focus-visible:ring-2 group-focus-visible:ring-accent-hover',
              )}
            />}
            {((showLabel && !c) || (area && !c)) && (
              <span
                className={cx(
                  CHIP,
                  !area && 'pointer-events-none',
                  area ? 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 min-h-6 flex items-center' : bubblePlacement(marker.x, marker.y),
                  area && anchorLive && 'group-focus-visible:ring-2 group-focus-visible:ring-accent-hover',
                  chipTone(tone, active),
                  !tone && !active && shadeClass(marker, 'border'),
                )}
              >
                {label}
              </span>
            )}
          </Comp>
        </span>
      )}

      {/* The number (an area: its chip) at the callout. */}
      {c && (
        <span className={cx('absolute w-0 h-0', raised ? 'z-[21]' : 'z-[11]')} style={normToPercent(c.x, c.y)}>
          <Chip
            ref={calloutProps ? undefined : ref}
            type={chipLive ? 'button' : undefined}
            aria-label={chipLive ? (calloutProps?.['aria-label'] || aria) : undefined}
            aria-pressed={chipLive && !calloutProps ? active : undefined}
            className={cx(
              CHIP, chipPlacement(c), 'min-h-6 flex items-center',
              chipLive && 'touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-hover',
              chipLive && 'cursor-grab active:cursor-grabbing',
              chipTone(tone, active),
              !tone && !active && shadeClass(marker, 'border'),
            )}
            {...chipProps}
          >
            {showLabel || area ? label : String(index + 1)}
          </Chip>
        </span>
      )}

    </>
  );
});

// ─── MarkerAreas ──────────────────────────────────────────────────────────────
// The areas of a marker list, as one SVG over the whole picture. Its viewBox
// is the unit square stretched to the picture, which is exactly the markers'
// coordinate space; strokes keep their pixel width (non-scaling-stroke).
// Bigger areas are drawn first, so a region inside another stays tappable.
//
// shapeProps(marker) — extra props for an area's shape (pointer handlers);
//                       an area with handlers takes pointer events.

const TONE_STROKE = { success: 'var(--success)', danger: 'var(--danger)' };

// A coloured area's shade (globals.css, --area-<name>); null for amber, which
// keeps the accent look areas had before colours.
const shadeOf = (m) => {
  const c = isArea(m) ? areaColor(m) : DEFAULT_AREA_COLOR;
  return c === DEFAULT_AREA_COLOR ? null : `var(--area-${c})`;
};
const tint = (shade, pct) => `color-mix(in srgb, ${shade} ${pct}%, transparent)`;

// The same shades as classes, for HTML (written out whole so Tailwind sees
// them). AREA_SHADE_CLASS[name].bg / .border / .text; nothing for amber.
export const AREA_SHADE_CLASS = {
  red:    { bg: 'bg-[color:var(--area-red)]',    border: 'border-[color:var(--area-red)]',    text: 'text-[color:var(--area-red)]' },
  green:  { bg: 'bg-[color:var(--area-green)]',  border: 'border-[color:var(--area-green)]',  text: 'text-[color:var(--area-green)]' },
  blue:   { bg: 'bg-[color:var(--area-blue)]',   border: 'border-[color:var(--area-blue)]',   text: 'text-[color:var(--area-blue)]' },
  purple: { bg: 'bg-[color:var(--area-purple)]', border: 'border-[color:var(--area-purple)]', text: 'text-[color:var(--area-purple)]' },
  teal:   { bg: 'bg-[color:var(--area-teal)]',   border: 'border-[color:var(--area-teal)]',   text: 'text-[color:var(--area-teal)]' },
  brown:  { bg: 'bg-[color:var(--area-brown)]',  border: 'border-[color:var(--area-brown)]',  text: 'text-[color:var(--area-brown)]' },
  gray:   { bg: 'bg-[color:var(--area-gray)]',   border: 'border-[color:var(--area-gray)]',   text: 'text-[color:var(--area-gray)]' },
  amber:  { bg: 'bg-[color:var(--area-amber)]',  border: '',                                  text: '' },
};

/** A coloured area's class for one property; '' for a point or amber. */
export const shadeClass = (m, prop) => (isArea(m) ? AREA_SHADE_CLASS[areaColor(m)][prop] : '');

const boxSize = (m) => { const b = markerBounds(m); return (b.right - b.left) * (b.bottom - b.top); };

function Shape({ m, ...rest }) {
  if (m.shape === 'ellipse') return <ellipse cx={m.x} cy={m.y} rx={m.w / 2} ry={m.h / 2} {...rest} />;
  if (m.shape === 'rect') return <rect x={m.x - m.w / 2} y={m.y - m.h / 2} width={m.w} height={m.h} {...rest} />;
  return <polygon points={m.points.map((p) => `${p.x},${p.y}`).join(' ')} {...rest} />;
}

export function MarkerAreas({ markers = [], activeId, toneOf, shapeProps }) {
  const areas = markers.filter(isArea).sort((a, b) => boxSize(b) - boxSize(a));
  if (!areas.length) return null;
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox="0 0 1 1"
      preserveAspectRatio="none" aria-hidden="true">
      {areas.map((m) => {
        const active = m.id === activeId;
        const tone = toneOf?.(m);
        const extra = shapeProps?.(m) || {};
        const live = Boolean(extra.onPointerDown || extra.onClick);
        const shade = shadeOf(m);
        return (
          <g key={m.id}>
            {/* A dark halo under the line, so it reads on a busy photo. */}
            <Shape m={m} fill="none" stroke="rgb(var(--ink-950) / 0.55)" strokeWidth={4.5}
              vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <Shape m={m} {...extra}
              className={cx(live && 'pointer-events-auto cursor-pointer touch-none', extra.className)}
              fill={shade ? tint(shade, active ? 28 : 16) : active ? 'rgb(var(--sand-500) / 0.28)' : 'rgb(var(--sand-500) / 0.16)'}
              stroke={TONE_STROKE[tone] || shade || (active ? 'var(--accent-hover)' : 'var(--accent)')}
              strokeWidth={active ? 3 : 2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * An image with its markers, for reading. Tapping a pin with a description
 * opens it under the image — a card, not a tooltip, so it works on a phone.
 */
export function MarkedImage({ src, alt = '', markers = [], caption, className }) {
  const [activeId, setActiveId] = useState(null);
  const active = markers.find((m) => m.id === activeId);
  const activeIndex = markers.findIndex((m) => m.id === activeId);

  return (
    <figure className={cx('flex flex-col gap-2', className)}>
      <div className="relative select-none rounded-card overflow-hidden bg-sunken">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="w-full h-auto block" draggable={false} />
        <MarkerAreas markers={markers} activeId={activeId}
          shapeProps={(m) => ({ onClick: () => setActiveId((id) => (id === m.id ? null : m.id)) })} />
        {markers.map((m, i) => (
          <MarkerPin key={m.id} marker={m} index={i} active={m.id === activeId}
            onClick={() => setActiveId((id) => (id === m.id ? null : m.id))} />
        ))}
      </div>
      {active && (
        <div className="flex items-start gap-3 rounded-card border border-line-accent bg-accent-wash px-3 py-2.5" role="status">
          <span className="t-num t-caption w-5 h-5 shrink-0 inline-flex items-center justify-center rounded-full bg-accent text-fg-on-accent">
            {activeIndex + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="t-label text-fg-strong">{active.label || `علامة ${activeIndex + 1}`}</p>
            {active.description && <p className="t-body text-fg mt-0.5 whitespace-pre-wrap">{active.description}</p>}
          </div>
          <button type="button" onClick={() => setActiveId(null)} aria-label="إغلاق"
            className="shrink-0 text-fg-subtle hover:text-fg touch-target">
            <X size={14} />
          </button>
        </div>
      )}
      {caption && <figcaption className="t-caption text-fg-subtle text-center">{caption}</figcaption>}
    </figure>
  );
}
