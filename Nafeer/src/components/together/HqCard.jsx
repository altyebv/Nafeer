'use client';
import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { HQ_NEWCOMER_DAYS } from '@/lib/hq';

// ─── «نفير HQ» on the dashboard (lib/hq.js) ──────────────────────────────────
// The contributors' WhatsApp group, for onboarding and orientation. In the
// first two weeks it is a card under «الآن»: the place to ask where to start.
// After that, or once they say they joined, a quiet line. No link, no card.

const JOINED_KEY = 'nafeer.hq.joined';
const JOINED_EVENT = 'nafeer:hq-joined';   // tells the other placement

export const isHqNewcomer = (joinedAt, now = Date.now()) =>
  !!joinedAt && now - new Date(joinedAt).getTime() < HQ_NEWCOMER_DAYS * 86_400_000;

export default function HqCard({ link, joinedAt, placement }) {
  const [joined, setJoined] = useState(true);   // until read: the quiet form
  useEffect(() => {
    try { setJoined(!!localStorage.getItem(JOINED_KEY)); } catch { setJoined(false); }
    const onJoined = () => setJoined(true);
    window.addEventListener(JOINED_EVENT, onJoined);
    return () => window.removeEventListener(JOINED_EVENT, onJoined);
  }, []);
  if (!link) return null;

  const prominent = isHqNewcomer(joinedAt) && !joined;
  // Each placement renders one form only, so the page never shows both.
  if (placement === 'main' && !prominent) return null;
  if (placement === 'side' && prominent) return null;

  const done = () => {
    try { localStorage.setItem(JOINED_KEY, String(Date.now())); } catch { /* storage off */ }
    setJoined(true);
    window.dispatchEvent(new Event(JOINED_EVENT));
  };

  if (!prominent) {
    return (
      <a href={link} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-3 px-4 py-3 rounded-card bg-raised border border-line t-label hover:bg-hover transition-colors">
        <MessageCircle size={18} className="text-fg-accent shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0 text-fg">نفير HQ على واتساب</span>
        <span className="text-fg-accent shrink-0">افتح ←</span>
      </a>
    );
  }

  return (
    <Card padding="lg" className="border-line-accent">
      <div className="flex flex-wrap items-center gap-4">
        <span className="w-11 h-11 rounded-control flex items-center justify-center shrink-0 bg-accent-wash text-fg-accent">
          <MessageCircle size={22} aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-[14rem]">
          <p className="t-label font-semibold text-fg-accent">نفير HQ</p>
          <h2 className="t-h3 text-fg-strong">مجموعة المساهمين على واتساب</h2>
          <p className="t-label font-normal text-fg-muted">
            هنا نستقبل الجدد ونعرّفهم على العمل: من أين تبدأ، وكيف يعمل المحرر، وكيف تسير المراجعة. اسأل أي شيء.
          </p>
        </div>
        <span className="flex flex-wrap items-center gap-2 shrink-0">
          <Button as="a" href={link} target="_blank" rel="noopener noreferrer" variant="primary" icon={MessageCircle}>انضم للمجموعة</Button>
          <Button variant="ghost" size="sm" onClick={done}>انضممت</Button>
        </span>
      </div>
    </Card>
  );
}
