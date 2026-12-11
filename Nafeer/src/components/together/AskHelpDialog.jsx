'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Handshake } from 'lucide-react';
import { Button, Dialog, Field, Select, Textarea } from '@/components/ui';

// «اطلب مساعدة»: a need on the board for this lesson (docs/together.md C3).
// Small and specific: one thing someone from another team can do.

const KINDS = [
  { id: 'language', label: 'تدقيق لغوي', hint: 'مثلاً: راجع لغة القسم الثاني، فيه جمل طويلة.' },
  { id: 'check',    label: 'تدقيق علمي', hint: 'مثلاً: تأكد أن تعريف خط الاستواء دقيق ومطابق للكتاب.' },
  { id: 'example',  label: 'مثال من بيئتنا', hint: 'مثلاً: مثال من السودان على مقياس الرسم، من مدينة يعرفها الطالب.' },
  { id: 'widget',   label: 'تجربة تفاعلية', hint: 'ما يفعله الطالب وما يتعلمه منها.' },
  { id: 'other',    label: 'شيء آخر', hint: 'ما تحتاجه بالضبط.' },
];

export default function AskHelpDialog({ lessonId, lessonTitle, onClose }) {
  const [kind, setKind] = useState('language');
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const info = KINDS.find((k) => k.id === kind);

  const send = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/board', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'need', lessonId, kind, text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر النشر');
      setSent(true);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <Dialog open onClose={onClose} title="نُشر طلبك على اللوحة"
        description="يراه الأعضاء من كل المواد. حين يسلّمه أحد، تقبله أنت أو قائد المادة فيُذكر اسمه على الدرس."
        footer={<>
          <Button variant="ghost" onClick={onClose}>تم</Button>
          <Button as={Link} href="/editor/board" variant="primary" icon={Handshake}>افتح اللوحة</Button>
        </>} />
    );
  }

  return (
    <Dialog open onClose={onClose} title="اطلب مساعدة" description={`على درس «${lessonTitle}». طلب صغير محدد يقدر عليه عضو من فريق آخر.`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" loading={busy} disabled={text.trim().length < 10} onClick={send}>انشره على اللوحة</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <Field label="ما نوعه؟">
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </Select>
        </Field>
        <Field label="ما تحتاجه" hint={`${text.length} / 400 — ${info.hint}`} error={error}>
          <Textarea rows={4} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}
