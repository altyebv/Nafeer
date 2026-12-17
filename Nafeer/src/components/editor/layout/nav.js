import { BookMarked, BookOpen, CircleHelp, ClipboardCheck, Handshake, Image, ImagePlus, LayoutDashboard, Rocket, Sparkles, Smartphone, UserPlus, UserRound, Users } from 'lucide-react';

/**
 * EDITOR NAVIGATION
 * ─────────────────────────────────────────────────────────────────────────────
 * Single definition shared by the desktop sidebar, the mobile bottom nav and
 * the route tree. Previously the sidebar owned this list and navigation ran
 * through an `onNavigate(id)` callback threaded down from EditorShell, so the
 * editor lived entirely at one URL: the back button left the tool, lessons
 * could not be linked, and a refresh dropped you back on the dashboard.
 */

export const NAV = [
  { id: 'dashboard', href: '/editor',          icon: LayoutDashboard, label: 'الرئيسية', sub: 'Dashboard' },
  { id: 'lessons',   href: '/editor/lessons',  icon: BookOpen,        label: 'الدروس',   sub: 'Lessons'   },
  { id: 'feeds',     href: '/editor/feeds',    icon: Smartphone,      label: 'التغذية',  sub: 'Feed'      },
  { id: 'quizbank',  href: '/editor/quizbank', icon: CircleHelp,      label: 'الأسئلة',  sub: 'Quiz Bank' },
  { id: 'concepts',  href: '/editor/concepts', icon: Sparkles,        label: 'المفاهيم', sub: 'Concepts'  },
  { id: 'media',     href: '/editor/media',    icon: Image,           label: 'الوسائط',  sub: 'Media'     },
  { id: 'guide',     href: '/editor/guide',    icon: BookMarked,      label: 'دليل المادة', sub: 'Handbook' },
  { id: 'board',     href: '/editor/board',    icon: Handshake,       label: 'اللوحة',   sub: 'Board'     },
  { id: 'profile',   href: '/editor/profile',  icon: UserRound,       label: 'ملفي',     sub: 'Profile'   },
];

/**
 * «الإشراف» — shown only to a team lead of their subject (docs/team-leads.md).
 * `group` gives the sidebar a heading above them; `perms` hides an item from a
 * lead who holds none of those permissions (lib/leads.js).
 */
export const LEAD_NAV = [
  { id: 'lead',       href: '/editor/lead',            icon: ClipboardCheck, label: 'المراجعة',  sub: 'Lead inbox', group: 'الإشراف', perms: ['canReview'] },
  { id: 'mediareq',   href: '/editor/lead/media',      icon: ImagePlus,      label: 'طلبات الصور', sub: 'Image requests', group: 'الإشراف', perms: ['canReview'] },
  { id: 'team',       href: '/editor/lead/team',       icon: Users,          label: 'الفريق',    sub: 'Team',       group: 'الإشراف', perms: ['canManageTeam'] },
  { id: 'recruiting', href: '/editor/lead/recruiting', icon: UserPlus,       label: 'المتقدمون', sub: 'Applicants', group: 'الإشراف', perms: ['canDecideApplicants', 'canEditInterview'] },
  { id: 'release',    href: '/editor/lead/release',    icon: Rocket,         label: 'النشر',     sub: 'Release',    group: 'الإشراف', perms: ['canPublish'] },
];

/** What a specialist sees: home, the board, their profile. */
export const SPECIALIST_NAV = ['dashboard', 'board', 'profile'];

/** The nav a contributor sees: everyone's items, then the lead's they may use. */
export const navFor = (contributor) => {
  // A specialist has skills and no subject (docs/together.md C4): their work
  // is on the board, so the subject's pages would be empty.
  if (contributor && contributor.role !== 'admin' && !contributor.subject && !contributor.lead?.active) {
    return NAV.filter((n) => SPECIALIST_NAV.includes(n.id));
  }
  const lead = contributor?.lead;
  if (!lead?.active) return NAV;
  return [...NAV, ...LEAD_NAV.filter((n) => n.perms.some((p) => lead[p]))];
};

/** Items that get their own slot in the mobile bottom bar; the rest go in "المزيد". */
export const MOBILE_PRIMARY = ['dashboard', 'lessons', 'quizbank', 'concepts', 'feeds'];

export const NAV_BY_ID = Object.fromEntries([...NAV, ...LEAD_NAV].map((n) => [n.id, n]));

/**
 * Which nav item owns a pathname. Nested routes count as their section, so
 * /editor/lessons/GEOGRAPHY_U1_L1 keeps "الدروس" highlighted.
 */
export function activeNavId(pathname) {
  if (!pathname || pathname === '/editor') return 'dashboard';
  const [, , section, sub] = pathname.split('/');
  // The lead's pages live under /editor/lead; each sub-page is its own item.
  if (section === 'lead' && ['team', 'recruiting', 'release'].includes(sub)) return sub;
  if (section === 'lead' && sub === 'media') return 'mediareq';
  return NAV_BY_ID[section] ? section : 'dashboard';
}

export const lessonHref = (lessonId) => `/editor/lessons/${encodeURIComponent(lessonId)}`;

/**
 * Pages a specialist can use: home, the board (and its widget workshop), their
 * profile, «معاً». The subject's pages need a subject and would only spin.
 */
export const specialistCanOpen = (pathname) =>
  pathname === '/editor' || /^\/editor\/(board|profile|together)(\/|$)/.test(pathname || '');
