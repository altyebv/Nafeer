'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button, Field, Input, cx } from '@/components/ui';
import NafeerPrivacyLink from '@/components/NafeerPrivacyLink';
import { formatDate, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── /join/status?token=… ─────────────────────────────────────────────────────
// The applicant's one lasting link (canvas board «صفحة حالة طلبك»): where the
// application is, who is waiting on whom and since when, and the link for the
// next step. Without a valid token it offers to re-send the link by email.

export default function StatusPage() {
  return <Suspense fallback={null}><Status /></Suspense>;
}

function Status() {
  const params = useSearchParams();
  const token = params.get('token');
  const justSent = params.get('sent') === '1';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token) { setError('no-token'); return; }
    fetch(`/api/contributors/status?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((j) => (j.ok ? setData(j.data) : setError(j.error || 'لم نجد الطلب')))
      .catch(() => setError('تعذّر الاتصال'));
  }, [token]);

  return (
    <div className="min-h-screen bg-page text-fg font-ui" dir="rtl">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
        <header className="flex items-center justify-between">
          <Link href="/" className="t-title font-bold text-fg-accent">نفير</Link>
        </header>
        {error ? <Resend reason={error} /> : !data ? <p className="t-body text-fg-subtle">جارٍ التحميل…</p> : <Application d={data} token={token} justSent={justSent} />}
        <p className="t-caption text-fg-subtle"><NafeerPrivacyLink /></p>
      </div>
    </div>
  );
}

// The team's address — the same one every applicant email replies to.
const CONTACT = 'zool@nafeer4sudan.site';

const COPY = {
  new:        ['وصل طلبك', 'نراجع طلبك الآن. إن اجتاز المراجعة الأولية تصلك دعوة المقابلة على بريدك، وتظهر هنا أيضاً. لا شيء مطلوب منك حتى ذلك الحين.'],
  invited:    ['المقابلة بانتظارك', 'أسئلة قصيرة ومهمة صغيرة، نحو 15 دقيقة. تُحفظ إجاباتك على جهازك أولاً بأول.'],
  answered:   ['وصلت إجاباتك', 'فريق الإدارة يقرأ طلبك كاملاً. ستصلك رسالة حين يقرر، وتراه هنا أيضاً.'],
  onboarding: ['أهلاً بك في نفير', 'قُبل طلبك. بقيت خطوة واحدة: حسابك، ثم أول درس.'],
  approved:   ['أنت مساهم في نفير', 'حسابك جاهز.'],
  rejected:   ['شكراً لك', 'لم نقبل الطلب لهذا الدور الآن. يمكنك التقديم لدور آخر يحتاج متطوعين.'],
  left:       ['شكراً لك', 'غادرت نفير، ونتمنى لك كل الخير. رسالة الوداع في بريدك فيها رابط يعيد فتح حسابك خلال 14 يوماً، وبعدها يكون الرجوع بطلب جديد.'],
  pool:       ['شكراً لك', 'لمسنا فيك إمكانيات بنقدّرها، لكن ما في مكان في المجموعة الحالية. اختار أدناه كيف تبقى قريباً منّا — أو لا شيء، القرار ليك.'],
};

function Application({ d, token, justSent }) {
  const first = d.name.split(' ')[0];
  const [title, lead] = COPY[d.stage] || COPY.new;
  const subject = d.subjects.map((id) => SUBJECTS_BY_ID[id]?.nameAr).filter(Boolean).join('، ');

  const order = ['sent', 'interview', 'review', 'decision', 'account'];
  const at = { new: 1, invited: 1, answered: 2, onboarding: 4, approved: 5, rejected: 3, pool: 3, left: 5 }[d.stage] ?? 1;
  const rejected = d.stage === 'rejected' || d.stage === 'pool';
  const stages = [
    ['أرسلت طلبك', formatDate(d.submittedAt, 'medium')],
    ['المقابلة', d.answeredAt ? `أرسلتها ${formatDate(d.answeredAt, 'short')}` : d.interviewExpired ? 'انتهت صلاحية الرابط — اطلب رابطاً جديداً بالرد على بريدنا' : d.interviewExpiresAt ? `الرابط صالح حتى ${formatDate(d.interviewExpiresAt, 'short')}` : ''],
    ['فريق الإدارة يقرأ طلبك', d.stage === 'answered' ? `ينتظر ${formatRelative(d.answeredAt)}` : d.decidedAt ? 'قُرئ' : ''],
    [rejected ? 'القرار' : 'القبول', d.decidedAt ? `${rejected ? 'لم يُقبل' : 'قُبلت'} ${formatDate(d.decidedAt, 'short')}` : ''],
    ['حسابك ودرسك الأول', d.stage === 'approved' ? 'جاهز'
      : d.stage === 'onboarding' ? (d.onboardingExpired ? 'انتهت صلاحية الرابط — اطلب رابطاً جديداً بالرد على بريدنا'
        : d.onboardingExpiresAt ? `بانتظارك الآن — الرابط صالح حتى ${formatDate(d.onboardingExpiresAt, 'short')}` : 'بانتظارك الآن') : ''],
  ];

  // A link that ran out: they ask for a new one by mail (the team renews it
  // from the overview's «روابط انتهت»).
  const expiredLink = (d.stage === 'invited' && d.interviewExpired) || (d.stage === 'onboarding' && d.onboardingExpired);
  const action = expiredLink
    ? { href: `mailto:${CONTACT}?subject=${encodeURIComponent(`رابط جديد لطلبي — ${d.name}`)}`, external: true, label: 'اطلب رابطاً جديداً',
        text: 'انتهت صلاحية الرابط. راسلنا ونرسل ليك رابطاً جديداً، يبدأ موعده من وقت استلامه.' }
    : d.stage === 'invited' && d.interviewToken
    ? { href: `/interview?token=${d.interviewToken}`, label: 'ابدأ المقابلة', text: 'المقابلة بانتظارك — نحو 15 دقيقة.' }
    : d.stage === 'onboarding' && d.onboardingToken
      ? { href: `/onboard?token=${d.onboardingToken}`, label: 'أنشئ حسابك', text: 'دقيقة واحدة: كلمة مرور ورابط ملفك.' }
      : d.stage === 'approved'
        ? { href: '/signin', label: 'ادخل', text: 'حسابك جاهز.' }
        : rejected
          ? { href: '/join', label: 'قدّم لدور آخر', text: 'أدوار ما زالت تحتاج متطوعين.' }
          : null;

  return (
    <>
      {justSent && (
        <p role="status" className="p-3 rounded-card bg-success-surface border border-success-border t-label text-success">
          وصل طلبك. أرسلنا هذا الرابط إلى بريدك — إن لم تجده فانظر في مجلد الرسائل غير المرغوبة.
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="t-caption text-fg-subtle">طلبك · {[d.roleName, subject].filter(Boolean).join(' · ')}</span>
        <h1 className="t-h1 text-fg-strong">{rejected ? `${title}، ${first}` : d.stage === 'onboarding' ? `${title} يا ${first}` : title}</h1>
        <p className="t-body text-fg-muted">{lead}</p>
      </div>

      <ol className="flex flex-col gap-4 p-5 rounded-card bg-raised border border-line">
        {stages.map(([label, note], k) => {
          const done = k < at;
          const cur = k === at && !rejected;
          const bad = rejected && k === 3;
          return (
            <li key={order[k]} className="flex gap-3 items-start" aria-current={cur ? 'step' : undefined}>
              <span className={cx('w-7 h-7 shrink-0 rounded-chip border inline-flex items-center justify-center t-caption',
                bad ? 'border-danger text-danger bg-danger-surface' : done ? 'border-success text-success bg-success-surface' : cur ? 'border-line-accent text-fg-accent bg-accent-wash' : 'border-line-strong text-fg-subtle')}>
                {bad ? '×' : done ? '✓' : k + 1}
              </span>
              <span className="flex flex-col gap-0.5">
                <strong className={cx('t-ui', done || cur ? 'text-fg-strong' : 'text-fg-subtle')}>{label}</strong>
                {note && <span className="t-caption text-fg-muted">{note}</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {action && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-card border border-line-accent bg-selected">
          <span className="t-label text-fg">{action.text}</span>
          <Button as={action.external ? 'a' : Link} href={action.href} variant="primary">{action.label}</Button>
        </div>
      )}

      {rejected && (
        <div id="options" className="flex flex-col gap-4">
          {d.stage === 'pool' && (
            <OptIn id="pool" field="pool" token={token} since={d.poolJoinedAt} title="🌱 مجموعة المواهب"
              pitch="نحتفظ ببياناتك واهتماماتك بموافقتك، عشان نتواصل معاك لما تظهر فرص جديدة بتناسب مهاراتك واحتياجات الفريق."
              consent="أوافق على الاحتفاظ ببيانات طلبي والتواصل معي عند فتح فرص جديدة."
              join="انضم إلى مجموعة المواهب" leave="الخروج من مجموعة المواهب"
              joined={(at) => `أنت في مجموعة المواهب منذ ${at}. حنتواصل معاك لما تظهر فرصة تناسبك 🌱`} />
          )}
          <OptIn id="friends" field="friend" token={token} since={d.friendSince} title="🌿 أصدقاء بشير"
            pitch="مساحة بنحتفي فيها بالناس البشاركوا اهتمامنا بالفكرة وبدعموا رسالتنا، حتى لو ما كانت عندهم فرصة للانضمام للفريق حالياً."
            consent="أوافق على ظهور اسمي ضمن قائمة أصدقاء بشير على منصات المبادرة."
            join="انضم إلى أصدقاء بشير" leave="إلغاء الانضمام وإخفاء اسمي"
            joined={(at) => `أنت من أصدقاء بشير منذ ${at}. شكراً لأنك جزء من الحكاية 🌿`} />
        </div>
      )}

      {!['approved', 'onboarding'].includes(d.stage) && (
        <div className="flex flex-col gap-2">
          <span className="t-caption text-fg-subtle">في الانتظار</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Link href="/demo" className="flex flex-col gap-1 p-4 rounded-card border border-line bg-raised hover:border-line-strong">
              <strong className="t-ui text-fg-strong">جرّب بشير كما يراه الطالب</strong>
              <span className="t-caption text-fg-muted">العرض التجريبي · دقيقتان</span>
            </Link>
            <Link href="/prejoin" className="flex flex-col gap-1 p-4 rounded-card border border-line bg-raised hover:border-line-strong">
              <strong className="t-ui text-fg-strong">لماذا نفير؟</strong>
              <span className="t-caption text-fg-muted">القصة كاملة</span>
            </Link>
          </div>
        </div>
      )}
      <p className="t-caption text-fg-subtle">هذه الصفحة على رابط في بريدك يبقى صالحاً حتى ينتهي طلبك.</p>
    </>
  );
}

// A rejected applicant's own choices (PATCH /api/contributors/status):
// «أصدقاء بشير» (#friends, name listed publicly) and, when the owner invited
// them, «مجموعة المواهب» (#pool, kept on file and contacted). Each is its own
// consent and can be undone here. The mails link to #friends or #options.
function OptIn({ id, field, token, since: initial, title, pitch, consent, join, leave, joined }) {
  const [since, setSince] = useState(initial);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash === id || (hash === 'options' && id === 'pool')) document.getElementById(id)?.scrollIntoView({ block: 'center' });
  }, [id]);

  const set = async (on) => {
    setBusy(true); setError(null);
    try {
      const j = await fetch('/api/contributors/status', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, [field]: on }),
      }).then((r) => r.json());
      if (!j.ok) throw new Error(j.error);
      setSince(field === 'pool' ? j.data.poolJoinedAt : j.data.friendSince); setAgree(false);
    } catch (e) {
      setError(e.message || 'تعذّر الحفظ');
    }
    setBusy(false);
  };

  return (
    <section id={id} className="flex flex-col gap-3 p-5 rounded-card border border-line-accent bg-selected">
      <h2 className="t-title text-fg-strong">{title}</h2>
      {since ? (
        <>
          <p className="t-body text-fg">{joined(formatDate(since, 'short'))}</p>
          <div><Button size="sm" variant="ghost" loading={busy} onClick={() => set(false)}>{leave}</Button></div>
        </>
      ) : (
        <>
          <p className="t-body text-fg-muted">{pitch}</p>
          <label className="flex items-start gap-2 t-label text-fg cursor-pointer">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} disabled={busy} />
            <span>{consent}</span>
          </label>
          <div><Button variant="primary" loading={busy} disabled={!agree} onClick={() => set(true)}>{join}</Button></div>
        </>
      )}
      {error && <p className="t-caption text-danger" role="alert">{error}</p>}
    </section>
  );
}

// No (valid) link: offer to email it again. The answer is the same whether or
// not the address applied, so nobody can probe for applicants.
function Resend({ reason }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const send = async () => {
    setBusy(true);
    await fetch('/api/contributors/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }).catch(() => {});
    setBusy(false); setSent(true);
  };
  return (
    <div className="flex flex-col gap-4">
      <h1 className="t-h1 text-fg-strong">رابط طلبك</h1>
      <p className="t-body text-fg-muted">
        {reason === 'no-token' ? 'تتابع طلبك من الرابط الذي أرسلناه إلى بريدك.' : 'هذا الرابط غير صالح أو انتهى.'} اكتب بريدك ونرسل إليه رابط طلبك من جديد.
      </p>
      {sent ? (
        <p role="status" className="p-3 rounded-card bg-success-surface border border-success-border t-label text-success">
          إن كان لهذا البريد طلب، فقد أرسلنا إليه الرابط الآن. انظر أيضاً في مجلد الرسائل غير المرغوبة.
        </p>
      ) : (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <Field label="البريد الإلكتروني" className="flex-1"><Input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
          <Button variant="primary" loading={busy} disabled={!email.includes('@')} onClick={send}>أرسل الرابط</Button>
        </div>
      )}
      <p className="t-caption text-fg-subtle">لم تقدّم بعد؟ <Link href="/join" className="text-fg-accent hover:underline">قدّم الآن</Link></p>
    </div>
  );
}
