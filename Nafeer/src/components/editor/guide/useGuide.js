'use client';
import { createElement, useCallback, useContext } from 'react';
import Link from 'next/link';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { WHY, referenceAnchor } from '@/lib/basheerRules';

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
// off, so a call site passes it straight to Field. `explain(key)` is the same
// line with «اعرف أكثر» to its paragraph on the reference page; use it where
// the line is shown, and `why` where it must be plain text (a title, a
// placeholder).

export function useGuide() {
  const on = !!useContext(ContributorContext)?.guide;
  const why = useCallback((key) => (on ? WHY[key] : undefined), [on]);
  const explain = useCallback((key) => (on ? createElement('span', null, WHY[key], ' ', createElement(Link, {
    href: `/editor/guide?tab=basheer#${referenceAnchor(key)}`,
    className: 'text-fg-accent hover:underline whitespace-nowrap',
    // Keeps the field focused, so the line is still there for the click.
    onMouseDown: (e) => e.preventDefault(),
  }, 'اعرف أكثر')) : undefined), [on]);
  return { on, why, explain };
}
