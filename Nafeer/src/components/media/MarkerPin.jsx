'use client';
import { forwardRef, useState } from 'react';
import { X } from 'lucide-react';
import { cx } from '@/components/ui';
import { isArea, markerBounds } from '@/lib/markerUtils';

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
// The image must fill its box exactly (w-full h-auto, no object-fit, no
// max-height): the pins are placed in % of that box.

const EDGE = 0.15;

function bubblePlacement(x, y) {
  const vertical = y < EDGE ? 'top-3' : 'bottom-3';
  if (x < EDGE)     return cx(vertical, 'left-0 -translate-x-2');
  if (x > 1 - EDGE) return cx(vertical, 'right-0 translate-x-2');
  return cx(vertical, 'left-0 -translate-x-1/2');
}

/**
 * One pin. Renders a <button> when it has onClick/onPointerDown, a <span>
 * otherwise. Extra props go to that element (drag handlers, aria).
 */
export const MarkerPin = forwardRef(function MarkerPin(
  { marker, index, active = false, dragging = false, showLabel = true, tone, className, ...rest },
  ref,
) {
  const label = marker.label?.trim() || String(index + 1);
  const area = isArea(marker);
  const interactive = Boolean(rest.onClick || rest.onPointerDown);
  const Comp = interactive ? 'button' : 'span';

  return (
    <span
      className="absolute w-0 h-0"
      style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%`, zIndex: active || dragging ? 20 : 10 }}
    >
      <Comp
        ref={ref}
        type={interactive ? 'button' : undefined}
        aria-label={interactive ? `علامة ${index + 1}${marker.label ? `: ${marker.label}` : ''}` : undefined}
        aria-pressed={interactive ? active : undefined}
        className={cx(
          'group absolute left-0 top-0 block',
          interactive && 'touch-none focus-visible:outline-none',
          interactive && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
          className,
        )}
        {...rest}
      >
        {/* Hit area: a 32px circle centred on the point. */}
        {!area && <span className="absolute w-8 h-8 -left-4 -top-4 rounded-full" aria-hidden="true" />}
        {/* The dot — its centre is the marked point. */}
        {!area && <span
          aria-hidden="true"
          className={cx(
            'absolute w-3.5 h-3.5 -left-[7px] -top-[7px] rounded-full border-2 shadow-lift transition-colors',
            tone === 'success' ? 'bg-success border-page'
              : tone === 'danger' ? 'bg-danger border-page'
              : active ? 'bg-accent-hover border-fg-strong' : 'bg-accent border-page',
            interactive && 'group-focus-visible:ring-2 group-focus-visible:ring-accent-hover',
          )}
        />}
        {(showLabel || area) && (
          <span
            className={cx(
              'absolute max-w-[11rem] truncate px-2 py-0.5 rounded-chip border t-caption font-semibold whitespace-nowrap shadow-lift',
              !area && 'pointer-events-none',
              area ? 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 min-h-6 flex items-center' : bubblePlacement(marker.x, marker.y),
              area && interactive && 'group-focus-visible:ring-2 group-focus-visible:ring-accent-hover',
              tone === 'success' ? 'bg-success-surface text-success border-success-border'
                : tone === 'danger' ? 'bg-danger-surface text-danger border-danger-border'
                : active ? 'bg-accent text-fg-on-accent border-line-accent' : 'bg-overlay text-fg-accent border-line-accent',
            )}
          >
            {label}
          </span>
        )}
      </Comp>
    </span>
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
        return (
          <g key={m.id}>
            {/* A dark halo under the line, so it reads on a busy photo. */}
            <Shape m={m} fill="none" stroke="rgb(var(--ink-950) / 0.55)" strokeWidth={4.5}
              vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <Shape m={m} {...extra}
              className={cx(live && 'pointer-events-auto cursor-pointer touch-none', extra.className)}
              fill={active ? 'rgb(var(--sand-500) / 0.28)' : 'rgb(var(--sand-500) / 0.16)'}
              stroke={TONE_STROKE[tone] || (active ? 'var(--accent-hover)' : 'var(--accent)')}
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
