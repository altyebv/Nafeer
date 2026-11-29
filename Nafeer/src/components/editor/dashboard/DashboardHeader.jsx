'use client';
import { useContext, useEffect, useState } from 'react';
import { ExternalLink, Flame, Share2 } from 'lucide-react';
import { Badge, Button, cx } from '@/components/ui';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { ShareCardDialog } from '@/components/profile/ShareCardDialog';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { initials } from '@/lib/shareCard/content';
import { arCount } from '@/lib/format';

// ─── Dashboard header (canvas «Dashboard: now → us → me») ─────────────────────
// Who is signed in, compact: it used to be the biggest block on the page while
// saying the least. A lead sees their subject as «قيادة …» and one quiet line
// of their own work in place of the «أثرك» card.

function greetingFor(hour) {
  if (hour < 5)  return 'تصحى على خير';
  if (hour < 12) return 'صباح الخير';
  return 'مساء الخير';
}

function Avatar({ contributor }) {
  const ring = 'w-14 h-14 shrink-0 rounded-full border-2 border-line-accent ring-4 ring-accent-wash';
  if (contributor.avatarUrl) return <img src={contributor.avatarUrl} alt="" className={cx(ring, 'object-cover')} />;
  return (
    <span aria-hidden="true" className={cx(ring, 'flex items-center justify-center bg-accent text-fg-on-accent t-title')}>
      {initials(contributor.name)}
    </span>
  );
}

export function DashboardHeader({ contributor, stats = {}, streak = 0 }) {
  const lead = useContext(ContributorContext)?.lead;
  const subject = SUBJECTS_BY_ID[contributor.subject]?.nameAr;
  const [cardOpen, setCardOpen] = useState(false);
  // Read in the browser: the server's hour is not the reader's.
  const [greeting, setGreeting] = useState('');
  useEffect(() => { setGreeting(greetingFor(new Date().getHours())); }, []);

  const leadLine = lead?.active && [
    stats.reviewsSubmitted && `راجعت ${arCount(stats.reviewsSubmitted, { one: 'درساً واحداً', two: 'درسين', few: 'دروس', many: 'درساً' })}`,
    stats.lessonsCreated && `كتبت ${arCount(stats.lessonsCreated, { one: 'درساً واحداً', two: 'درسين', few: 'دروس', many: 'درساً' })}`,
  ].filter(Boolean).join(' · ');

  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        <Avatar contributor={contributor} />
        <div className="min-w-0">
          <p className="t-label text-fg-muted min-h-[1.25rem]">{greeting && `${greeting}،`}</p>
          <h1 className="t-h1 text-fg-strong truncate">{contributor.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {subject && (lead?.active
              ? <Badge tone="special" dot={false}>قيادة {subject}</Badge>
              : <Badge tone="accent">{subject}</Badge>)}
            {streak > 1 && <Badge tone="warn" icon={Flame}>{streak} يوم متواصل</Badge>}
            {leadLine && <span className="t-caption text-fg-muted">{leadLine}</span>}
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <Button size="sm" icon={Share2} onClick={() => setCardOpen(true)}>بطاقتك</Button>
        {contributor.username && (
          <Button as="a" size="sm" icon={ExternalLink} target="_blank" rel="noreferrer"
            href={`/contributor/${encodeURIComponent(contributor.username)}`}>
            ملفي العام
          </Button>
        )}
      </div>
      <ShareCardDialog open={cardOpen} onClose={() => setCardOpen(false)} contributor={contributor} />
    </header>
  );
}
