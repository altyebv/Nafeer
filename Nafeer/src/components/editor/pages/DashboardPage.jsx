'use client';
import { useContext, useEffect, useState } from 'react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { JoinMoment } from '@/components/profile/JoinMoment';
import { DashboardHeader } from '@/components/editor/dashboard/DashboardHeader';
import { NowCard } from '@/components/editor/dashboard/NowCard';
import { AnnouncementStrip } from '@/components/editor/dashboard/AnnouncementStrip';
import { SubjectCard } from '@/components/editor/dashboard/SubjectCard';
import { ImpactCard } from '@/components/editor/dashboard/ImpactCard';
import { TeamCard } from '@/components/editor/dashboard/TeamCard';
import { ThanksCard } from '@/components/editor/dashboard/ThanksCard';
import { CommunityStrip } from '@/components/together/CommunityStrip';
import { waitingOwner } from './DashboardWaiting';
import SpecialistHome from '@/components/together/SpecialistHome';
import BuddyCard from '@/components/together/BuddyCard';
import { useInboxStore } from '@/store/inboxStore';
import HqCard from '@/components/together/HqCard';
import PushNudge from '@/components/editor/layout/PushNudge';

// ─── /editor: the dashboard (canvas «Dashboard: now → us → me») ───────────────
//
//   header      who is signed in, compact
//   now         the one thing to do (a lead: their review queue), smaller ones under it
//   strip       announcements, only when there are some
//   together    the other teams' week and moments → «المسيرة» (docs/together.md C1)
//   us | me     the subject as shared work · «أثرك» (a lead: «فريقك»),
//               and «شكر وصلك» under it once someone thanked you (C0)
//
// It replaced nine stacked sections of equal weight, a wall of zeros on day
// one and the same numbers shown three times. One request feeds the graph,
// the stats and the subject's week (/api/contributors/activity); a lead's
// queue and roster add their own two.

export default function DashboardPage({ contributor }) {
  const me = useContext(ContributorContext);
  // A specialist (skills, no subject — docs/together.md C4) has no subject to
  // show: their home is the board's work for them.
  if (me && me.role !== 'admin' && !me.subject) return <SpecialistHome />;
  return <MemberDashboard contributor={contributor} />;
}

function MemberDashboard({ contributor }) {
  // The layout's read (fresh from the database): lead, join date, last seen.
  const standing = useContext(ContributorContext);
  const lead = standing?.lead;
  // { days, summary, stats, team, thanks, community } — null until loaded.
  const [activity, setActivity] = useState(null);
  // A lead's inbox: the «الآن» card's queue and the team card's applicants.
  const [inbox, setInbox] = useState(null);
  const [inboxFailed, setInboxFailed] = useState(false);
  // The bell's dot rides on this same request (docs/notifications.md).
  const setUnread = useInboxStore((s) => s.setUnread);

  useEffect(() => {
    fetch('/api/contributors/activity')
      .then((r) => r.json())
      .then((d) => { if (d.ok) { setActivity(d.data); setUnread(d.data.unread); } })
      .catch(() => {}); // the cards show what they can without it
  }, []);

  // The session copy of the stats is a snapshot from sign-in; the request's is
  // fresh. The copy only fills in until it returns.
  const stats = activity?.stats || contributor?.stats || {};
  const me = waitingOwner(contributor);
  const leads = !!(lead?.active && lead.canReview);

  useEffect(() => {
    if (!leads) return;
    fetch('/api/lead/inbox')
      .then((r) => r.json())
      .then((j) => (j.ok ? setInbox(j.data) : setInboxFailed(true)))
      .catch(() => setInboxFailed(true));
  }, [leads]);

  const manages = !!(lead?.active && lead.canManageTeam);
  // Day one: nothing written yet. The «now» card turns into the first-lesson
  // steps and the subject card shows the team's faces.
  const firstDay = !!activity && !leads && !(stats.lessonsCreated > 0) && !(activity.summary?.activeDays > 0);

  return (
    <EditorPage width="content" className="flex flex-col gap-5 font-ui">
      <DashboardHeader contributor={contributor} stats={stats} streak={activity?.summary?.streak} />
      <JoinMoment contributor={{ ...contributor, joinedAt: standing?.joinedAt }} />
      <NowCard me={me} firstDay={firstDay} inbox={inbox} inboxFailed={inboxFailed} requests={activity?.requests} />
      {/* A newcomer hears of their first return or question before they look (walk 2026-12-18). */}
      {firstDay && <PushNudge line="نخبرك على هذا الجهاز حين يُعاد درسك أو يسألك قائدك." />}
      <HqCard placement="main" link={standing?.hq} joinedAt={standing?.joinedAt} />
      <BuddyCard buddy={activity?.buddy} firstDay={firstDay} />
      <AnnouncementStrip />
      <CommunityStrip community={activity?.community} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] gap-5 items-start">
        <SubjectCard team={activity?.team} showTeam={firstDay} />
        <div className="flex flex-col gap-5 min-w-0">
          {manages
            ? <TeamCard me={contributor?.id ? String(contributor.id) : null} subject={contributor?.subject} applicants={inbox?.applicants} />
            : <ImpactCard stats={stats} activity={activity} username={contributor?.username} />}
          <ThanksCard thanks={activity?.thanks} />
          <HqCard placement="side" link={standing?.hq} joinedAt={standing?.joinedAt} />
        </div>
      </div>
    </EditorPage>
  );
}
