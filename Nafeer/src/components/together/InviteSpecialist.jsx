'use client';
import { useContext, useState } from 'react';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { UserPlus } from 'lucide-react';
import { Button, Card, Field, Input } from '@/components/ui';
import { SkillChecks } from './SkillsCard';

// «ادعُ متخصصاً» on the lead's team page (docs/together.md C4): someone you
// trust with a skill — a designer, a proofreader, a developer — joins without
// an interview and without a subject, and works from the board for every
// team. Your subject's members still come through recruiting.

export default function InviteSpecialist() {
  // The owner invites from the admin dashboard instead.
  const admin = useContext(ContributorContext)?.role === 'admin';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [skills, setSkills] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);

  const send = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/lead/invite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, skills }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّرت الدعوة');
      setSent({ name, mailed: json.data?.email?.ok !== false });
      setName(''); setEmail(''); setSkills([]);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (admin) return null;
  return (
    <Card title="ادعُ متخصصاً">
      <p className="t-body text-fg-muted mb-4">
        شخص تثق به يرسم أو يدقّق أو يبرمج: ينضم بلا مقابلة وبلا مادة، ويساعد كل الفرق من اللوحة. أعضاء مادتك يأتون من المتقدمين كما هم.
      </p>
      {sent && (
        <p role="status" className="t-label text-success mb-3">
          {sent.mailed ? `أُرسلت الدعوة إلى ${sent.name}.` : `أُنشئت دعوة ${sent.name}، لكن تعذّر إرسال البريد. أخبر المشرف.`}
        </p>
      )}
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="الاسم"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="البريد"><Input dir="ltr" type="email" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} /></Field>
        </div>
        <fieldset>
          <legend className="t-label text-fg mb-2">مهاراته</legend>
          <SkillChecks value={skills} onChange={setSkills} idBase="invite-skill" />
        </fieldset>
        {error && <p role="alert" className="t-label text-danger">{error}</p>}
        <div className="flex justify-end">
          <Button variant="primary" icon={UserPlus} loading={busy} disabled={!name.trim() || !email.trim() || !skills.length} onClick={send}>
            أرسل الدعوة
          </Button>
        </div>
      </div>
    </Card>
  );
}
