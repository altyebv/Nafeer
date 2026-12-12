'use client';
import { useState } from 'react';
import { Badge, Button, Card, Dialog, Field, Select } from '@/components/ui';

// ─── «الجدد ومرافقوهم» on the lead's team page (docs/together.md C6) ──────────
// Pairing is automatic, from the volunteers, always from another subject.
// The lead changes it here; a paused or departed buddy is replaced the next
// time the newcomer opens their dashboard, or here at once.

export default function TeamBuddies({ buddies, post, onChange }) {
  const [changing, setChanging] = useState(null);
  if (!buddies?.newcomers?.length) return null;

  return (
    <Card padding="none" className="overflow-hidden" title={<span className="block px-4 pt-4">الجدد ومرافقوهم</span>}>
      <p className="px-4 t-caption text-fg-subtle">
        كل عضو جديد يرافقه متطوع من مادة أخرى حتى يُعتمد أول درس له. المطابقة تلقائية، ولك أن تغيّرها.
      </p>
      <ul className="mt-2">
        {buddies.newcomers.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-line">
            <span className="t-label text-fg-strong">{n.name}</span>
            <span className="flex flex-wrap items-center gap-2">
              {n.buddy
                ? (
                  <>
                    <span className="t-caption text-fg-muted">مرافقه {n.buddy.name}{n.buddy.subject ? ` (${n.buddy.subject})` : ''}</span>
                    {n.buddy.away && <Badge size="sm" tone="warn">موقوف</Badge>}
                  </>
                )
                : <span className="t-caption text-fg-subtle">بلا مرافق بعد</span>}
              <Button size="sm" variant={n.buddy && !n.buddy.away ? 'ghost' : 'secondary'}
                disabled={!buddies.volunteers.length}
                onClick={() => setChanging(n)}>
                {n.buddy ? (n.buddy.away ? 'اختر آخر' : 'غيّر') : 'اختر مرافقاً'}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {!buddies.volunteers.length && (
        <p className="px-4 pb-4 t-caption text-fg-subtle">لا متطوع متاح الآن من المواد الأخرى. يتطوع العضو من «ملفي»: «أرحّب بالجدد».</p>
      )}
      {changing && (
        <ChangeDialog newcomer={changing} volunteers={buddies.volunteers} post={post}
          onClose={() => setChanging(null)} onDone={() => { setChanging(null); onChange(); }} />
      )}
    </Card>
  );
}

function ChangeDialog({ newcomer, volunteers, post, onClose, onDone }) {
  const [buddyId, setBuddyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const options = volunteers.filter((v) => v.id !== newcomer.buddy?.id);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await post({ action: 'buddy', contributorId: newcomer.id, buddyId });
      onDone();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} title={`مرافق ${newcomer.name}`}
      description="متطوع من مادة أخرى. يظهر اسمه في لوحة العضو الجديد مع رابط واتساب، وتنتهي المرافقة السابقة."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button variant="primary" onClick={submit} loading={busy} disabled={!buddyId}>اجعله مرافقه</Button>
      </>}>
      <Field label="المتطوع" error={error}>
        <Select value={buddyId} onChange={(e) => setBuddyId(e.target.value)}>
          <option value="">اختر…</option>
          {options.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · {v.subject}{v.open ? ` · يرافق ${v.open === 1 ? 'واحداً' : 'اثنين'}` : ''}
            </option>
          ))}
        </Select>
      </Field>
    </Dialog>
  );
}
