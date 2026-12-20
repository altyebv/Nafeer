import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ─── The assistant's requests and drafts ──────────────────────────────────────
// Kept in this browser only, per lesson (decided 2026-12-20): nothing reaches
// the server until the author adds it, and it then goes the normal way.
//
//   pending  a copied prompt still waiting for its reply, by place key
//   drafts   what a reply brought, until added or dismissed
//   skipped  what the chat said it could not write, by place
//   panel    the open dialog (not persisted)

const without = (object, key) => {
  const next = { ...object };
  delete next[key];
  return next;
};

/** A place's key: one request per place (and per section or block) at a time. */
export const placeKey = (place, target = {}) => {
  if (place === 'block') return target.blockId ? `rewrite:${target.blockId}` : `block:${target.sectionId}`;
  if (place === 'section') return target.sectionId ? `fill:${target.sectionId}` : `section:${target.partIndex ?? 0}`;
  return place;
};

export const useAssistantStore = create(
  persist(
    (set, get) => ({
      pending: {},
      drafts: {},
      skipped: {},
      panel: null,   // { lessonId, place, key, target, error? }

      openPanel: (lessonId, place, target = {}) => set({ panel: { lessonId, place, target, key: placeKey(place, target) } }),
      closePanel: () => set({ panel: null }),

      copied: (lessonId, { place, key, target, ask }) => set((s) => ({
        pending: { ...s.pending, [lessonId]: { ...s.pending[lessonId], [key]: { place, key, target, ask, at: Date.now() } } },
      })),
      cancel: (lessonId, key) => set((s) => ({
        pending: { ...s.pending, [lessonId]: without(s.pending[lessonId] || {}, key) },
      })),

      /** A read reply: its drafts land where the latest request of that kind was copied from. */
      receive: (lessonId, result) => {
        const waiting = Object.values(get().pending[lessonId] || {})
          .filter((p) => p.place === result.place).sort((a, b) => b.at - a.at)[0];
        if (!result.drafts.length && !result.skipped.length) return;
        const drafts = result.drafts.map((d) => ({ ...d, target: waiting?.target || {} }));
        set((s) => ({
          drafts: { ...s.drafts, [lessonId]: [...(s.drafts[lessonId] || []), ...drafts] },
          skipped: { ...s.skipped, [lessonId]: { ...s.skipped[lessonId], [result.place]: result.skipped } },
          pending: waiting ? { ...s.pending, [lessonId]: without(s.pending[lessonId], waiting.key) } : s.pending,
          panel: null,
        }));
      },

      removeDrafts: (lessonId, ids) => set((s) => ({
        drafts: { ...s.drafts, [lessonId]: (s.drafts[lessonId] || []).filter((d) => !ids.includes(d.id)) },
      })),
      clearSkipped: (lessonId, place) => set((s) => ({
        skipped: { ...s.skipped, [lessonId]: without(s.skipped[lessonId] || {}, place) },
      })),
    }),
    {
      name: 'nafeer-assistant',
      partialize: (s) => ({ pending: s.pending, drafts: s.drafts, skipped: s.skipped }),
    },
  ),
);
