'use client';
import { create } from 'zustand';
import { entryFromDraft } from '@/shared/widgets';

// ─── widgetStore: what the editor knows about widgets (C5) ───────────────────
//   catalogue  widget-kit/catalogue.json, loaded on the first widget block
//   min        the manifest's minVersionCode: undefined (not asked yet),
//              null (unknown), or a number. Asked once per session.
//   requests   the lesson's widget requests by block id, from the lesson GET
//   drafts     a draft widget's entry and files, by need id, read when the
//              author tries or sets it up
//   stage      the widget the open block shows in the side column, if any

let catalogueLoad = null;

async function call(url) {
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الاتصال بالخادم');
  return json.data;
}

export const useWidgetStore = create((set, get) => ({
  catalogue: null,
  min: undefined,
  requests: {},
  drafts: {},
  stage: null,

  loadCatalogue() {
    if (get().catalogue) return Promise.resolve(get().catalogue);
    catalogueLoad ||= import('../../widget-kit/catalogue.json').then((m) => {
      const c = m.default || m;
      set({ catalogue: c });
      return c;
    });
    return catalogueLoad;
  },

  loadMin() {
    if (get().min !== undefined) return;
    set({ min: null });
    call('/api/widgets?min=1').then((d) => set({ min: d.minVersionCode ?? null })).catch(() => {});
  },

  setRequests(list = []) {
    set({ requests: Object.fromEntries(list.filter((r) => r.blockId).map((r) => [r.blockId, r])) });
  },
  setRequest(blockId, r) {
    set((s) => ({ requests: { ...s.requests, [blockId]: r } }));
  },

  /** A draft's entry and files (once per need); null when not readable. */
  async loadDraft(needId, { fresh = false } = {}) {
    if (!needId) return null;
    if (!fresh && get().drafts[needId] !== undefined) return get().drafts[needId];
    try {
      const d = await call(`/api/widgets?code=${encodeURIComponent(needId)}`);
      const draft = d.code ? {
        name: d.code.name, status: d.code.status, files: d.code.files,
        entry: entryFromDraft(d.code.name, d.code.files.json),
      } : null;
      set((s) => ({ drafts: { ...s.drafts, [needId]: draft } }));
      return draft;
    } catch {
      set((s) => ({ drafts: { ...s.drafts, [needId]: null } }));
      return null;
    }
  },

  setStage(stage) { set({ stage }); },
  clearStage(blockId) {
    if (!blockId || get().stage?.blockId === blockId) set({ stage: null });
  },
}));
