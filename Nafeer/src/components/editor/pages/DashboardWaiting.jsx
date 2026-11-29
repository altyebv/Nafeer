'use client';
import { useMemo } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { waitingItems } from '@/lib/waiting';

// ─── What is waiting for the member ───────────────────────────────────────────
// The rules are lib/waiting.js. Reads the stores the editor already loaded; the
// dashboard's «الآن» card and the sidebar's home badge use the same hook.

/** The member whose list this is: nobody for the owner viewing the editor. */
export const waitingOwner = (contributor) =>
  (contributor?.role === 'admin' || !contributor?.id ? null : String(contributor.id));

export function useWaiting(me) {
  const lessons = useDataStore(useShallow((s) => s.lessons));
  return useMemo(() => waitingItems(lessons, me), [lessons, me]);
}
