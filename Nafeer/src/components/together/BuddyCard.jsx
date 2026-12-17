'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Check, MessageCircle } from 'lucide-react';
import { Button, Card, Dialog, Field, Textarea, cx } from '@/components/ui';
import { formatRelative } from '@/lib/format';

// ─── The buddy on the dashboard (docs/together.md C6) ─────────────────────────
// Read with the dashboard's own request (/api/contributors/activity, `buddy`):
//
//   «مرافقك»        the newcomer's buddy: who, their line, «اسأله» (WhatsApp)
//   «ترافق»         one line per newcomer they guide, and a word when one is quiet
//   the invitation  after a first lesson: write a line about your buddy
//
// The way to a first lesson is words, not a gauge: no percent, no date.

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الإرسال');
  return json;
}

const initial = (name) => String(name || '').trim().charAt(0) || '؟';

function Face({ name, tone = 'accent' }) {
  return (
    <span aria-hidden="true" className={cx('flex size-12 shrink-0 items-center justify-center rounded-full t-title font-semibold',
      tone === 'accent' ? 'bg-accent-wash text-fg-accent' : 'bg-sunken text-fg-strong border border-line')}>
      {initial(name)}
    </span>
  );
}

function EndButton({ pairId, onEnded, label = 'أنهِ المرافقة' }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const end = async () => {
    setBusy(true);
    try { await post('/api/buddy', { action: 'end', pairId }); onEnded(); } catch { setBusy(false); }
  };
  if (!ask) return <button type="button" onClick={() => setAsk(true)} className="t-caption text-fg-subtle underline underline-offset-2 hover:text-fg">{label}</button>;
  return (
    <span className="flex items-center gap-2 t-caption text-fg-muted">
      تنتهي المرافقة ولا تعود.
      <Button size="sm" variant="ghost" onClick={() => setAsk(false)}>تراجع</Button>
      <Button size="sm" onClick={end} loading={busy}>أنهِها</Button>
    </span>
  );
}

function MyBuddy({ mine, showSteps }) {
  const [ended, setEnded] = useState(false);
  if (ended) return null;
  // No buddy (declined, or no volunteer free): say nothing. «لا أحد متاح»
  // on every dashboard read as a promise nobody keeps; the card appears
  // the day a volunteer is matched.
  if (mine.none) return null;
  const b = mine.buddy;
  return (
    <Card padding="lg" className="border-line-accent">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Face name={b.name} />
          <span className="flex flex-col gap-0.5 min-w-0 flex-1">
            <span className="t-caption text-fg-accent">مرافقك</span>
            <span className="t-title font-semibold text-fg-strong">
              {b.username ? <Link href={`/contributor/${b.username}`} className="hover:underline">{b.name}</Link> : b.name}
              {b.subject && <span className="text-fg-muted font-normal"> · {b.subject}</span>}
            </span>
          </span>
        </div>
        {b.hello && <p className="read t-body text-fg">«{b.hello}»</p>}
        <div className="flex flex-wrap items-center gap-3">
          {b.whatsapp
            ? <Button as="a" href={b.whatsapp} target="_blank" rel="noopener noreferrer" variant="primary" icon={MessageCircle}>اسأله</Button>
            : <span className="t-caption text-fg-subtle">لم يضع {b.firstName} رقم واتساب بعد.</span>}
          <span className="t-caption text-fg-subtle">يرافقك من مادة أخرى حتى يُعتمد أول درس لك، وليس من يراجع عملك.</span>
        </div>
        {showSteps && (
          <ol aria-label="طريقك لأول درس" className="flex flex-col gap-2 p-3 rounded-control bg-sunken">
            {mine.steps.map((s) => (
              <li key={s.key} className={cx('flex items-center gap-2 t-label font-normal', s.done ? 'text-fg' : 'text-fg-muted')}>
                <span aria-hidden="true" className={cx('flex size-[18px] shrink-0 items-center justify-center rounded-full border',
                  s.done ? 'bg-success border-success text-fg-on-accent' : 'border-line-strong')}>
                  {s.done && <Check size={12} strokeWidth={3} />}
                </span>
                <span>{s.label}</span>
                <span className="sr-only">{s.done ? '— تمّ' : '— لم يتمّ بعد'}</span>
              </li>
            ))}
          </ol>
        )}
        <span><EndButton pairId={mine.pairId} onEnded={() => setEnded(true)} label="لا أحتاج مرافقاً" /></span>
      </div>
    </Card>
  );
}

