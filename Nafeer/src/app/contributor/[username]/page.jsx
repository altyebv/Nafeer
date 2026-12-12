import { notFound }              from 'next/navigation';
import { getProfileLessons, getPublicContributor, isIndexableContributor } from '@/lib/api/contributors';
import { pageMetadata }          from '@/lib/seo';
import { SUBJECTS_CATALOG }      from '@/shared/curriculum';
import ProfileView               from './ProfileView';
import JsonLd                    from '@/components/JsonLd';
import { profileHonours }        from '@/lib/honours';
import { confirmedWork }         from '@/lib/needs';
import { contributorProfilePage } from '@/lib/jsonld';

// ── Contributor profile ───────────────────────────────────────────────────────
//
// Server component so each profile can carry its own title, description and
// canonical, and so a username that doesn't exist returns a real 404 instead of
// a 200 with an empty shell. The visible UI lives in ProfileView.
//
// Revalidated hourly: profiles change when someone contributes, which is often
// enough to matter and rare enough that per-request DB reads would be waste.

export const revalidate = 3600;

const SUBJECT_MAP = Object.fromEntries(SUBJECTS_CATALOG.map((s) => [s.id, s]));

const ROLE_AR = {
  contributor: 'مساهم',
  reviewer:    'مراجع',
  lead:        'قائد مجتمع',
  editor:      'محرر',
};

// Prefer the contributor's own bio. Failing that, build a sentence from the
// role and subject — a generated line still beats every profile inheriting the
// site-wide description.
function describe(c) {
  if (c.bio) return c.bio;

  const role    = ROLE_AR[c.role] || ROLE_AR.contributor;
  const subject = SUBJECT_MAP[c.subject]?.nameAr;

  // Someone who left speaks in the past (docs/leaving.md).
  if (c.left) {
    return subject
      ? `${c.name} — ساهم في محتوى ${subject} في نفير لطلاب الشهادة السودانية.`
      : `${c.name} — ساهم في بناء محتوى الشهادة السودانية في نفير.`;
  }

  return subject
    ? `${c.name} — ${role} في نفير، يساهم في محتوى ${subject} لطلاب الشهادة السودانية.`
    : `${c.name} — ${role} في نفير، يساهم في بناء محتوى الشهادة السودانية.`;
}

export async function generateMetadata({ params }) {
  const { username }  = await params;
  const contributor   = await getPublicContributor(username);

  // Metadata resolves before the page body, so this runs for unknown usernames
  // too. The page then calls notFound(), and Next renders not-found.jsx with its
  // own noindex — so this branch exists to avoid dereferencing null, not to set
  // the 404's tags.
  if (!contributor) return { title: 'مساهم غير موجود' };

  return pageMetadata({
    title:       `${contributor.name} — مساهم في نفير`,
    // Already names the brand, so it opts out of the root layout's
    // `%s — نفير` template rather than shipping "… — مساهم في نفير — نفير".
    absoluteTitle: true,
    ogTitle:     `${contributor.name} · نفير`,
    description: describe(contributor),
    path:        `/contributor/${contributor.username}`,
    // Real page, real content — but not necessarily enough of it to deserve a
    // search result. isIndexableContributor is the single source of truth for
    // that call, shared with the sitemap so the two can't contradict. A profile
    // that fails still renders for anyone following a link.
    noindex:     !isIndexableContributor(contributor),
    // Their own card (./opengraph-image.js): the wide joining card.
    ogImage: {
      url:    `/contributor/${encodeURIComponent(contributor.username)}/opengraph-image`,
      width:  1200,
      height: 630,
      alt:    `${contributor.name} — مساهم في بشير`,
    },
  });
}

export default async function ContributorProfilePage({ params }) {
  const { username }  = await params;
  const contributor   = await getPublicContributor(username);

  if (!contributor) notFound();

  // Structured data mirrors what the page actually shows — the same role and
  // subject rendered in the chips, the same description used for the meta tag.
  const jsonLd = contributorProfilePage({
    contributor,
    description: describe(contributor),
    jobTitle:    ROLE_AR[contributor.role] || ROLE_AR.contributor,
    knowsAbout:  SUBJECT_MAP[contributor.subject]?.nameAr,
  });

  return (
    <>
      {/* Same predicate as the noindex above: a profile Google is told not to
          index has no business emitting Person structured data either. */}
      {isIndexableContributor(contributor) && <JsonLd data={jsonLd} />}
      <ProfileView profile={contributor.profileHidden?.stats ? { ...contributor, stats: {} } : contributor} lessons={await getProfileLessons(contributor._id)}
        honours={await profileHonours(contributor).catch(() => null)}
        work={await confirmedWork(contributor._id).catch(() => [])} />
    </>
  );
}
