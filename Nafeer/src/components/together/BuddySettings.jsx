'use client';
import { useState } from 'react';
import { Button, Card, Field, Input, SaveStatus } from '@/components/ui';

// «المرافقة» on «ملفي» (docs/together.md C6). Volunteering to guide newcomers
// from other subjects («أرحّب بالجدد»), the line a newcomer reads, and the
// WhatsApp number: shown to your buddy or the newcomer you guide, never on
// the profile. A newcomer fills the number too, so their buddy can write.

const HELLO_MAX = 140;
const same = (a, b) => a.welcomes === b.welcomes && a.whatsapp === b.whatsapp && a.hello === b.hello;

export default function BuddySettings({ initial }) {
  const start = { welcomes: !!initial?.welcomes, whatsapp: initial?.whatsapp ? `+${initial.whatsapp}` : '', hello: initial?.hello || '' };
  const [v, setV] = useState(start);
  const [saved, setSaved] = useState(start);
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);
  const dirty = !same(v, saved);
  const set = (k) => (e) => { setV((x) => ({ ...x, [k]: k === 'welcomes' ? e.target.checked : e.target.value })); setState('idle'); setError(null); };

  const save = async () => {
    setState('saving'); setError(null);
    try {
      const res = await fetch('/api/contributors/me', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buddy: { welcomes: v.welcomes, whatsapp: v.whatsapp, hello: v.hello } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
      const b = json.data.buddy || {};
      const next = { welcomes: !!b.welcomes, whatsapp: b.whatsapp ? `+${b.whatsapp}` : '', hello: b.hello || '' };
      setV(next); setSaved(next); setState('saved');
    } catch (e) { setError(e.message); setState('error'); }
  };

  return (
    <Card title="المرافقة" actions={<SaveStatus state={dirty ? 'dirty' : state} />}>
      <div className="flex flex-col gap-4">
        <label htmlFor="buddy-welcomes" className="flex items-start gap-3 p-3 rounded-control bg-sunken cursor-pointer">
          <input id="buddy-welcomes" type="checkbox" className="accent-accent size-4 mt-0.5" checked={v.welcomes} onChange={set('welcomes')} />
          <span className="flex flex-col gap-0.5">
            <span className="t-label text-fg-strong">أرحّب بالجدد</span>
            <span className="t-caption text-fg-subtle">
              ترافق عضواً جديداً من مادة أخرى حتى يُعتمد أول درس له: يسألك عن المحرر والمراجعة، والحديث في واتساب. اثنان معاً على الأكثر.
            </span>
          </span>
        </label>

        {v.welcomes && (
          <Field label="كلمتك للجديد" hint={`${v.hello.length} / ${HELLO_MAX} · يقرؤها تحت اسمك`}>
            <Input value={v.hello} maxLength={HELLO_MAX} onChange={set('hello')}
              placeholder="أهلاً! أي سؤال عن المحرر أو المراجعة اسألني، حتى لو بدا لك صغيراً." />
          </Field>
        )}

        <Field label="رقم واتساب" error={error}
          hint="بمفتاح الدولة. يراه مرافقك أو من ترافقه فقط، ولا يظهر في ملفك.">
          <Input dir="ltr" inputMode="tel" autoComplete="tel" value={v.whatsapp} onChange={set('whatsapp')} placeholder="+249912345678" />
        </Field>

        <div className="flex justify-end">
          <Button variant="primary" onClick={save} loading={state === 'saving'} disabled={!dirty}>احفظ</Button>
        </div>
      </div>
    </Card>
  );
}