function Guiding({ guiding }) {
  const [gone, setGone] = useState({});
  const list = guiding.filter((g) => !gone[g.pairId]);
  if (!list.length) return null;
  return (
    <Card padding="lg" title="ترافق">
      <ul className="flex flex-col gap-3">
        {list.map((g) => (
          <li key={g.pairId} className="flex flex-col gap-2 p-3 rounded-control bg-sunken">
            <div className="flex items-center gap-3">
              <Face name={g.name} tone="plain" />
              <span className="flex flex-col gap-0.5 min-w-0 flex-1">
                <span className="t-label text-fg-strong">{g.name}{g.subject && <span className="text-fg-muted font-normal"> · {g.subject}</span>}</span>
                <span className="t-caption text-fg-subtle">{g.line}{g.lastActiveAt ? ` · آخر نشاط ${formatRelative(g.lastActiveAt)}` : ''}</span>
              </span>
              {g.whatsapp && <Button as="a" href={g.whatsapp} target="_blank" rel="noopener noreferrer" size="sm" icon={MessageCircle}>واتساب</Button>}
            </div>
            {g.quiet && (
              <p className="t-caption text-fg-muted border-s-2 border-accent ps-2">
                لم يكتب {g.firstName} شيئاً منذ أسبوع. ربما تكفيه كلمة منك. (لا يرى هذا أحد غيرك.)
              </p>
            )}
            <span className="flex justify-end"><EndButton pairId={g.pairId} onEnded={() => setGone((m) => ({ ...m, [g.pairId]: true }))} /></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Invite({ invite }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (done === 'later') return null;

  const later = async () => {
    setDone('later');
    await post('/api/buddy', { action: 'invite-done', pairId: invite.pairId }).catch(() => {});
  };
  const send = async () => {
    setBusy(true); setError(null);
    try {
      await post('/api/honours', { action: 'testimonial', to: invite.username, text });
      await post('/api/buddy', { action: 'invite-done', pairId: invite.pairId }).catch(() => {});
      setOpen(false); setDone('sent');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <Card padding="lg" className="border-line-accent">
      {done === 'sent' ? (
        <p role="status" className="t-label font-normal text-fg-accent">وصلت كلمتك، وتظهر في ملف {invite.firstName} حين يوافق عليها.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <span className="t-caption text-fg-accent">انتهت المرافقة</span>
          <p className="t-body text-fg">اعتُمد أول درس لك، بمرافقة {invite.firstName}. هل تكتب عنه سطراً يظهر في ملفه بعد موافقته؟</p>
          <span className="flex flex-wrap gap-2 justify-end">
            <Button variant="ghost" onClick={later}>لاحقاً</Button>
            <Button variant="primary" onClick={() => setOpen(true)}>اكتب عنه</Button>
          </span>
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} size="sm" title={`عن ${invite.firstName}`}
        description="جملة واحدة عن مرافقته لك. لا تظهر إلا بعد موافقته."
        footer={(
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>إلغاء</Button>
            <Button variant="primary" onClick={send} loading={busy} disabled={text.trim().length < 10}>أرسلها</Button>
          </>
        )}>
        <Field label="كلمتك" error={error} hint={`${text.trim().length} / 200`}>
          <Textarea rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      </Dialog>
    </Card>
  );
}

// «تحب ترحّب بالجدد؟»: asked once, of a lead or someone whose lesson was
// approved. Yes is the «أرحّب بالجدد» switch of «ملفي».
function Ask() {
  const [state, setState] = useState('ask');
  const answer = async (action) => {
    setState(action === 'welcome' ? 'yes' : 'gone');
    await post('/api/buddy', { action }).catch(() => {});
  };
  if (state === 'gone') return null;
  return (
    <Card padding="lg" className="border-line-accent">
      {state === 'yes' ? (
        <p role="status" className="t-label font-normal text-fg">
          شكراً لك. نخبرك هنا حين يصلك عضو جديد. أضف رقم واتساب وسطر ترحيب من{' '}
          <Link href="/editor/profile" className="text-fg-accent hover:underline">«ملفي»</Link> ليسهل عليه سؤالك.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <span className="t-caption text-fg-accent">صرت تعرف الطريق</span>
          <p className="t-body text-fg">
            تحب ترافق عضواً جديداً من مادة أخرى حتى يُعتمد أول درس له؟ يسألك عن المحرر والمراجعة، لا عن مادته.
            لا ترافق أكثر من اثنين معاً، وتُنهي المرافقة متى شئت.
          </p>
          <span className="flex flex-wrap gap-2 justify-end">
            <Button variant="ghost" onClick={() => answer('not-now')}>ليس الآن</Button>
            <Button variant="primary" onClick={() => answer('welcome')}>نعم، أرحّب بالجدد</Button>
          </span>
        </div>
      )}
    </Card>
  );
}

/** Nothing until the dashboard's request returns; nothing at all when no buddy applies. */
export default function BuddyCard({ buddy, firstDay = false }) {
  if (!buddy) return null;
  return (
    <>
      {buddy.invite && <Invite invite={buddy.invite} />}
      {buddy.ask && !buddy.invite && <Ask />}
      {buddy.mine && <MyBuddy mine={buddy.mine} showSteps={!firstDay} />}
      {buddy.guiding?.length > 0 && <Guiding guiding={buddy.guiding} />}
    </>
  );
}
