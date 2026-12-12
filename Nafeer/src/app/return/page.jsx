'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Card } from '@/components/ui';

// ─── /return (docs/leaving.md) ────────────────────────────────────────────────
// The goodbye email's «أعد فتح حسابي». The token arrives in the #fragment, is
// cleared from the address bar, and posted once. No sign-in: the link is the
// proof. Opening the page is the act, as the email says.

export default function ReturnPage() {
  const [state, setState] = useState({ phase: 'checking' });
  const sent = useRef(false);

  useEffect(() => {
    // The token works once: never post it twice (React runs effects twice in dev).
    if (sent.current) return;
    sent.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    if (token) window.history.replaceState(null, '', '/return');
    if (!token) { setState({ phase: 'missing' }); return; }

    fetch('/api/leave/return', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => ({ status: r.status, j: await r.json().catch(() => ({})) }))
      .then(({ status, j }) => {
        if (j.ok) setState({ phase: 'back', ...j.data });
        else setState({ phase: status === 410 ? 'expired' : 'invalid', error: j.error });
      })
      .catch(() => setState({ phase: 'invalid', error: 'تعذّر الاتصال بالخادم' }));
  }, []);

  return (
    <div className="min-h-screen bg-page text-fg font-ui flex items-center justify-center px-4 py-10" dir="rtl">
      <div className="w-full max-w-md flex flex-col gap-6">
        <Link href="/" className="flex flex-col items-center gap-1 text-center">
          <span className="t-display font-bold text-fg-accent">نفير</span>
        </Link>
        <Card padding="lg">
          <div className="flex flex-col items-center gap-4 text-center" role="status">
            {state.phase === 'checking' && <p className="t-body text-fg-muted">نفتح حسابك…</p>}

            {state.phase === 'back' && (<>
              <h1 className="t-h2 text-fg-strong">أهلاً بعودتك يا {state.firstName}</h1>
              <p className="t-body text-fg-muted">
                فتحنا حسابك كما كان{state.subjectName ? ` في فريق ${state.subjectName}` : ''}. ادخل من حيث توقفت.
              </p>
              <p className="t-caption text-fg-subtle">ما تولّاه غيرك من دروسك في غيابك يبقى معه، والباقي عاد إليك.</p>
              <Button as={Link} href="/signin" variant="primary">ادخل إلى نفير</Button>
            </>)}

            {state.phase === 'expired' && (<>
              <h1 className="t-h2 text-fg-strong">انتهت مهلة هذا الرابط</h1>
              <p className="t-body text-fg-muted">مرّت 14 يوماً على مغادرتك، فحُذفت بياناتك الشخصية. نحب أن تعود: قدّم طلب انضمام جديداً.</p>
              <Button as={Link} href="/join" variant="primary">انضم للنفير</Button>
            </>)}

            {(state.phase === 'invalid' || state.phase === 'missing') && (<>
              <h1 className="t-h2 text-fg-strong">الرابط غير صالح</h1>
              <p className="t-body text-fg-muted">
                {state.phase === 'missing' ? 'لا يوجد رابط عودة في هذا العنوان. افتحه من رسالة الوداع.' : (state.error || 'ربما استُعمل من قبل.')}
              </p>
              <p className="t-caption text-fg-subtle">إن كنت فتحت حسابك من قبل، فادخل كالمعتاد.</p>
              <Link href="/signin" className="text-fg-accent hover:underline">تسجيل الدخول</Link>
            </>)}
          </div>
        </Card>
      </div>
    </div>
  );
}
