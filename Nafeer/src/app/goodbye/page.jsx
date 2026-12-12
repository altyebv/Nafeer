'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { Card } from '@/components/ui';

// ─── /goodbye (docs/leaving.md) ───────────────────────────────────────────────
// Where someone lands after leaving, instead of the sign-in page. The session
// is already gone, so nothing here needs an account: the first name comes
// from the tab that left (sessionStorage), and the page reads nothing else.

export default function GoodbyePage() {
  const [first, setFirst] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('nafeer-goodbye') || '{}');
      setFirst(String(saved.firstName || '').slice(0, 40));
    } catch {}
  }, []);

  return (
    <div className="min-h-screen bg-page text-fg font-ui flex items-center justify-center px-4 py-10" dir="rtl">
      <div className="w-full max-w-md flex flex-col gap-6">
        <Link href="/" className="flex flex-col items-center gap-1 text-center">
          <span className="t-display font-bold text-fg-accent">نفير</span>
        </Link>
        <Card padding="lg">
          <div className="flex flex-col items-center gap-4 text-center">
            <span aria-hidden="true" className="h-14 w-14 rounded-full bg-accent-wash text-fg-accent flex items-center justify-center">
              <Lock size={24} strokeWidth={1.75} />
            </span>
            <h1 className="t-h2 text-fg-strong">{first ? `شكراً يا ${first}، ورافقتك السلامة` : 'شكراً، ورافقتك السلامة'}</h1>
            <p className="t-body text-fg-muted">
              أُغلق حسابك. ما قدّمته باقٍ في نفير، وطلاب بشير يتعلمون منه كل يوم. سنفتقدك، ونتمنى لك كل الخير في ما هو قادم.
            </p>
            <p className="t-caption text-fg-subtle">
              أرسلنا لك رسالة وداع فيها شهادتك، ورابط يعيد فتح حسابك خلال 14 يوماً إن غيّرت رأيك.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
