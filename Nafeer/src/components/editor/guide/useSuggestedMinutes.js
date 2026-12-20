'use client';
import { useEffect, useMemo, useRef } from 'react';
import { choose, isSuggested, suggestMinutes } from '@/lib/basheerRules';
import { useGuide } from './useGuide';

/**
 * A lesson's minutes while the guide is on (docs/authoring-guide.md G2).
 * Until the author sets them they are Nafeer's suggestion from the lesson's
 * blocks, and follow the content as it is written. The stored value catches
 * up when an edit in this visit changes the suggestion, riding on the save
 * that edit makes anyway, so opening a lesson never writes to it.
 *
 * @param {{ editable?: boolean, loaded?: boolean }} [opts]  loaded: the lesson's own content is in the store
 * @returns {{ minutes: number, suggested: boolean, set: (n: number) => void }}
 */
export function useSuggestedMinutes(lesson, blocks, updateLesson, { editable = true, loaded = true } = {}) {
  const { on } = useGuide();
  const suggested = on && !!lesson && isSuggested(lesson, 'estimatedMinutes', 'lesson');
  const suggestion = useMemo(() => suggestMinutes(blocks), [blocks]);

  // The suggestion once the lesson's content arrived: a different one later
  // means it was edited here.
  const lessonId = lesson?.id;
  const first = useRef({ id: null, value: null });
  if (first.current.id !== lessonId) first.current = { id: lessonId, value: null };
  if (loaded && first.current.value === null) first.current.value = suggestion;
  const stored = lesson?.estimatedMinutes;
  const chosen = lesson?.chosen;
  useEffect(() => {
    if (!suggested || !editable || first.current.value === null || suggestion === first.current.value || suggestion === stored) return;
    // A lesson from before the guide has no `chosen`; writing one keeps the
    // new number counted as a suggestion, not as the author's.
    updateLesson(lessonId, { estimatedMinutes: suggestion, chosen: Array.isArray(chosen) ? chosen : [] });
  }, [suggested, editable, suggestion, stored, lessonId, chosen, updateLesson]);

  return {
    minutes: suggested ? suggestion : (stored || 15),
    suggested,
    set: (n) => updateLesson(lessonId, on
      ? { estimatedMinutes: n, chosen: choose(lesson, 'estimatedMinutes', 'lesson') }
      : { estimatedMinutes: n }),
  };
}
