'use client';
import { useEffect } from 'react';
import { useFeedStore } from '@/store/feedStore';

// ─── useSubjectFeedItems ──────────────────────────────────────────────────────
// The editor used to have no way to read feed cards from the server: the store
// held only cards made in this browser (persisted locally), so the feed page
// and a lesson's feed tab missed every card a teammate wrote. This loads a
// subject's cards once per page session — one request, made only where cards
// are shown (the feed page, the lesson editor), not on every subject load.
//
// The server is the truth for that subject: its cards replace the local ones;
// other subjects' cards are left as they are.

const loaded = new Set();

export const feedItemFromServer = (f) => ({
  id:              f.contentId,
  subjectId:       f.subjectId,
  conceptId:       f.conceptContentId  || null,
  lessonId:        f.lessonContentId   || null,
  unitId:          f.unitContentId     || null,
  questionId:      f.questionContentId || null,
  type:            f.type,
  contentAr:       f.contentAr         || '',
  contentEn:       f.contentEn         || null,
  back:            f.back              || null,
  imageUrl:        f.imageUrl          || null,
  interactionType: f.interactionType   || null,
  correctAnswer:   f.correctAnswer     || null,
  options:         f.options           || null,
  explanation:     f.explanation       || null,
  priority:        f.priority          || 1,
  order:           f.order             || 0,
  atlasStatus:     f.status            || 'draft',
});

export function useSubjectFeedItems(subjectId) {
  useEffect(() => {
    if (!subjectId || loaded.has(subjectId)) return;
    loaded.add(subjectId);
    fetch(`/api/content/feed-items?subjectId=${encodeURIComponent(subjectId)}`)
      .then((r) => r.json())
      .then((json) => {
        if (!json.ok || !Array.isArray(json.data)) throw new Error(json.error || 'load failed');
        const fromServer = json.data.map(feedItemFromServer);
        const others = useFeedStore.getState().feedItems.filter((f) => f.subjectId && f.subjectId !== subjectId);
        useFeedStore.getState().loadFeedItems([...others, ...fromServer]);
      })
      .catch((e) => {
        loaded.delete(subjectId);   // try again on the next visit
        console.warn('[useSubjectFeedItems]', e.message);
      });
  }, [subjectId]);
}
