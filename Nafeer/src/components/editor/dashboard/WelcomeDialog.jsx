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

// «اطمئن عليه»: the same dialog for a quiet member (api/lead/team `checkin`).
// It goes by email too, since a quiet member is not reading the dashboard;
// it offers a way out rather than pressing for the lesson.
const CHECKIN_DRAFT = (first) =>
  `السلام عليكم يا ${first}، افتقدناك في الفريق. كيف حالك؟ درسك ينتظرك متى ما رجعت، وإن ما عندك وقت الآن فلا بأس: تقدر تعيده للمتاح من لوحتك، ويبقى اسمك على ما كتبت.`;

export function WelcomeDialog({ member, subject, onClose, onSent, kind = 'welcome' }) {
  const checkin = kind === 'checkin';
  const first = String(member?.name || '').trim().split(/\s+/)[0] || '';
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (member) { setText(checkin ? CHECKIN_DRAFT(first) : DRAFT(first, subject)); setError(''); }
  }, [member, first, subject, checkin]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/lead/team', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checkin
          ? { action: 'checkin', to: member.id, body: text.trim() }
          : { action: 'announce', to: member.id, title: TITLE(subject), body: text.trim() }),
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
    <Dialog open={!!member} onClose={onClose} title={checkin ? `اطمئن على ${first}` : `رحّب بـ${first}`}
      description={checkin ? 'تصله على لوحته وفي بريده، باسمك. هو وحده يراها.' : 'تصله على لوحته باسمك، هو وحده يراها.'}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button variant="primary" onClick={send} loading={busy} disabled={text.trim().length < (checkin ? 10 : 1)}>{checkin ? 'أرسلها' : 'أرسل الترحيب'}</Button>
        </>
      )}>
      <Field label="رسالتك" hint={`${text.length} / ${checkin ? 1000 : 2000}`} error={error}>
        <Textarea rows={4} maxLength={checkin ? 1000 : 2000} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
    </Dialog>
  );
}
