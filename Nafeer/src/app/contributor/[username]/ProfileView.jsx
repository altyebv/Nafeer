'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import {
  Sparkles, BookOpen, Rocket, MessageCircle, ShieldCheck, Clock,
  Users, CircleHelp, Globe2, Blocks, Pencil, FileText, Share2, Check, HandHeart,
} from 'lucide-react';
import { SUBJECTS_CATALOG }              from '@/shared/curriculum';
import { ActivityGraph, Badge, Button, Card, EmptyState, Stat, cx } from '@/components/ui';
import { ShareCardDialog }           from '@/components/profile/ShareCardDialog';
import { SKILL_LABEL } from '@/shared/skills';
import { formatDate } from '@/lib/format';
import { HonoursShelf, Testimonials } from '@/components/honours/HonoursShelf';
import { GiveHonours }               from '@/components/honours/GiveHonours';

// ─── /contributor/[username] ─────────────────────────────────────────────────
// DS3: the public profile on role tokens and the shared Card/Stat/Badge. It
// follows the site theme now (it used to be drawn dark-only), so the activity
// graph no longer needs its own dark island.

const SUBJECT_MAP = Object.fromEntries(SUBJECTS_CATALOG.map((s) => [s.id, s]));


const ROLE_LABELS = {
  contributor: { ar: 'مساهم', en: 'Contributor' },
  admin:       { ar: 'مساهم', en: 'Contributor' }, // an admin-flagged Contributor still shows as a peer here
};


// ── Content stat definitions ──────────────────────────────────────────────────
const CONTENT_STATS = [
  { key: 'lessonsCreated',   labelAr: 'درس',       icon: BookOpen },
  { key: 'questionsAdded',   labelAr: 'سؤال',      icon: CircleHelp },
  { key: 'feedItemsCreated', labelAr: 'بطاقة',     icon: Globe2 },
  { key: 'blocksAdded',      labelAr: 'وحدة محتوى', icon: Blocks },
  { key: 'examsCreated',     labelAr: 'امتحان',    icon: FileText },
];

const IMPACT_STATS = [
  { key: 'publishedLessons', labelAr: 'منشور',    icon: Rocket },
  { key: 'editsMade',        labelAr: 'تعديل',    icon: Pencil },
  { key: 'commentsPosted',   labelAr: 'تعليق',    icon: MessageCircle },
  { key: 'reviewsSubmitted', labelAr: 'مراجعة',   icon: ShieldCheck },
];

// ── Time formatting ───────────────────────────────────────────────────────────
function formatHours(ms) {
  const hours = (ms || 0) / 3_600_000;
  if (hours < 1) return `${Math.round(hours * 60)} د`;
  if (hours < 100) return `${Math.round(hours * 10) / 10} س`;
  return `${Math.round(hours)} س`;
}

// ── Reveal-on-mount wrapper ───────────────────────────────────────────────────
// Numbers render with their real value on every pass — only opacity/position
// animate in. A requestAnimationFrame count-up looks nicer, but browsers throttle
// or fully pause rAF in background/inactive tabs, which would leave a real stat
// stuck showing 0 on a page people screenshot to show off their work. Not worth it.
const DELAY = ['', 'delay-75', 'delay-100', 'delay-150', 'delay-200', 'delay-300', 'delay-500', 'delay-700'];

function Reveal({ step = 0, as: Comp = 'div', className, children }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <Comp className={cx(
      'transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none',
      DELAY[Math.min(step, DELAY.length - 1)],
      visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2.5',
      className,
    )}>
      {children}
    </Comp>
  );
}

// ── Avatar ────────────────────────────────────────────────────────────────────
function Avatar({ profile }) {
  const initials = (profile?.name || 'م')
    .split(' ').slice(0, 2).map((w) => w[0]).join('');
  const ring = 'w-20 h-20 shrink-0 rounded-full border-2 border-line-accent ring-4 ring-accent-wash';

  if (profile?.avatarUrl) {
    return <Image src={profile.avatarUrl} alt={profile.name} width={88} height={88} priority className={cx(ring, 'object-cover')} />;
  }
  return (
    <div aria-hidden="true" className={cx(ring, 'bg-accent text-fg-on-accent flex items-center justify-center t-h2')}>
      {initials}
    </div>
  );
}

// ── Section ───────────────────────────────────────────────────────────────────
function Section({ title, count, children }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 t-label text-fg-muted">
        <span>{title}</span>
        {count != null && <Badge tone="accent" size="sm">{count}</Badge>}
      </h2>
      {children}
    </section>
  );
}

// ── Lessons ───────────────────────────────────────────────────────────────────
const CREDIT_AR = { editor: 'حرّر', reviewer: 'راجع', author: 'ألّف', helper: 'ساعد', developer: 'برمج' };

