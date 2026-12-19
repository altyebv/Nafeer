'use client';
import { useCallback, useContext } from 'react';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { WHY } from '@/lib/basheerRules';

// ─── useGuide ─────────────────────────────────────────────────────────────────
// Whether the authoring guide is on (docs/authoring-guide.md): the founder's
// switch in SiteSettings, read by the editor layout with the reads it already
// makes, so this costs no request. Off outside the editor's layout (the admin
// dashboard embeds the lesson editor without it).
//
//   const { on, why } = useGuide();
//   <Field label="…" why={why('question.explanation')}>
//
// `why(key)` is the «ليه؟» line while the guide is on, undefined while it is
// off, so a call site passes it straight to Field.

export function useGuide() {
  const on = !!useContext(ContributorContext)?.guide;
  const why = useCallback((key) => (on ? WHY[key] : undefined), [on]);
  return { on, why };
}
