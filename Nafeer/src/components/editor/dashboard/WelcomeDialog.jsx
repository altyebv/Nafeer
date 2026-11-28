'use client';
import { useEffect, useState } from 'react';
import { Button, Dialog, Field, Textarea } from '@/components/ui';

// ─── «رحّب به»: a lead's note to one newcomer ─────────────────────────────────
// Sent as an announcement addressed to them alone (api/lead/team, `announce`
// with `to`), so it lands in their dashboard strip signed with the lead's
// name. One-way: replies go through lesson comments or wherever the team talks.

const TITLE = (subject) => (subject ? `أهلاً بك في فريق ${subject}` : 'أهلاً بك في الفريق');
const DRAFT = (first, subject) =>
  `أهلاً يا ${first}، سعيدين إنك معنا${subject ? ` في ${subject}` : ''}. ابدأ بدرسك الأول، وأي سؤال أنا هنا.`;

export function WelcomeDialog({ member, subject, onClose, onSent }) {
  const first = String(member?.name || '').trim().split(/\s+/)[0] || '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (member) { setText(DRAFT(first, subject)); setError(''); }
  }, [member, first, subject]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/lead/team', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'announce', to: member.id, title: TITLE(subject), body: text.trim() }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'تعذّر الإرسال');
      onSent(member.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!member} onClose={onClose} title={`رحّب بـ${first}`}
      description="تصله على لوحته باسمك، هو وحده يراها."
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button variant="primary" onClick={send} loading={busy} disabled={!text.trim()}>أرسل الترحيب</Button>
        </>
      )}>
      <Field label="رسالتك" hint={`${text.length} / 2000`} error={error}>
        <Textarea rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
    </Dialog>
  );
}
