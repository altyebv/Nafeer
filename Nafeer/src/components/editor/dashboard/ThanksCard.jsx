'use client';
import { useState } from 'react';
import { HandHeart } from 'lucide-react';
import { Card } from '@/components/ui';
import { formatNumber, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── «شكر وصلك» (docs/together.md C0) ─────────────────────────────────────────
// Colleagues' thanks from the last 30 days, read with the dashboard's own
// request (/api/contributors/activity). Each line can be hidden from the
// profile's count. Students' «شكراً» from Basheer joins here once the counts
// come back (open decision 6). Nothing at all is shown before the first one.

const KIND = { block: 'قطعة', section: 'قسم', moment: 'لحظة' };

async function setHidden(id, hidden) {
  const res = await fetch('/api/thanks', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, hidden }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
}

export function ThanksCard({ thanks }) {
  const [hidden, setHiddenMap] = useState({});
  if (!thanks?.count) return null;

  const toggle = async (t) => {
    const next = !(hidden[t.id] ?? t.hidden);
    setHiddenMap((m) => ({ ...m, [t.id]: next }));
    try { await setHidden(t.id, next); } catch { setHiddenMap((m) => ({ ...m, [t.id]: !next })); }
  };

  return (
    <Card padding="lg" title="شكر وصلك" actions={<span className="t-caption text-fg-subtle">آخر 30 يوماً</span>}>
      <ul className="flex flex-col gap-3">
        {thanks.items.map((t) => {
          const isHidden = hidden[t.id] ?? t.hidden;
          const subject = SUBJECTS_BY_ID[t.fromSubject]?.nameAr;
          return (
            <li key={t.id} className={`flex flex-col gap-1.5 p-3 rounded-control bg-sunken ${isHidden ? 'opacity-60' : ''}`}>
              {t.label && (
                <p className="t-caption text-fg-muted border-s-2 border-accent ps-2 line-clamp-2">
                  {KIND[t.kind] ? `${KIND[t.kind]}: ` : ''}«{t.label}»
                </p>
              )}
              {t.text
                ? <p className="read t-body text-fg-strong">{t.text}</p>
                : t.kind === 'moment'
                  ? <p className="t-label font-normal text-fg">👏 صفّق لك</p>
                  : <p className="t-label font-normal text-fg inline-flex items-center gap-1.5"><HandHeart size={14} aria-hidden="true" className="text-fg-accent" /> شكرك على هذا</p>}
              <span className="flex items-center gap-2 flex-wrap t-caption text-fg-subtle">
                <span>{t.from}{subject ? ` · ${subject}` : ''} · {formatRelative(t.at)}</span>
                <span className="flex-1" />
                <button type="button" onClick={() => toggle(t)} className="underline underline-offset-2 hover:text-fg">
                  {isHidden ? 'أظهره في ملفي' : 'أخفِه من ملفي'}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {thanks.count > thanks.items.length && (
        <p className="mt-3 t-caption text-fg-subtle">و{formatNumber(thanks.count - thanks.items.length)} غيرها هذا الشهر.</p>
      )}
    </Card>
  );
}
