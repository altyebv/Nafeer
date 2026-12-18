'use client';
import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui';
import { pushState, turnOnPush } from '@/lib/pushClient';

// ─── Push, offered at the moment it makes sense (docs/notifications.md N3) ────
// On a newcomer's first days, after a member's first «إرسال للمراجعة», and on
// a lead's review inbox. Once per device: «ليس الآن» or a yes is kept in this
// browser, so no request and never twice. Shown only where the browser could
// still say yes; the bell's drawer and «ملفي» always have the switch.

const KEY = 'nafeer-push-nudge';
const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };
const remember = (v) => { try { localStorage.setItem(KEY, v); } catch {} };

export default function PushNudge({ line, floating = false }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  useEffect(() => {
    if (seen()) return;
    let live = true;
    pushState().then((s) => { if (live && s === 'ask') setShow(true); }).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!show) return null;

  const later = () => { remember('later'); setShow(false); };
  const yes = async () => {
    setBusy(true);
    try {
      const s = await turnOnPush();
      remember(s);
      setDone(s === 'on' ? 'تمام، سنخبرك على هذا الجهاز.' : 'لم تُفعَّل. تجد الخيار دائماً في الجرس.');
    } catch {
      setDone('تعذّر ذلك الآن. تجد الخيار دائماً في الجرس.');
    }
    setBusy(false);
    setTimeout(() => setShow(false), 2500);
  };

  const box = floating
    ? 'fixed z-40 bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto sm:w-[22rem] bg-overlay shadow-overlay'
    : 'bg-raised';

  return (
    <div role="status" className={`flex items-start gap-3 p-3 rounded-card border border-line ${box}`}>
      <BellRing size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-fg-accent" aria-hidden="true" />
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <p className="t-label text-fg-strong">{done || line}</p>
        {!done && (
          <>
            <p className="t-caption text-fg-subtle">للمهم فقط، ولا شيء ليلاً.</p>
            <div className="flex gap-2">
              <Button size="sm" variant="primary" loading={busy} onClick={yes}>نعم، نبّهني</Button>
              <Button size="sm" variant="ghost" onClick={later} disabled={busy}>ليس الآن</Button>
            </div>
          </>
        )}
      </div>
      {!done && <IconButton icon={X} size="sm" label="إغلاق" onClick={later} />}
    </div>
  );
}
