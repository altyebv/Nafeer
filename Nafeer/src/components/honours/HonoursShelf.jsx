'use client';
import { useState } from 'react';
import { Dialog } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { Medallion } from './Medallion';

// ─── The honours on a profile (docs/together.md C2) ───────────────────────────
// The ijazahs first, as cream cards in the lead's words; then the medallions,
// each opening to its story: who, when, why. A mark of the work earned more
// than once (units) is one medallion with its stories inside.

export function IjazahCard({ ijazah }) {
  return (
    <figure className="honour-card rounded-card p-4 flex items-start gap-4">
      <Medallion honour={ijazah} size="md" />
      <div className="flex flex-col gap-1.5 min-w-0">
        <span className="t-caption font-semibold honour-card-sub">إجازة في {ijazah.subject}</span>
        <blockquote className="read t-body">«{ijazah.reason}»</blockquote>
        <figcaption className="t-caption honour-card-sub">{ijazah.fromFull} · قائد {ijazah.subject} · {formatDate(ijazah.at)}</figcaption>
      </div>
    </figure>
  );
}

function story(h) {
  switch (h.kind) {
    case 'first-lesson': return h.reason ? `«${h.reason}» في ${h.subject}` : `في ${h.subject}`;
    case 'unit':         return h.reason ? `وحدة «${h.reason}» في ${h.subject}` : `وحدة في ${h.subject}`;
    case 'reached':      return h.reason ? `«${h.reason}» صار في تطبيق بشير` : 'صار درسه في تطبيق بشير';
    case 'bridge':       return h.reason;
    case 'founder':      return 'انضم إلى نفير قبل الإطلاق، وهذا وسام لا يُنال بعده.';
    default:             return h.reason;
  }
}

export function HonoursShelf({ ijazahs = [], shelf = [] }) {
  const [open, setOpen] = useState(null);
  if (!ijazahs.length && !shelf.length) return null;

  return (
    <div className="flex flex-col gap-5">
      {ijazahs.map((j) => <IjazahCard key={j.id} ijazah={j} />)}

      {shelf.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-6">
          {shelf.map((h) => (
            <li key={h.id} className="w-28">
              <button type="button" onClick={() => setOpen(h)}
                className="w-full flex flex-col items-center gap-3 rounded-card p-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-accent">
                <Medallion honour={h} />
                <span className="flex flex-col gap-0.5 pt-1">
                  <span className="t-label text-fg-strong">
                    {h.word}{h.stories.length > 1 ? ` · ${h.stories.length}` : ''}
                  </span>
                  <span className="t-caption text-fg-subtle">{formatDate(h.stories[0].at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!open} onClose={() => setOpen(null)} title={open?.title || ''} size="sm">
        {open && (
          <div className="flex flex-col items-center gap-5 pb-2">
            <Medallion honour={open} />
            <ul className="flex flex-col gap-3 w-full">
              {open.stories.map((s) => (
                <li key={s.id} className="flex flex-col gap-1 p-3 rounded-control bg-sunken">
                  {story(s) && <p className="read t-body text-fg-strong">{open.frame === 'people' ? `«${story(s)}»` : story(s)}</p>}
                  <span className="t-caption text-fg-subtle">
                    {s.fromFull ? `${s.fromFull}${s.subject ? ` · ${s.subject}` : ''} · ` : ''}{formatDate(s.at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Dialog>
    </div>
  );
}

export function Testimonials({ items = [] }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-col gap-3">
      {items.map((t) => (
        <li key={t.id} className="flex flex-col gap-1.5 border-s-2 border-line-accent ps-4">
          <p className="read t-body text-fg-strong">«{t.text}»</p>
          <span className="t-caption text-fg-subtle">{t.from}{t.subject ? ` · ${t.subject}` : ''}</span>
        </li>
      ))}
    </ul>
  );
}
