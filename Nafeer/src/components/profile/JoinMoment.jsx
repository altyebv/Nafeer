'use client';
import { useEffect, useState } from 'react';
import { Share2, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui';
import { ShareCardDialog } from './ShareCardDialog';

// ─── «شارك اللحظة»: the joining moment, offered once (docs/share-cards.md) ────
// A quiet note on the dashboard in the first week, until the contributor
// shares their card or closes the note. Remembered per browser; the card
// stays on /editor/profile. Without a join date it is not shown: an old
// member has no joining moment to share.

const KEY = 'nafeer.moment.join';
export const JOIN_MOMENT_DAYS = 7;
export const isJoinWeek = (joinedAt, now = Date.now()) =>
  !!joinedAt && now - new Date(joinedAt).getTime() < JOIN_MOMENT_DAYS * 86_400_000;

export function JoinMoment({ contributor }) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try { setShow(!!contributor?.username && isJoinWeek(contributor.joinedAt) && !localStorage.getItem(KEY)); } catch { /* storage off */ }
  }, [contributor?.username, contributor?.joinedAt]);

  const done = () => {
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage off */ }
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="flex items-center gap-4 mb-6 p-4 sm:px-5 rounded-card bg-accent-wash border border-line-accent font-ui">
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <strong className="t-title text-fg-strong">مدّيت إيدك.</strong>
        <span className="t-ui font-normal text-fg-muted">بقيت جزءاً من بشير. عندك بطاقة باسمك لو حبّيت تشارك اللحظة مع ناسك.</span>
      </div>
      <Button variant="primary" size="sm" icon={Share2} onClick={() => setOpen(true)}>شارك اللحظة</Button>
      <IconButton icon={X} label="إخفاء" size="sm" onClick={done} />
      <ShareCardDialog open={open} onClose={() => setOpen(false)} contributor={contributor} onShared={done} />
    </div>
  );
}
