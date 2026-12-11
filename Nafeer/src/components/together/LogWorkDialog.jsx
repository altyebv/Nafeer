'use client';
import { useState } from 'react';
import { Button, Dialog, Field, Input, Select, Textarea } from '@/components/ui';

// «سجّل عملاً»: work not tied to a lesson (docs/together.md C4). A lead or
// the owner confirms it; then it shows on the profile and the certificate.

const KINDS = [
  { id: 'outreach', label: 'نشر الفكرة', hint: 'مثلاً: عرّفت طلاب مدرستين في بورتسودان ببشير.' },
  { id: 'testing',  label: 'تجربة التطبيق', hint: 'مثلاً: جرّبت الإصدار الجديد على ثلاثة هواتف وأبلغت عن خطأين.' },
  { id: 'other',    label: 'عمل آخر', hint: 'ما فعلته، ومتى.' },
];

export default function LogWorkDialog({ onClose, onDone }) {
  const [kind, setKind] = useState('outreach');
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const hint = KINDS.find((k) => k.id === kind).hint;

  const send = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/board', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'work', kind, text, link }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
      onDone();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} title="سجّل عملاً خارج الدروس"
      description="يؤكده قائد أو المشرف، فيظهر في ملفك وشهادتك."
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" loading={busy} disabled={text.trim().length < 10} onClick={send}>سجّله</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <Field label="ما نوعه؟">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </Select>
        </Field>
        <Field label="ما فعلته" hint={`${text.length} / 400 — ${hint}`} error={error}>
          <Textarea rows={4} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label="رابط (اختياري)" hint="صورة، منشور، تقرير.">
          <Input dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
        </Field>
      </div>
    </Dialog>
  );
}
