'use client';
import { useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { lessonReadiness } from '@/lib/lessonReadiness';

// ─── The subject's lessons, unit by unit, with their readiness ────────────────
// Read from the stores the editor already loaded — no request. The dashboard's
// «الآن» card (dashboard/NowCard.jsx) picks the next step from it.

export function useSubjectProgress() {
  const { subject, units, lessons, sections, blocks, questions, feedItems } = useDataStore(
    useShallow((s) => ({ subject: s.subject, units: s.units, lessons: s.lessons, sections: s.sections, blocks: s.blocks, questions: s.questions, feedItems: s.feedItems })),
  );
  return useMemo(() => {
    if (!subject) return null;
    const stores = { sections, blocks, questions, feedItems };
    const sortedUnits = [...units].sort((a, b) => a.order - b.order);
    const rows = sortedUnits.map((u, i) => {
      const ls = lessons.filter((l) => l.unitId === u.id).sort((a, b) => a.order - b.order)
        .map((l, li) => ({ lesson: l, n: li + 1, r: lessonReadiness(l, stores) }));
      return {
        unit: u, n: i + 1, lessons: ls,
        ready: ls.filter((x) => x.r.done === 6).length,
        started: ls.filter((x) => x.r.counts.sections > 0).length,
      };
    });
    return { subject, rows, all: rows.flatMap((u) => u.lessons.map((x) => ({ ...x, unitN: u.n }))) };
  }, [subject, units, lessons, sections, blocks, questions, feedItems]);
}
