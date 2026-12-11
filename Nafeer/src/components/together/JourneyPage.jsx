'use client';
import { Quote } from 'lucide-react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { arCount, formatNumber, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { MomentRow, weekLines } from './Moments';

// ─── «المسيرة»: the whole book being written (docs/together.md C1) ────────────
// Every subject as a bar of lessons approved out of planned (the TOC import
// gives "planned"), in book order, never sorted by progress. Your subject
// carries a small word, not another colour. Beside it: moments with their 👏,
// the week in plain lines, and one line from each team's leads.

function SubjectBar({ s, mine }) {
  const pct = s.planned ? Math.min(100, Math.round((s.approved / s.planned) * 100)) : 0;
  return (
    <li className="flex flex-col gap-1.5 p-3 rounded-control border border-line bg-sunken">
      <span className="flex items-center gap-2">
        <span className="t-label text-fg-strong">{s.name}</span>
        {mine && <Badge size="sm" tone="accent">مادتك</Badge>}
        <span className="flex-1" />
        <span className="t-caption text-fg-subtle tabular-nums" dir="ltr">{formatNumber(s.approved)} / {formatNumber(s.planned)}</span>
      </span>
      <svg role="img" aria-label={`${s.approved} من ${s.planned} معتمدة`} className="block h-2 w-full overflow-hidden rounded-full" preserveAspectRatio="none">
        <rect width="100%" height="100%" className="fill-hover" />
        {pct > 0 && <rect x={`${100 - pct}%`} width={`${pct}%`} height="100%" rx="4" className="fill-accent" />}
      </svg>
    </li>
  );
}

export default function JourneyPage({ community, subjectId }) {
  const subjects = community?.subjects || [];
  const approved = subjects.reduce((n, s) => n + s.approved, 0);
  const planned = subjects.reduce((n, s) => n + s.planned, 0);
  const lines = weekLines(community?.week);
  const moments = community?.moments || [];
  const leadLines = community?.leadLines || [];

  return (
    <EditorPage width="content" className="flex flex-col gap-5 font-ui">
      <PageHeader title="المسيرة"
        description={planned
          ? `الكتاب يُكتب: ${arCount(approved, { one: 'درس واحد معتمد', two: 'درسان معتمدان', few: 'دروس معتمدة', many: 'درساً معتمداً' })} من ${formatNumber(planned)}`
          : 'ما تبنيه الفرق كلها، مادة مادة.'} />

      {!subjects.length && !moments.length ? (
        <EmptyState title="لا شيء بعد" description="حين تُخطَّط الدروس وتُعتمد، تظهر هنا مسيرة كل المواد." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-5 items-start">
          <Card padding="lg" title="المواد" actions={<span className="t-caption text-fg-subtle">بترتيب الكتاب</span>}>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {subjects.map((s) => <SubjectBar key={s.id} s={s} mine={s.id === subjectId} />)}
            </ul>
          </Card>

          <div className="flex flex-col gap-5">
            {moments.length > 0 && (
              <Card padding="lg" title="لحظات" actions={<span className="t-caption text-fg-subtle">آخر 30 يوماً</span>}>
                <ul className="flex flex-col gap-2">
                  {moments.map((m) => <MomentRow key={m.id} moment={m} />)}
                </ul>
              </Card>
            )}

            {lines.length > 0 && (
              <Card padding="lg" title="هذا الأسبوع">
                <ul className="flex flex-col gap-1.5 list-disc ps-5 t-body text-fg">
                  {lines.map((l) => <li key={l}>{l}</li>)}
                </ul>
              </Card>
            )}

            {leadLines.length > 0 && (
              <Card padding="lg" title="من القادة">
                <ul className="flex flex-col gap-3">
                  {leadLines.map((l) => (
                    <li key={l.id} className="flex flex-col gap-1 border-s-2 border-line-accent ps-3">
                      <p className="read t-body text-fg-strong">
                        <Quote size={12} aria-hidden="true" className="inline me-1 text-fg-accent" />{l.text}
                      </p>
                      <span className="t-caption text-fg-subtle">
                        {l.by} · {SUBJECTS_BY_ID[l.subjectId]?.nameAr || ''} · {formatRelative(l.at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}
    </EditorPage>
  );
}
