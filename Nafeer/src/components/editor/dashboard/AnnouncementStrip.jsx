'use client';
import { useEffect, useState } from 'react';
import { HandHeart, Megaphone, Pin, X } from 'lucide-react';
import { IconButton, cx } from '@/components/ui';
import { useAnnouncementStore } from '@/store/announcementStore';
import { formatRelative } from '@/lib/format';
import AdminBadge from '@/components/people/AdminBadge';

// ─── Announcements as a strip, only when there is one ─────────────────────────
// They used to own half the page's width, empty or not. Now the newest two
// show above the work, pinned first, and each can be closed (remembered in
// this browser). The text shows under the title, clamped to two lines.

const KEY = 'nafeer.announcements.hidden';
const SHOWN = 2;

function readHidden() {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); }
}

export function AnnouncementStrip() {
  const announcements = useAnnouncementStore((s) => s.announcements);
  const fetchAnnouncements = useAnnouncementStore((s) => s.fetchAnnouncements);
  const [hidden, setHidden] = useState(null);

  // No-op when the sidebar already fetched them this session.
  useEffect(() => { fetchAnnouncements(); }, [fetchAnnouncements]);
  useEffect(() => { setHidden(readHidden()); }, []);

  if (!hidden) return null;
  const list = [...announcements]
    .filter((a) => !hidden.has(String(a.id)))
    .sort((a, b) => (b.pinned - a.pinned) || (new Date(b.createdAt) - new Date(a.createdAt)))
    .slice(0, SHOWN);
  if (!list.length) return null;

  const hide = (id) => {
    const next = new Set(hidden).add(String(id));
    setHidden(next);
    try { localStorage.setItem(KEY, JSON.stringify([...next].slice(-50))); } catch { /* storage off */ }
  };

  return (
    <ul aria-label="إعلانات" className="flex flex-col gap-2">
      {list.map((a) => {
        // A lead's welcome is personal: it reads in the accent, not as a notice.
        // So is a lead asking after them («اطمئن عليه», type 'checkin').
        const welcome = a.type === 'welcome' || a.type === 'checkin';
        const Icon = welcome ? HandHeart : a.pinned ? Pin : Megaphone;
        const ink = welcome ? 'text-fg-accent' : 'text-info';
        return (
        <li key={a.id} className={cx('flex items-start gap-3 ps-4 pe-2 py-2 rounded-control border', welcome ? 'bg-accent-wash border-line-accent' : 'bg-info-surface border-info-border')}>
          <Icon size={16} className={cx('shrink-0 mt-1', ink)} aria-label={a.pinned && !welcome ? 'مثبّت' : undefined} aria-hidden={a.pinned && !welcome ? undefined : true} />
          <span className={cx('t-label font-semibold shrink-0 inline-flex items-center gap-1', ink)}>
            {a.authorName || 'من الإدارة'} <AdminBadge name={a.authorName} role={a.authorRole} />
          </span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="t-label font-normal text-fg">{a.title}</span>
            {/* The text too, kept short: a lead's welcome lives in it. */}
            {a.body && a.body !== a.title && <span className="t-caption text-fg-muted line-clamp-2">{a.body}</span>}
          </span>
          <span className="t-caption text-fg-subtle shrink-0 hidden sm:inline">{formatRelative(a.createdAt)}</span>
          <IconButton icon={X} label="إخفاء الإعلان" size="sm" onClick={() => hide(a.id)} />
        </li>
        );
      })}
    </ul>
  );
}
