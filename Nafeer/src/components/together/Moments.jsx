'use client';
import { useContext, useState } from 'react';
import { BookCheck, Flag, Sparkles } from 'lucide-react';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { sendThanks } from '@/components/editor/lesson/ThankButton';
import { arCount, formatRelative } from '@/lib/format';
import { cx } from '@/components/ui';

// ─── The shared picture's pieces (docs/together.md C1) ───────────────────────
// Used by the dashboard strip and by «المسيرة». The snapshot comes from
// lib/community.js; nothing here fetches it.

const ICON = { first: Sparkles, unit: Flag };
const WORD = { first: 'صفّق', unit: 'أحسنتم' };

/** «اعتُمد 12 درساً في 5 مواد · انضم 3 أعضاء», or null for a quiet week. */
export function weekLines(week) {
  if (!week) return [];
  const lines = [];
  if (week.lessons > 0) {
    lines.push(`اعتُمد ${arCount(week.lessons, { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درساً' })}`
      + (week.subjects > 1 ? ` في ${arCount(week.subjects, { one: 'مادة', two: 'مادتين', few: 'مواد', many: 'مادة' })}` : ''));
  }
  if (week.joined > 0) {
    lines.push(`انضم ${arCount(week.joined, { one: 'عضو جديد', two: 'عضوان', few: 'أعضاء', many: 'عضواً' })}`);
  }
  return lines;
}

/** One moment, with its 👏 («أحسنتم»). Your own moment shows the count only. */
export function MomentRow({ moment, compact = false, className }) {
  const me = useContext(ContributorContext);
  const mine = !me?.id || me.role === 'admin' || (moment.people || []).includes(String(me.id));
  const [claps, setClaps] = useState(moment.claps || 0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const Icon = ICON[moment.kind] || BookCheck;

  const clap = async () => {
    setBusy(true);
    const r = await sendThanks('moment', moment.id).catch(() => ({ ok: false }));
    setBusy(false);
    if (r.ok) { setClaps((n) => n + 1); setDone(true); }
    else if (r.code === 'already') setDone(true);
  };

  return (
    <li className={cx('flex items-center gap-3 rounded-control border border-line bg-sunken', compact ? 'p-2.5' : 'p-3', className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-wash text-fg-accent">
        <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="flex flex-col gap-0.5 min-w-0 flex-1">
        <span className="t-label text-fg-strong">{moment.text}</span>
        {!compact && <span className="t-caption text-fg-subtle">{formatRelative(moment.at)}</span>}
      </span>
      {mine ? (
        claps > 0 && <span className="t-caption text-fg-subtle shrink-0">👏 {claps}</span>
      ) : (
        <button type="button" onClick={clap} disabled={busy || done} aria-pressed={done}
          className={cx('shrink-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 min-h-8 t-caption transition-colors',
            done ? 'border-line-accent text-fg-accent bg-accent-wash' : 'border-line-strong text-fg hover:bg-hover')}>
          <span aria-hidden="true">👏</span>
          {WORD[moment.kind] || 'أحسنتم'}{claps > 0 ? ` · ${claps}` : ''}
        </button>
      )}
    </li>
  );
}
