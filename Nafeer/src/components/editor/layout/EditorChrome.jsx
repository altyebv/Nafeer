'use client';
import { useEffect, useState } from 'react';
import NafeerPrivacyLink from '@/components/NafeerPrivacyLink';
import { usePathname, useRouter } from 'next/navigation';
import { useEditorStore }  from '@/store/editorStore';
import { useAtlasSync }    from '@/hooks/useAtlasSync';
import { ContributorContext } from './ContributorContext';
import { useLayout }       from '@/hooks/useBreakpoint';
import EditorSidebar       from '@/components/editor/layout/EditorSidebar';
import SyncBanner          from '@/components/editor/layout/SyncBanner';
import { activeNavId, specialistCanOpen } from '@/components/editor/layout/nav';
import { formatDate }      from '@/lib/format';
import { AppealButton }    from '@/components/appeals/AppealButton';
import { InboxDrawer, FloatingBell } from '@/components/editor/layout/Inbox';
import { useInboxStore }   from '@/store/inboxStore';
import { claimCache } from '@/store/cacheOwner';

// Must match the constants in EditorSidebar.
const RAIL_W     = 60;
const EXPANDED_W = 260;

/**
 * EditorChrome
 * ─────────────────────────────────────────────────────────────────────────────
 * The persistent frame around every editor route: sidebar, sync banner, and
 * the one-time subject bootstrap.
 *
 * This lives in src/app/editor/layout.jsx, so App Router keeps it mounted
 * across navigations — the bootstrap runs once per session rather than on
 * every page switch, and sidebar state survives moving between pages.
 *
 * It replaces EditorShell's switch statement. Pages are real routes now, so
 * nothing here decides what to render; `children` is whatever route matched.
 */
export default function EditorChrome({ contributor, children }) {
  const pathname = usePathname();
  const router = useRouter();
  // A specialist (skills, no subject) on a subject's page by URL would get a
  // spinner that never ends: send them home, where their work is.
  const specialist = !!contributor && contributor.role !== 'admin' && !contributor.subject && !contributor.lead?.active;
  useEffect(() => {
    if (specialist && !specialistCanOpen(pathname)) router.replace('/editor');
  }, [specialist, pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const { bootstrapSubject } = useAtlasSync();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notOpened, setNotOpened] = useState(false);
  const { isMobile, isDesktop } = useLayout();

  const currentPage = activeNavId(pathname);

  // The inbox's dot starts from the layout's read (docs/notifications.md).
  const setUnread = useInboxStore((s) => s.setUnread);
  useEffect(() => { setUnread(contributor?.unread); }, [contributor?.unread, setUnread]);

  // Lets the public profile recognise its owner without a request, so it can
  // offer the share card (docs/share-cards.md §4). Cleared on sign-out.
  useEffect(() => {
    try {
      if (contributor?.username) localStorage.setItem('nafeer.me', contributor.username);
      // Another account's cached subject and drafts: clear them, start clean.
      if (claimCache(contributor?.username)) window.location.reload();
    } catch { /* storage off */ }
  }, [contributor?.username]);

  // The lesson editor paints its own sticky header and wants the full canvas.
  const isLessonEditor = /^\/editor\/lessons\/[^/]+$/.test(pathname || '');

  // The store used to be filled from the curriculum catalog before the server
  // answered. Saving a lesson from that placeholder created it, as whoever
  // saved — so the editor now shows only what the server has.
  useEffect(() => {
    if (!contributor?.subject) return;
    bootstrapSubject(contributor.subject).then((r) => setNotOpened(r === 'missing'));
  }, [contributor?.subject]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only the desktop tier has room to expand the sidebar; tablet stays a rail.
  const expanded = isDesktop && sidebarOpen;
  const sidebarW = expanded ? EXPANDED_W : RAIL_W;

  return (
    <div className="flex min-h-[100dvh]" style={{ background: 'var(--bg-primary)' }} dir="rtl">
      <EditorSidebar
        currentPage={currentPage}
        contributor={contributor}
        isOpen={expanded}
        onToggle={() => setSidebarOpen((v) => !v)}
      />

      <main
        className="flex min-w-0 flex-1 flex-col"
        style={
          isMobile
            ? { marginRight: 0, paddingBottom: 'calc(64px + env(safe-area-inset-bottom, 0px))' }
            : { marginRight: sidebarW, transition: 'margin-right 0.26s cubic-bezier(0.4,0,0.2,1)' }
        }
      >
        {/* The lesson editor shows sync state inside its own header instead. */}
        {!isLessonEditor && <SyncBanner />}
        {contributor?.paused && <PausedBanner paused={contributor.paused} />}
        {notOpened && <NotOpenedBanner />}
        <ContributorContext.Provider value={contributor}>{children}</ContributorContext.Provider>
        <InboxDrawer />
        {isMobile && !isLessonEditor && <FloatingBell />}
        {!isLessonEditor && (
          <footer className="mt-auto border-t border-line px-4 py-3 text-center t-caption text-fg-subtle">
            <NafeerPrivacyLink />
          </footer>
        )}
      </main>
    </div>
  );
}

// The member's subject has no units or lessons yet: only the owner opens a
// subject (docs/subject-lifecycle.md), so say so instead of an empty editor.
function NotOpenedBanner() {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 border-b border-line bg-sunken t-label text-fg">
      <strong className="text-warn">لم تُفتح هذه المادة بعد</strong>
      <span className="text-fg-muted">ستظهر وحداتها ودروسها هنا حين يفتحها المشرف.</span>
    </div>
  );
}

// A lead has paused this member's edit access (docs/team-leads.md L2): every
// save is refused by the server, so say so once, up front, with the reason.
function PausedBanner({ paused }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 border-b border-line bg-sunken t-label text-fg">
      <strong className="text-warn">التعديل موقوف مؤقتاً</strong>
      <span className="text-fg-muted">
        {paused.byName ? `أوقفه ${paused.byName}` : 'أوقفه قائد الفريق'}
        {paused.until ? ` حتى ${formatDate(paused.until, 'medium')}` : ''}
        {paused.reason ? ` — ${paused.reason}` : ''}
      </span>
      <span className="text-fg-subtle">يمكنك القراءة كالمعتاد.</span>
      <AppealButton kind="pause" className="ms-auto" />
    </div>
  );
}
