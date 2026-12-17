'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { Card, cx } from '@/components/ui';
import { useDataStore } from '@/store/dataStore';
import { NAV_BY_ID } from '@/components/editor/layout/nav';
import { lessonState } from '@/lib/board';
import { initials } from '@/lib/shareCard/content';
import { arCount, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { WelcomeDialog } from './WelcomeDialog';

// ─── «فريقك»: a lead's roster on the dashboard ────────────────────────────────
// Who is on what and when they were last seen, from /api/lead/team (the team
// page's own read) and the lessons the editor already holds. Waiting on the
// lead comes first, then whoever has gone quiet, then the newest, then the rest.
// It replaces the old «بلا كتابة منذ…» list. A newcomer nobody has welcomed
// gets «رحّب به» (WelcomeDialog); applicants waiting on the lead get a line,
// counted by the inbox request the «الآن» card already makes.

const QUIET_DAYS = 7;
/** «جديد» on the roster: joined this recently, active or not. */
const NEW_DAYS = 7;
/** A lead may ask after the same member once in this many days (api/lead/team). */
const CHECKIN_DAYS = 7;
const SHOWN = 5;
const DAY_MS = 86_400_000;
const days = (n) => arCount(n, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوماً' });

function describe(member, lesson, now) {
  const since = member.lastActiveAt ? Math.floor((now - new Date(member.lastActiveAt)) / DAY_MS) : null;
  const state = lesson && lessonState(lesson);
  const what = lesson
    ? `«${lesson.title}» · ${state === 'submitted' ? 'بانتظارك' : state === 'returned' ? 'أُعيد إليه' : 'قيد الكتابة'}`
    : 'لم يتولّ درساً بعد';
  if (member.paused) return { rank: 4, what, when: 'موقوف', tone: 'text-fg-muted' };
  if (state === 'submitted') return { rank: 0, what, when: formatRelative(member.lastActiveAt), tone: 'text-success' };
  // New by when they joined, not by whether they were ever active: opening
  // the editor once used to drop them from «رحّب به» before anyone could.
  const joined = member.joinedAt ? Math.floor((now - new Date(member.joinedAt)) / DAY_MS) : null;
  if (since === null || (joined !== null && joined < NEW_DAYS)) {
    const verb = member.female ? 'انضمت' : 'انضم';
    return { rank: 2, what, when: joined === null ? 'جديد' : `جديد · ${verb} ${joined === 0 ? 'اليوم' : `منذ ${days(joined)}`}`, tone: 'text-fg-accent' };
  }
  if (since >= QUIET_DAYS && lesson) {
    const asked = member.checkedInAt && now - new Date(member.checkedInAt) < CHECKIN_DAYS * DAY_MS;
    return { rank: 1, what, when: `هادئ منذ ${days(since)}`, tone: 'text-warn', quiet: true, asked };
  }
  // Recent activity reads green; anything older is just a date.
  const recent = since < QUIET_DAYS;
  return { rank: 3, what, when: since === 0 ? 'نشط اليوم' : formatRelative(member.lastActiveAt), tone: recent ? 'text-success' : 'text-fg-muted', at: member.lastActiveAt };
}

export function TeamCard({ me, subject, applicants = null }) {
  const [team, setTeam] = useState(null);
  const [failed, setFailed] = useState(false);
  const [welcoming, setWelcoming] = useState(null);   // { member, kind: 'welcome' | 'checkin' }
  const [sent, setSent] = useState(() => new Set());
  const lessons = useDataStore(useShallow((s) => s.lessons));

  useEffect(() => {
    fetch('/api/lead/team')
      .then((r) => r.json())
      .then((j) => (j.ok ? setTeam(j.data) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  const href = NAV_BY_ID.team.href;
  const title = team ? `فريقك · ${team.members.length}` : 'فريقك';
  const actions = <Link href={href} className="inline-flex items-center gap-1 t-label text-fg-accent hover:underline">إدارة الفريق <ArrowLeft size={14} aria-hidden="true" /></Link>;

  if (failed) return <Card padding="lg" title={title} actions={actions}><p className="t-label text-fg-muted">تعذّر تحميل الفريق.</p></Card>;
  if (!team) return <Card padding="lg" title={title} actions={actions}><p className="t-label text-fg-muted">جارٍ التحميل…</p></Card>;

  const now = Date.now();
  // Each member's most telling lesson: waiting for review, then returned, then in progress.
  const order = { submitted: 0, returned: 1, progress: 2, claimed: 3 };
  const lessonOf = (id) => lessons
    .filter((l) => l.owner === id && !l.unclaimed && order[lessonState(l)] !== undefined)
    .sort((a, b) => order[lessonState(a)] - order[lessonState(b)])[0];

  const rows = team.members
    .filter((m) => m.id !== me)
    .map((m) => ({ m, ...describe(m, lessonOf(m.id), now) }))
    .sort((a, b) => a.rank - b.rank || new Date(b.at || 0) - new Date(a.at || 0));
  const shown = rows.slice(0, SHOWN);
  const rest = rows.slice(SHOWN);

  return (
    <Card padding="lg" title={title} actions={actions}>
      {!rows.length ? (
        <p className="t-label font-normal text-fg-muted">لا أحد في الفريق غيرك بعد.</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map(({ m, what, when, tone, rank, quiet, asked }) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5 border-b border-line last:border-b-0">
              {m.avatarUrl
                ? <img src={m.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
                : <span aria-hidden="true" className="w-8 h-8 rounded-full bg-hover text-fg-accent flex items-center justify-center t-caption font-bold shrink-0">{initials(m.name)}</span>}
              <span className="flex-1 min-w-0">
                <span className="block t-label text-fg-strong truncate">{m.name}</span>
                <span className="block t-caption text-fg-muted truncate">{what}</span>
              </span>
              {rank === 2 && !m.welcomed && !sent.has(m.id) ? (
                <span className="flex flex-col items-end shrink-0">
                  <span className={cx('t-caption', tone)}>{when}</span>
                  <button type="button" onClick={() => setWelcoming({ member: m, kind: 'welcome' })}
                    className="t-caption font-semibold text-fg-accent hover:underline touch-target">{m.female ? 'رحّب بها' : 'رحّب به'}</button>
                </span>
              ) : quiet ? (
                <span className="flex flex-col items-end shrink-0">
                  <span className={cx('t-caption', tone)}>{when}</span>
                  {asked || sent.has(m.id)
                    ? <span className="t-caption text-fg-subtle">{m.female ? 'اطمأننت عليها' : 'اطمأننت عليه'}</span>
                    : <button type="button" onClick={() => setWelcoming({ member: m, kind: 'checkin' })}
                        className="t-caption font-semibold text-fg-accent hover:underline touch-target">{m.female ? 'اطمئن عليها' : 'اطمئن عليه'}</button>}
                </span>
              ) : (
                <span className={cx('t-caption shrink-0', tone)}>{rank === 2 && (m.welcomed || sent.has(m.id)) ? 'رُحّب به' : when}</span>
              )}
            </li>
          ))}
          {rest.length > 0 && (
            <li className="pt-2.5">
              <Link href={href} className="t-label font-normal text-fg-muted hover:text-fg">
                و{arCount(rest.length, { one: 'عضو آخر', two: 'عضوان آخران', few: 'أعضاء آخرين', many: 'عضواً آخر' })} ←
              </Link>
            </li>
          )}
        </ul>
      )}
      {applicants > 0 && (
        <Link href={NAV_BY_ID.recruiting.href}
          className="mt-3 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-control bg-sunken t-label hover:bg-hover transition-colors">
          <span className="font-normal text-fg">{arCount(applicants, { one: 'طلب انضمام واحد ينتظر', two: 'طلبا انضمام ينتظران', few: 'طلبات انضمام تنتظر', many: 'طلب انضمام ينتظر' })} قرارك</span>
          <span className="text-fg-accent shrink-0">افتح الطلبات ←</span>
        </Link>
      )}
      <WelcomeDialog member={welcoming?.member || null} kind={welcoming?.kind} subject={SUBJECTS_BY_ID[subject]?.nameAr}
        onClose={() => setWelcoming(null)}
        onSent={(id) => { setSent((s) => new Set(s).add(id)); setWelcoming(null); }} />
    </Card>
  );
}
