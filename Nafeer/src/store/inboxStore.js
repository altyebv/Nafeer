'use client';
import { create } from 'zustand';

/**
 * INBOX STORE (docs/notifications.md N1)
 * ─────────────────────────────────────────────────────────────────────────────
 * The bell's dot and the drawer's list, shared by the sidebar (desktop), the
 * bottom bar (phone) and the dashboard, which refreshes the dot from the
 * request it already makes.
 *
 * `unread` starts from the editor layout's read. Opening the drawer is the one
 * request (GET /api/notifications), and it marks everything seen. With no dot
 * since, reopening shows the list already loaded instead of asking again.
 */
export const useInboxStore = create((set, get) => ({
  unread:  false,
  open:    false,
  items:   null,     // null until first opened
  seenAt:  null,     // before the last opening: what was new then
  loading: false,
  error:   false,

  setUnread: (unread) => set({ unread: !!unread }),

  openInbox: async () => {
    set({ open: true });
    const { unread, items, loading } = get();
    if (loading || (items && !unread)) return;
    set({ loading: true, error: false });
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'failed');
      set({ items: json.data.items, seenAt: json.data.seenAt, unread: false, loading: false });
    } catch {
      set({ loading: false, error: true });
    }
  },

  close: () => set({ open: false }),
}));
