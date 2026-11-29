import { create } from 'zustand';

// ─── Which block of the lesson is open for editing ────────────────────────────
// One at a time: opening a block closes the one that was open. Blocks save as
// they change, so closing loses nothing; a checkpoint keeps its unsaved draft
// (blocks/CheckpointEditor.jsx). Keys are block ids, or `q:<questionId>` for a
// checkpoint no block places yet. Not persisted.

export const useBlockFocus = create((set, get) => ({
  activeId: null,
  open:  (id) => set({ activeId: id }),
  close: (id) => { if (get().activeId === id) set({ activeId: null }); },
  // An empty block opens on load, but only the first: a page of empty blocks
  // must not open them all.
  claimIfFree: (id) => { if (!get().activeId) set({ activeId: id }); },
  reset: () => set({ activeId: null }),
}));
