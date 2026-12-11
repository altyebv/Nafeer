'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui';
import { MomentRow, weekLines } from './Moments';

// ─── «المسيرة هذا الأسبوع» on the dashboard (docs/together.md C1) ─────────────
// What the other teams are doing, above your own work: the week in a line and
// the newest moments, linking to the full page. The snapshot rides on the
// dashboard's own request (/api/contributors/activity). On a phone only the
// newest moment shows. No personal numbers, no comparison.

const SHOWN = 3;
const COLS = ['', 'grid-cols-1', 'grid-cols-1 lg:grid-cols-2', 'grid-cols-1 lg:grid-cols-3'];

export function CommunityStrip({ community }) {
  if (!community) return null;
  const lines = weekLines(community.week);
  const moments = community.moments || [];
  if (!lines.length && !moments.length) return null;

  return (
    <Card padding="md" aria-label="المسيرة"
      title="المسيرة هذا الأسبوع"
      actions={(
        <Link href="/editor/together" className="inline-flex items-center gap-1 t-label text-fg-accent hover:underline underline-offset-4">
          المسيرة كاملة <ArrowLeft size={14} aria-hidden="true" />
        </Link>
      )}>
      <div className="flex flex-col gap-3">
        {lines.length > 0 && <p className="t-body text-fg-muted">{lines.join(' · ')}</p>}
        {moments.length > 0 && (
          <ul className={`grid gap-2 ${COLS[Math.min(moments.length, SHOWN)]}`}>
            {moments.slice(0, SHOWN).map((m, i) => (
              <MomentRow key={m.id} moment={m} compact className={i > 0 ? 'hidden lg:flex' : undefined} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
