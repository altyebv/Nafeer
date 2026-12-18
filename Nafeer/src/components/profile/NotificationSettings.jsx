'use client';
import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Button, Card, SaveStatus } from '@/components/ui';
import { ALWAYS_ON, MUTE_GROUPS } from '@/shared/inbox';
import { PushOffer } from '@/components/editor/layout/Inbox';

// «الإشعارات» on «ملفي» (docs/notifications.md N3). What reaches you, in plain
// groups; a group switched off reaches neither the inbox nor the phone. The
// two that someone is waiting on stay on, and say why.

const onOf = (muted) => Object.fromEntries(MUTE_GROUPS.map((g) => [g.id, !g.kinds.some((k) => muted.includes(k))]));
const mutedOf = (on) => MUTE_GROUPS.filter((g) => !on[g.id]).flatMap((g) => g.kinds);
const same = (a, b) => MUTE_GROUPS.every((g) => a[g.id] === b[g.id]);

export default function NotificationSettings({ initial = [] }) {
  const start = onOf(initial);
  const [on, setOn] = useState(start);
  const [saved, setSaved] = useState(start);
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);
  const dirty = !same(on, saved);

  const save = async () => {
    setState('saving'); setError(null);
    try {
      const res = await fetch('/api/contributors/me', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notifMute: mutedOf(on) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
      const next = onOf(json.data.notifMute || []);
      setOn(next); setSaved(next); setState('saved');
    } catch (e) { setError(e.message); setState('error'); }
  };

  return (
    <Card title="الإشعارات" actions={<SaveStatus state={dirty ? 'dirty' : state} />}>
      <div className="flex flex-col gap-4">
        <p className="t-caption text-fg-subtle">
          ما يصلك في جرس نفير، وعلى هاتفك إن فعّلت التنبيهات. ما تطفئه لا يصلك في أيٍّ منهما.
        </p>

        <ul className="flex flex-col gap-1.5">
          {ALWAYS_ON.map((g) => (
            <li key={g.kinds[0]} className="flex items-start gap-3 p-3 rounded-control bg-sunken">
              <Lock size={14} strokeWidth={1.9} className="mt-1 shrink-0 text-fg-subtle" aria-hidden="true" />
              <span className="flex flex-col gap-0.5">
                <span className="t-label text-fg-strong">{g.label}</span>
                <span className="t-caption text-fg-subtle">يصلك دائماً: هناك من ينتظرك.</span>
              </span>
            </li>
          ))}
          {MUTE_GROUPS.map((g) => (
            <li key={g.id}>
              <label htmlFor={`mute-${g.id}`} className="flex items-center gap-3 p-3 rounded-control bg-sunken cursor-pointer">
                <input id={`mute-${g.id}`} type="checkbox" className="accent-accent size-4"
                  checked={on[g.id]} onChange={(e) => { setOn((x) => ({ ...x, [g.id]: e.target.checked })); setState('idle'); }} />
                <span className="t-label text-fg-strong">{g.label}</span>
              </label>
            </li>
          ))}
        </ul>

        {error && <p role="alert" className="t-caption text-fg-accent">{error}</p>}
        <div className="flex justify-end">
          <Button variant="primary" onClick={save} loading={state === 'saving'} disabled={!dirty}>احفظ</Button>
        </div>

        <PushOffer frame="rounded-control border border-line" />
      </div>
    </Card>
  );
}
