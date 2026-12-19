import { getCurrentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { SiteSettings } from '@/lib/models/SiteSettings';
import { isPaused, normaliseLead } from '@/lib/leads';
import EditorChrome from '@/components/editor/layout/EditorChrome';
import { hasUnread } from '@/shared/inbox';

// ─── Editor layout ────────────────────────────────────────────────────────────
// Auth is already enforced for /editor/:path* by src/middleware.js; this just
// resolves the contributor for the chrome. Because it is a layout, EditorChrome
// stays mounted across navigations — the Atlas bootstrap runs once per session
// and sidebar state survives moving between pages.

export const metadata = {
  title:  'أداة التحرير',
  robots: { index: false, follow: false },
  // Added to a phone's home screen, the editor opens as an app; on an iPhone
  // that is what lets push reach it (docs/notifications.md N2).
  manifest: '/nafeer.webmanifest',
};

// Whether the contributor leads their subject, and whether a lead has paused
// them (docs/team-leads.md), is read from the database, not the 7-day JWT, so
// the «الإشراف» group and the paused banner follow the decision. One small
// read per editor load — the layout does not re-render on in-editor
// navigation. The routes behind it check again on every request; this only
// decides what the chrome shows.
async function standingOf(user) {
  if (!user?.id) return { lead: null, paused: null };
  try {
    await connectDB();
    const [c, site] = await Promise.all([
      Contributor.findById(user.id).select('lead subject skills paused buddy onboardedAt createdAt stats.lastActiveAt notifAt notifSeenAt').lean(),
      // «نفير HQ» (lib/hq.js) and the authoring guide's switch: one small
      // read beside the contributor's.
      SiteSettings.findOne({ key: 'global' }).select('hqWhatsapp authoringGuide').lean(),
    ]);
    return {
      // From the database, not the JWT: the owner may give a subject or skills later.
      subject: c?.subject || '',
      skills:  c?.skills || [],
      // Their own buddy settings, for «ملفي» (docs/together.md C6).
      buddy:   { welcomes: !!c?.buddy?.welcomes, whatsapp: c?.buddy?.whatsapp || '', hello: c?.buddy?.hello || '' },
      // For the dashboard: the share note is a first-week thing, and someone
      // back after a long gap is welcomed back. lastSeenAt is read before this
      // visit's heartbeat moves it.
      joinedAt:   c?.onboardedAt || c?.createdAt || null,
      lastSeenAt: c?.stats?.lastActiveAt || null,
      // The inbox's dot (docs/notifications.md): two fields of this same read.
      unread: hasUnread(c || {}),
      hq:         site?.hqWhatsapp || '',
      // The authoring guide (docs/authoring-guide.md), read by useGuide().
      guide:      !!site?.authoringGuide,
      lead:   normaliseLead(c?.lead, c?.subject),
      paused: isPaused(c?.paused)
        ? { until: c.paused.until || null, reason: c.paused.reason || '', byName: c.paused.byName || '' }
        : null,
    };
  } catch {
    return { lead: null, paused: null };
  }
}

export default async function EditorLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect('/signin?sessionExpired=1');
  const contributor = { ...user, ...(await standingOf(user)) };
  return <EditorChrome contributor={contributor}>{children}</EditorChrome>;
}
