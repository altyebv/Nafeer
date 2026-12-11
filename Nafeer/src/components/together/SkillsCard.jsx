'use client';
import { useState } from 'react';
import { Button, Card, SaveStatus } from '@/components/ui';
import { SKILLS } from '@/shared/skills';

// «مهاراتك» on «ملفي» (docs/together.md C4): what you can do for any team.
// The board puts the needs that match first and marks them.

export function SkillChecks({ value, onChange, idBase = 'skill' }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((s) => s !== id) : [...value, id]);
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {SKILLS.map((s) => (
        <li key={s.id}>
          <label htmlFor={`${idBase}-${s.id}`} className="flex items-start gap-3 p-2.5 rounded-control bg-sunken cursor-pointer">
            <input id={`${idBase}-${s.id}`} type="checkbox" className="accent-accent size-4 mt-0.5" checked={value.includes(s.id)} onChange={() => toggle(s.id)} />
            <span className="flex flex-col">
              <span className="t-label text-fg-strong">{s.label}</span>
              <span className="t-caption text-fg-subtle">{s.about}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export default function SkillsCard({ initial = [] }) {
  const [skills, setSkills] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState('idle');
  const dirty = [...skills].sort().join() !== [...saved].sort().join();

  const save = async () => {
    setState('saving');
    try {
      const res = await fetch('/api/contributors/me', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ skills }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error();
      setSaved(json.data.skills || skills);
      setState('saved');
    } catch { setState('error'); }
  };

  return (
    <Card title="مهاراتك" actions={<SaveStatus state={dirty ? 'dirty' : state} />}>
      <p className="t-body text-fg-muted mb-3">ما تقدر عليه لأي فريق. في اللوحة تأتي الطلبات التي تناسبك أولاً.</p>
      <SkillChecks value={skills} onChange={(v) => { setSkills(v); setState('idle'); }} />
      <div className="mt-4 flex justify-end">
        <Button variant="primary" onClick={save} loading={state === 'saving'} disabled={!dirty}>احفظ المهارات</Button>
      </div>
    </Card>
  );
}
