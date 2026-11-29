'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { Card, cx } from '@/components/ui';
import { useDataStore } from '@/store/dataStore';
import { NAV_BY_ID } from '@/components/editor/layout/nav';
import { lessonState } from '@/lib/board';
import { formatNumber, formatRelative } from '@/lib/format';
import { teamLine, weekEventText, weekWho } from '@/lib/subjectWeekText';

// ─── «… · نبنيها معاً»: the subject, as everyone's shared work ─────────────────
// One number (lessons approved for students), one bar of where the rest
// stand, and the subject's week from the activity request (lib/subjectWeek.js).
// Every member and the lead see the same card.

const PARTS = [
  { id: 'approved', label: 'معتمد',        bar: 'bg-success' },
  { id: 'review',   label: 'قيد المراجعة', bar: 'bg-info' },
  { id: 'writing',  label: 'قيد الكتابة',  bar: 'bg-accent' },
  { id: 'open',     label: 'بلا صاحب',     bar: 'bg-hover border border-line-strong' },
];

const PART_OF = { approved: 'approved', submitted: 'review', returned: 'writing', progress: 'writing', claimed: 'writing', available: 'open' };

function useSubjectParts() {
  const { subject, lessons } = useDataStore(useShallow((s) => ({ subject: s.subject, lessons: s.lessons })));
  return useMemo(() => {
    if (!subject) return null;
    const counts = { approved: 0, review: 0, writing: 0, open: 0 };
    for (const l of lessons) {
      const part = PART_OF[lessonState(l)];
      if (part) counts[part] += 1;
    }
    const total = counts.approved + counts.review + counts.writing + counts.open;
    return { subject, counts, total };
  }, [subject, lessons]);
}

function Face({ face }) {
  const base = 'w-8 h-8 rounded-full border-2 border-raised flex items-center justify-center t-caption font-bold -ms-2 first:ms-0';
  if (face.avatarUrl) return <img src={face.avatarUrl} alt="" title={face.name} className={cx(base, 'object-cover')} />;
  return (
    <span title={face.me ? 'أنت' : face.name} className={cx(base, face.me ? 'bg-accent-wash text-fg-accent' : 'bg-hover text-fg-accent')}>
      {face.me ? 'أنت' : [...String(face.name || 'م').trim()][0]}
    </span>
  );
}

export function SubjectCard({ team, showTeam = false }) {
  const parts = useSubjectParts();
  if (!parts || !parts.total) return null;
  const { subject, counts, total } = parts;
  const name = subject.nameAr || subject.name;

  return (
    <Card padding="lg" title={`${name} · نبنيها معاً`}
      actions={<Link href={NAV_BY_ID.lessons.href} className="inline-flex items-center gap-1 t-label text-fg-accent hover:underline">كل الدروس <ArrowLeft size={14} aria-hidden="true" /></Link>}>
      <p className="flex items-baseline gap-2.5 flex-wrap">
        <span className="text-4xl font-ui font-bold text-fg-strong tabular-nums leading-none">{formatNumber(counts.approved)}</span>
        <span className="t-ui font-normal text-fg-muted">من {formatNumber(total)} درساً معتمدة للطلاب</span>
      </p>

      <div className="flex h-3 mt-4 rounded-chip overflow-hidden bg-hover" role="img"
        aria-label={PARTS.map((p) => `${counts[p.id]} ${p.label}`).join('، ')}>
        {PARTS.slice(0, 3).map((p) => counts[p.id] > 0 && (
          <span key={p.id} className={p.bar} style={{ width: `${(counts[p.id] / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 t-caption text-fg-muted">
        {PARTS.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cx('w-2.5 h-2.5 rounded-[3px]', p.bar)} />{p.label} <span className="tabular-nums">{formatNumber(counts[p.id])}</span>
          </li>
        ))}
      </ul>

      {team && (showTeam || team.events.length > 0) && (
        <div className="mt-5 pt-4 border-t border-line flex flex-col gap-3">
          {showTeam && team.members > 0 && (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="flex">{team.faces.map((f, i) => <Face key={i} face={f} />)}</span>
              <span className="t-label font-normal text-fg">
                {teamLine(name, team.members)}
                {team.lead && <span className="text-fg-muted"> القيادة: {team.lead.split(' ')[0]}</span>}
              </span>
            </div>
          )}
          {team.events.length > 0 && (
            <>
              <h3 className="t-label text-fg-muted">هذا الأسبوع في {name}</h3>
              <ul className="flex flex-col gap-2.5">
                {team.events.map((e, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 t-label font-normal text-fg">
                    <span><strong className="font-semibold text-fg-strong">{weekWho(e)}</strong> · {weekEventText(e)}</span>
                    <span className="t-caption text-fg-subtle shrink-0">{formatRelative(e.at)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
