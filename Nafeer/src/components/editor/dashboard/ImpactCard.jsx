'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ActivityGraph, Card } from '@/components/ui';
import { formatNumber } from '@/lib/format';

// ─── «أثرك»: three numbers that mean something, and the graph ─────────────────
// It used to be a summary bar, six stat cards and a graph with its own four
// numbers. Blocks, edits and the rest live on the public profile now. With
// nothing yet, it says what will appear here instead of showing zeros.

const NUMBERS = [
  { key: 'lessonsCreated',   label: 'دروس كتبتها' },
  { key: 'publishedLessons', label: 'وصلت الطلاب', tone: 'text-success' },
  { key: 'questionsAdded',   label: 'سؤالاً' },
];

export function ImpactCard({ stats = {}, activity, username }) {
  const any = NUMBERS.some((n) => stats[n.key] > 0) || activity?.summary?.activeDays > 0;
  const profile = username ? `/contributor/${encodeURIComponent(username)}` : null;

  if (!any) {
    return (
      <Card padding="lg" title="أثرك" className="border-dashed">
        <p className="t-body text-fg-muted">هنا يظهر ما تبنيه: أول درس تكتبه، وأول سؤال تضيفه، وكل يوم تشتغل فيه.</p>
        <p className="mt-2 t-label font-normal text-fg-subtle">لا أرقام بعد، وهذا طبيعي في البداية.</p>
      </Card>
    );
  }

  return (
    <Card padding="lg" title="أثرك">
      <dl className="grid grid-cols-3 gap-2.5 text-center">
        {NUMBERS.map((n) => (
          <div key={n.key} className="flex flex-col-reverse gap-0.5 rounded-control bg-sunken px-1.5 py-3">
            <dt className="t-caption text-fg-muted">{n.label}</dt>
            <dd className={`t-h2 font-ui tabular-nums ${n.tone || 'text-fg-strong'}`}>{formatNumber(stats[n.key] || 0)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5">
        <ActivityGraph days={activity?.days} summary={activity?.summary} loading={!activity} weeks={16} showSummary={false} />
      </div>
      {profile && (
        <div className="mt-4 pt-4 border-t border-line flex items-center justify-between gap-3 t-label">
          <span className="font-normal text-fg-muted">إحصائياتك كاملة في ملفك</span>
          <Link href={profile} target="_blank" className="inline-flex items-center gap-1 text-fg-accent hover:underline">ملفي العام <ArrowLeft size={14} aria-hidden="true" /></Link>
        </div>
      )}
    </Card>
  );
}
