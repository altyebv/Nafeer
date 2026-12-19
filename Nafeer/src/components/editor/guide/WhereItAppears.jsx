'use client';
import { useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { WHY, feedSwitchable, firstFix, questionSurfaces } from '@/lib/basheerRules';
import { cx } from '@/components/ui';

// ─── Where a question will appear (docs/authoring-guide.md G1) ────────────────
// Canvas «Authoring help», board «Guideline, compact · question and card».
// Computed from the question's own fields and the exams the store already
// holds (lib/basheerRules.js): nothing is fetched or stored for it.

const useSurfaces = (question) => {
  const exams = useDataStore((s) => s.exams);
  return useMemo(() => questionSurfaces(question, { exams }), [question, exams]);
};

/**
 * Five dots for a question's row, in SURFACES order: filled where it will
 * appear, hollow where it will not, a warn ring where it would but for
 * something it lacks.
 */
export function SurfaceDots({ question, className }) {
  const surfaces = useSurfaces(question);
  const on = surfaces.filter((s) => s.on).map((s) => s.label);
  const label = on.length ? `يظهر في: ${on.join('، ')}` : 'لن يظهر في أي مكان';
  return (
    <span role="img" aria-label={label} title={label} className={cx('inline-flex shrink-0 gap-1', className)}>
      {surfaces.map((s) => (
        <span key={s.id} aria-hidden="true" className={cx('block w-2 h-2 rounded-full',
          s.on ? 'bg-success' : s.fix ? 'border-[1.5px] border-warn' : 'border-[1.5px] border-line-strong')} />
      ))}
    </span>
  );
}

/** A list row's marks: the dots, and the first thing the question lacks, if any. */
export function SurfaceMarks({ question }) {
  const fix = firstFix(useSurfaces(question));
  return (
    <>
      {fix && <span className="hidden sm:inline shrink min-w-0 max-w-[40%] truncate t-caption text-warn" title={fix}>{fix}</span>}
      <SurfaceDots question={question} />
    </>
  );
}

/**
 * «وين حيظهر؟» for a question being written: a pill per surface, the feed's
 * switch inside its pill (it is feedEligible), and one line for what the
 * question lacks to appear where it otherwise would.
 */
export function WhereItAppears({ question, onChange }) {
  const surfaces = useSurfaces(question);
  const switchable = feedSwitchable(question);
  // Only what the question lacks gets a line; a place that is simply not
  // this question's says why in its pill's tooltip.
  const fixes = surfaces.filter((s) => s.fix);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="t-caption text-fg-subtle me-1">وين حيظهر؟</span>
        {surfaces.map((s) => {
          const pill = cx('inline-flex items-center gap-2 h-7 px-2.5 rounded-chip border t-caption',
            s.on ? 'border-success-border bg-success-surface text-success'
              : s.fix ? 'border-dashed border-warn text-warn'
                : 'border-dashed border-line-strong text-fg-subtle');
          if (s.id === 'feed' && switchable) {
            return (
              <button key={s.id} type="button" role="switch" aria-checked={!!question.feedEligible}
                title={WHY['question.feedEligible']}
                onClick={() => onChange({ ...question, feedEligible: !question.feedEligible })}
                className={cx(pill, 'hover:border-line-accent')}>
                {s.label}
                <span aria-hidden="true" className={cx('relative inline-block w-6 h-3.5 rounded-full transition-colors',
                  question.feedEligible ? 'bg-success' : 'bg-line-strong')}>
                  <span className={cx('absolute top-0.5 w-2.5 h-2.5 rounded-full bg-page transition-all',
                    question.feedEligible ? 'end-0.5' : 'start-0.5')} />
                </span>
              </button>
            );
          }
          return <span key={s.id} className={pill} title={s.reason || undefined}>{s.label}</span>;
        })}
      </div>
      {fixes.length > 0 && (
        <p className="t-caption text-warn">{fixes.map((s) => `${s.label}: ${s.reason}`).join(' · ')}</p>
      )}
    </div>
  );
}