function LessonList({ rows }) {
  return (
    <Card padding="none">
      <ul>
        {rows.map((l, i) => (
          <li key={l.contentId} className={`flex items-center gap-3 px-4 py-3 ${i ? 'border-t border-line' : ''}`}>
            <span className="read t-ui text-fg-strong flex-1 min-w-0 truncate">{l.title}</span>
            {l.kinds.filter((k) => k !== 'author').map((k) => <Badge key={k} size="sm">{CREDIT_AR[k]}</Badge>)}
            <span className="t-caption text-fg-subtle">{SUBJECT_MAP[l.subjectId]?.nameAr || ''}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Team row ──────────────────────────────────────────────────────────────────
function TeamRow({ team, teamRole, step }) {
  const isLeader = teamRole === 'leader';
  return (
    <Reveal as="li" step={step}>
      <Card padding="sm" tone={isLeader ? 'accent' : 'raised'} className="flex items-center gap-3 px-4">
        <span className={cx('w-9 h-9 rounded-full flex items-center justify-center shrink-0 border',
          isLeader ? 'bg-special-surface border-special-border text-special' : 'bg-sunken border-line text-fg-subtle')}>
          <Users size={14} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="t-label text-fg-strong truncate">{team.name}</p>
          {team.description && <p className="t-caption text-fg-subtle truncate">{team.description}</p>}
        </div>
        <Badge tone={isLeader ? 'special' : 'neutral'} size="sm">{isLeader ? 'قائد الفريق' : 'عضو'}</Badge>
      </Card>
    </Reveal>
  );
}

// ── Share button ──────────────────────────────────────────────────────────────
function ShareBtn() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };
  return (
    <Button variant="secondary" size="sm" icon={copied ? Check : Share2} onClick={copy}
      className={copied ? 'text-success border-success-border' : undefined}>
      <span role="status">{copied ? 'تم النسخ' : 'مشاركة الملف'}</span>
    </Button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// The old threshold badges (counts, hours, streaks, rank) were retired for
// honours (docs/together.md C2): recognition, not a game.
export default function ProfileView({ profile, lessons = { wrote: [], contributed: [] }, honours = null, work = [] }) {
  const [activity, setActivity] = useState(null); // rich payload from /activity?username=
  const [teams,    setTeams]    = useState([]);
  // The owner, recognised from the editor's localStorage note (no request),
  // gets the share card; visitors only copy the link (docs/share-cards.md).
  const [isOwner,  setIsOwner]  = useState(false);
  const [cardOpen, setCardOpen] = useState(false);

  const username = profile.username;

  useEffect(() => {
    try { setIsOwner(!!username && localStorage.getItem('nafeer.me') === username); } catch { /* storage off */ }
  }, [username]);

  useEffect(() => {
    if (!username) return;
    const q = encodeURIComponent(username);

    fetch(`/api/contributors/activity?username=${q}`)
      .then((r) => r.json())
      .then((d) => { if (d.ok) setActivity(d.activity); })
      .catch(() => {});

    fetch(`/api/contributors/teams?username=${q}`)
      .then((r) => r.json())
      .then((d) => { if (d.ok && d.teams) setTeams(d.teams); })
      .catch(() => {});
  }, [username]);

  // Stats: prefer the fresh /activity read, fall back to the SSR snapshot so
  // the page never shows blank cards while the client fetch is in flight.
  const stats = activity?.stats || profile.stats || {};

  const subject   = SUBJECT_MAP[profile.subject];
  const roleLabel = ROLE_LABELS[profile.role] || ROLE_LABELS.contributor;
  const joinYear  = profile.createdAt ? new Date(profile.createdAt).getFullYear() : null;
  // Left, and chose to be remembered by name (docs/leaving.md).
  const leftAt    = profile.left?.at || null;
  const since     = profile.onboardedAt || profile.createdAt;

  const totalContent = CONTENT_STATS.reduce((sum, s) => sum + (stats[s.key] || 0), 0);
  const hasAnyStats  = totalContent > 0 || IMPACT_STATS.some((s) => stats[s.key] > 0) || (stats.totalTimeMs || 0) > 0;

  // What the owner chose to hide (Contributor.profileHidden).
  const hideStats = !!honours?.hidden?.stats;
  const shelf = honours?.shelf || [];
  const ijazahs = honours?.ijazahs || [];
  const testimonials = honours?.testimonials || [];

  return (
    <div dir="rtl" className="min-h-screen bg-page text-fg font-ui overflow-x-hidden">
      <main className="max-w-2xl mx-auto px-6 pt-16 pb-20">
        <Reveal className="flex flex-col gap-10">

          <div className="flex flex-col gap-7">
            <div aria-hidden="true" className="w-10 h-0.5 rounded-chip bg-accent" />

            {/* ── Identity ── */}
            <div className="flex items-start gap-5 sm:gap-7">
              <Avatar profile={profile} />

              <div className="flex-1 min-w-0 pt-1 flex flex-col gap-3">
                <div>
                  <h1 className="t-h1 text-fg-strong flex items-center gap-2 flex-wrap">
                    {profile.name}
                    {leftAt && <Badge size="sm">غادر</Badge>}
                  </h1>
                  {profile.username && (
                    <p dir="ltr" className="t-label font-normal text-fg-accent text-right">@{profile.username}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge tone="accent">{roleLabel.ar}</Badge>
                  {subject && <Badge>{subject.nameAr}</Badge>}
                  {(profile.skills || []).map((s) => <Badge key={s}>{SKILL_LABEL[s] || s}</Badge>)}
                  {leftAt
                    ? <Badge>كان في نفير من {formatDate(since, 'month')} إلى {formatDate(leftAt, 'month')}</Badge>
                    : joinYear && <Badge>منذ {joinYear}</Badge>}
                  {activity?.thanksCount > 0 && (
                    // Colleagues' «شكراً على هذا» (docs/together.md C0); hidden ones aren't counted.
                    <Badge tone="accent" icon={HandHeart}>شكره زملاؤه {activity.thanksCount} مرة</Badge>
                  )}
                  {teams.length > 0 && (
                    <Badge tone="special" icon={Users}>
                      {teams.length === 1 ? teams[0].team.name : `${teams.length} فرق`}
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {isOwner && (
              <div>
                <Button variant="primary" size="sm" icon={Share2} onClick={() => setCardOpen(true)}>شارك بطاقتك</Button>
                <ShareCardDialog open={cardOpen} onClose={() => setCardOpen(false)} contributor={profile} />
              </div>
            )}

            {profile.bio && (
              <p className="read t-body leading-loose text-fg-muted border-r-2 border-line-accent pr-4">
                {profile.bio}
              </p>
            )}

            {!isOwner && <GiveHonours username={username} name={profile.name} />}
          </div>

          <div aria-hidden="true" className="h-px bg-line" />

          {/* ── Honours: ijazahs, then medallions (docs/together.md C2) ── */}
          {(shelf.length > 0 || ijazahs.length > 0) && (
            <Section title="الأوسمة" count={shelf.length + ijazahs.length}>
              <HonoursShelf ijazahs={ijazahs} shelf={shelf} />
            </Section>
          )}

          {/* Work outside the lessons, confirmed by a lead (docs/together.md C4). */}
          {work.length > 0 && (
            <Section title="عمل خارج الدروس" count={work.length}>
              <ul className="flex flex-col gap-2">
                {work.map((w) => (
                  <li key={w.id} className="flex flex-col gap-1 p-3 rounded-control bg-sunken">
                    <span className="t-caption text-fg-accent">{w.label}</span>
                    <p className="read t-body text-fg">{w.text}</p>
                    <span className="t-caption text-fg-subtle">أكّده {w.by}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {testimonials.length > 0 && (
            <Section title="كلمات الزملاء" count={testimonials.length}>
              <Testimonials items={testimonials} />
            </Section>
          )}

          {hideStats ? null : hasAnyStats ? (
            <>
              {/* ── Content stats ── */}
              <Section title="المحتوى">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {CONTENT_STATS.map((s, i) => (
                    <Reveal key={s.key} step={2 + i}>
                      <Stat icon={s.icon} value={stats[s.key] || 0} label={s.labelAr} tone="raised" className="h-full items-center text-center" />
                    </Reveal>
                  ))}
                </div>
              </Section>

              {/* ── Impact / community stats ── */}
              <Section title="الأثر والمجتمع">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {IMPACT_STATS.map((s, i) => (
                    <Reveal key={s.key} step={3 + i}>
                      <Stat icon={s.icon} value={stats[s.key] || 0} label={s.labelAr} tone="raised" className="h-full items-center text-center" />
                    </Reveal>
                  ))}
                  <Reveal step={7}>
                    <Stat icon={Clock} value={formatHours(stats.totalTimeMs)} label="وقت مستثمر" tone="raised" className="h-full items-center text-center" />
                  </Reveal>
                </div>
              </Section>

              {/* ── Activity ── */}
              {activity?.summary?.activeDays > 0 && (
                <Section title="النشاط">
                  <Card>
                    <ActivityGraph days={activity.days} summary={activity.summary} weeks={20} showSummary={false} />
                  </Card>
                </Section>
              )}
            </>
          ) : (
            <EmptyState icon={Sparkles} title="رحلة المساهمة على وشك أن تبدأ — أول مساهمة ستظهر هنا." />
          )}

          {/* ── Lessons: written, and contributed to (docs/team-leads.md L4) ── */}
          {lessons.wrote.length > 0 && (
            <Section title="ألّف" count={lessons.wrote.length}>
              <LessonList rows={lessons.wrote} />
            </Section>
          )}
          {lessons.contributed.length > 0 && (
            <Section title="شارك في" count={lessons.contributed.length}>
              <LessonList rows={lessons.contributed} />
            </Section>
          )}

          {/* ── Teams ── */}
          {teams.length > 0 && (
            <Section title="الفرق" count={teams.length}>
              <ul className="flex flex-col gap-2.5">
                {teams.map((membership, i) => (
                  <TeamRow key={membership.team._id || i} team={membership.team} teamRole={membership.teamRole} step={4 + i} />
                ))}
              </ul>
            </Section>
          )}

          {/* Footer row */}
          <footer className="flex items-center justify-between flex-wrap gap-3 pt-6 border-t border-line">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="t-title text-fg-accent">نفير</span>
              <span className="t-caption text-fg-subtle">مساهم</span>
            </Link>
            <ShareBtn />
          </footer>
        </Reveal>
      </main>
    </div>
  );
}
