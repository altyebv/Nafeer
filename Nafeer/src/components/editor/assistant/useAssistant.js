'use client';
import { useCallback, useEffect, useMemo } from 'react';
import { readData } from '@/store/dataStore';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import { useBlockFocus } from '@/store/blockFocusStore';
import { useAssistantStore } from '@/store/assistantStore';
import { isReply, nameKey, readReply } from '@/lib/assistant/readReply';

// ─── The assistant's drafts, read and added ───────────────────────────────────
// Adding a draft is the same as writing it by hand: the store actions and the
// saves the editor already makes (lib/assistant/readReply.js builds the shape).

const NONE = [];
const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** The lesson's drafts of one place. */
export function useDrafts(lessonId, place) {
  const all = useAssistantStore((s) => s.drafts[lessonId]) || NONE;
  return useMemo(() => all.filter((d) => d.place === place), [all, place]);
}

/** Reads pasted text for this lesson; false when it is not a Nafeer reply. */
export function takeReply(text, lessonId) {
  if (!isReply(text)) return false;
  const { concepts, questions, lessons } = readData();
  const result = readReply(text, {
    concepts, questions, lessonId, unitId: lessons.find((l) => l.id === lessonId)?.unitId || null,
  });
  const store = useAssistantStore.getState();
  if (result.error) {
    // Say what went wrong where the author copied from.
    useAssistantStore.setState({ panel: { ...(store.panel || { lessonId, place: result.place, target: {}, key: result.place }), error: result.error } });
    return true;
  }
  store.receive(lessonId, result);
  return result.place;
}

/**
 * Ctrl+V anywhere in the lesson reads a tagged reply; any other paste stays a
 * normal paste. [onPlace] shows where the drafts landed.
 */
export function useReplyPaste(lessonId, enabled, onPlace) {
  useEffect(() => {
    if (!enabled || !lessonId) return undefined;
    const onPaste = (e) => {
      const taken = takeReply(e.clipboardData?.getData('text/plain') || '', lessonId);
      if (!taken) return;
      e.preventDefault();
      e.stopPropagation();
      if (taken !== true) onPlace?.(taken);
    };
    document.addEventListener('paste', onPaste, true);
    return () => document.removeEventListener('paste', onPaste, true);
  }, [lessonId, enabled, onPlace]);
}

export function useAddDrafts(lessonId, subjectId) {
  const { syncConcept, syncQuestion, syncFeedItem } = useAtlasSync();
  const remove = useCallback((ids) => useAssistantStore.getState().removeDrafts(lessonId, ids), [lessonId]);

  /** The ids for the concepts a draft names that don't exist yet, created once each. */
  const createConcepts = useCallback(async (names = []) => {
    const ids = [];
    for (const titleAr of names) {
      const { concepts, addConcept } = readData();
      const known = concepts.find((c) => nameKey(c.titleAr) === nameKey(titleAr));
      if (known) { ids.push(known.id); continue; }
      const id = newId('concept');
      addConcept({
        id, titleAr, type: 'DEFINITION', definition: '', shortDefinition: '', formula: '', tagIds: [], difficulty: 1,
        subjectId: subjectId || undefined, usage: { lessonIds: [], feed: 0 },
      });
      // The server should know the concept before anything links to it.
      if (subjectId) await syncConcept(id, subjectId)?.catch?.(() => {});
      ids.push(id);
    }
    return ids;
  }, [subjectId, syncConcept]);

  const addQuestion = useCallback(async (d) => {
    remove([d.id]);
    const added = await createConcepts(d.newConcepts);
    const id = newId('q');
    readData().addQuestion({
      ...d.data, id, conceptIds: [...d.data.conceptIds, ...added], subjectId: subjectId || undefined,
    });
    if (subjectId) syncQuestion(id, subjectId)?.catch?.(() => {});
  }, [createConcepts, remove, subjectId, syncQuestion]);

  const addCard = useCallback(async (d) => {
    remove([d.id]);
    const added = await createConcepts(d.newConcepts);
    const id = newId('feed');
    readData().addFeedItem({
      ...d.data, id, conceptId: d.data.conceptId || added[0] || null,
      subjectId: subjectId || undefined, atlasStatus: 'draft',
    });
    if (subjectId) syncFeedItem(id, subjectId)?.catch?.(() => {});
  }, [createConcepts, remove, subjectId, syncFeedItem]);

  /** A block into [sectionId], or over the block it rewrites. */
  const addBlock = useCallback((d, sectionId, { edit = false } = {}) => {
    const { blocks, updateBlock, addBlock: add } = readData();
    const { type, content, caption, metadata } = d.data;
    let id = d.target?.blockId;
    if (id && blocks.some((b) => b.id === id)) updateBlock(id, { type, content, caption, metadata });
    else {
      id = newId('block');
      add({ id, sectionId, type, content, caption, metadata, conceptRef: null });
    }
    remove([d.id]);
    if (edit) useBlockFocus.getState().open(id);
  }, [remove]);

  /** A whole section, or its blocks into the empty section it was asked for. */
  const addSection = useCallback(async (d, { partIndex = 0 } = {}) => {
    remove([d.id]);
    const added = await createConcepts(d.newConcepts);
    const { sections, addSection: add, addBlock: block, updateSection } = readData();
    const conceptIds = [...d.data.conceptIds, ...added];
    const existing = sections.find((s) => s.id === d.target?.sectionId);
    let sectionId = existing?.id;
    if (existing) {
      updateSection(existing.id, {
        ...((!existing.title || /^قسم( جديد| \d+)?$/.test(existing.title.trim())) && d.data.title && { title: d.data.title }),
        ...((!existing.kind || existing.kind === 'GENERAL') && { kind: d.data.kind }),
        conceptIds: [...new Set([...(existing.conceptIds || []), ...conceptIds])],
      });
    } else {
      sectionId = newId('sec');
      add({ id: sectionId, lessonId, title: d.data.title || 'قسم جديد', kind: d.data.kind, conceptIds, learningType: 'UNDERSTANDING', partIndex });
    }
    d.data.blocks.forEach((b) => block({ ...b, id: newId('block'), sectionId, conceptRef: null }));
  }, [createConcepts, lessonId, remove]);

  return { addQuestion, addCard, addBlock, addSection, createConcepts, remove };
}
