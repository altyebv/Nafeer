'use client';
import { useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CircleCheck, Eye, MessageCircle, PenLine, Sparkles, Undo2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { Button, cx } from '@/components/ui';
import { useDataStore } from '@/store/dataStore';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { lessonHref, NAV_BY_ID } from '@/components/editor/layout/nav';
import { useSubjectProgress } from '@/components/editor/pages/DashboardNext';
import { useWaiting } from '@/components/editor/pages/DashboardWaiting';
import { inReviewItems } from '@/lib/waiting';
import { recentLessons, SCAFFOLD_TITLE_RE } from '@/lib/lessonReadiness';
import { daysAway, pickNextStep } from '@/lib/nextStep';
import { canHandBack } from '@/lib/board';
import { arCount, formatRelative } from '@/lib/format';

// ─── «الآن»: the one thing to do, then a few smaller ones ────────────────────
// Replaces three stacked sections («ينتظرك», «فريقك», «خطوتك التالية») with one
// card: the most pressing item gets the headline and the button, the rest sit
// in a row of cells under it. A lead's headline is their review queue; anyone
// else's is what came back to them, then their next step.

const TONES = {
  warn:    { icon: 'bg-warn-surface text-warn',       kicker: 'text-warn' },
  info:    { icon: 'bg-info-surface text-info',       kicker: 'text-info' },
  success: { icon: 'bg-success-surface text-success', kicker: 'text-success' },
  accent:  { icon: 'bg-accent-wash text-fg-accent',   kicker: 'text-fg-accent' },
};

const notes = (n) => arCount(n, { one: 'ملاحظة واحدة', two: 'ملاحظتين', few: 'ملاحظات', many: 'ملاحظة' });

function NowFrame({ tone = 'accent', icon: Icon, kicker, title, body, cta, href, cells = [], aside }) {
  const t = TONES[tone];
  return (
    <section aria-label="الآن" className="rounded-card bg-raised border border-line-accent overflow-hidden">
      <div className={cx('p-5 sm:px-6 flex flex-wrap items-center gap-4', aside && 'lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-7')}>
        <div className="flex flex-wrap items-center gap-4 min-w-0 flex-1">
          {Icon && (
            <span className={cx('w-11 h-11 rounded-control flex items-center justify-center shrink-0', t.icon)}>
              <Icon size={22} aria-hidden="true" />
            </span>
          )}
          <div className="flex-1 min-w-[14rem]">
            <p className={cx('t-label font-semibold', t.kicker)}>{kicker}</p>
            <h2 className="t-h3 text-fg-strong">{title}</h2>
            {body && <p className="t-label font-normal text-fg-muted">{body}</p>}
          </div>
          {cta && <Button as={Link} href={href} variant="primary" className="shrink-0">{cta} <ArrowLeft size={16} aria-hidden="true" /></Button>}
        </div>
        {aside}
      </div>
      {cells.length > 0 && (
        <ul className={cx('grid border-t border-line', cells.length > 2 ? 'sm:grid-cols-3' : cells.length === 2 ? 'sm:grid-cols-2' : '')}>
          {cells.map((c, i) => (
            <li key={i} className={cx(i > 0 && 'border-t sm:border-t-0 sm:border-s border-line')}>
              <Link href={c.href} className="flex flex-col gap-0.5 px-5 sm:px-6 py-3 h-full hover:bg-hover transition-colors">
                <span className={cx('t-caption font-semibold', TONES[c.tone]?.kicker || 'text-fg-muted')}>{c.label}</span>
                <span className="t-label text-fg truncate">{c.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// What came back to the member, worded for the headline or for a cell.
function fromWaiting(i) {
  const href = lessonHref(i.lessonId);
  if (i.kind === 'returned') return {
    tone: 'warn', icon: Undo2, kicker: 'الآن · أُعيد إليك', href: `${href}?review=1`, cta: 'افتح الملاحظات',
    title: i.count ? `«${i.title}» ينتظر ${notes(i.count)}` : `«${i.title}» جاهز لإعادة الإرسال`,
    body: [i.by && `من ${i.by}`, i.count ? 'عالجها ثم أعد الإرسال.' : 'عولجت الملاحظات كلها.'].filter(Boolean).join(' · '),
    cell: { tone: 'warn', label: 'أُعيد إليك', text: `«${i.title}»`, href: `${href}?review=1` },
  };
  if (i.kind === 'reply') return {
    tone: 'info', icon: MessageCircle, kicker: `الآن · ${i.flag ? 'تنبيه' : 'تعليق'} على درسك`,
    href: `${href}?notes=1`, cta: 'اقرأه',
    title: `«${i.title}»`, body: i.by ? `من ${i.by} · ${formatRelative(i.at)}` : '',
    cell: { tone: 'info', label: `تعليق${i.by ? ` من ${i.by}` : ''}`, text: `«${i.title}»`, href: `${href}?notes=1` },
  };
  return {
    tone: 'success', icon: CircleCheck, kicker: 'اعتُمد', href, cta: 'افتح الدرس',
    title: `«${i.title}» وصل الطلاب`, body: 'شكراً لك.',
    cell: { tone: 'success', label: 'اعتُمد', text: `«${i.title}»`, href },
  };
}

function fromStep(step) {
  const href = lessonHref(step.x.lesson.id) + (step.x.lesson.reviewState?.returned ? '?review=1' : '');
  return {
    tone: 'accent', icon: PenLine, kicker: `خطوتك التالية · ${step.kicker}`, href, cta: step.cta,
    title: step.title, body: `الوحدة ${step.x.unitN} · الدرس ${step.x.n} · ${step.body}`,
    cell: { tone: 'accent', label: 'بعدها', text: step.title, href },
  };
}

// A board request of theirs (docs/together.md C3): what became of it. A
// delivery waits on them, so it reads in the warn tone; the rest is news.
const kindWord = { language: 'تدقيق لغوي', check: 'تدقيق علمي', example: 'مثال', widget: 'تجربة تفاعلية', image: 'صورة', other: 'طلب' };
export function requestCell(r) {
  const what = `«${r.lessonTitle || 'درسك'}» · ${kindWord[r.kind] || 'طلب'}`;
  if (r.status === 'delivered') return { tone: 'warn', label: `سلّمك ${r.takenName || 'متطوع'} ما طلبت · راجعه`, text: what, href: NAV_BY_ID.board.href };
  if (r.status === 'taken') return { tone: 'info', label: `طلبك عند ${r.takenName || 'متطوع'} · أخذه ${formatRelative(r.takenAt)}`, text: what, href: NAV_BY_ID.board.href };
  return { tone: undefined, label: `طلبك على اللوحة · مفتوح ${formatRelative(r.at)}`, text: what, href: NAV_BY_ID.board.href };
}

// A lesson with the reviewer: nothing to do, but the member should know it
// was not forgotten. Only ever a cell, never the headline.
function fromInReview(i) {
  return {
    cell: { tone: 'info', label: i.at ? `عند المراجِع · أُرسل ${formatRelative(i.at)}` : 'عند المراجِع', text: `«${i.title}»`, href: lessonHref(i.lessonId) },
  };
}

function useMyNow(me) {
  const progress = useSubjectProgress();
  const items = useWaiting(me);
  const lessons = useDataStore(useShallow((s) => s.lessons));
  const inReview = useMemo(() => inReviewItems(lessons, me).map(fromInReview), [lessons, me]);
  const [recent, setRecent] = useState([]);
  useEffect(() => { setRecent(recentLessons()); }, []);
  if (!progress) return null;
  const listed = new Set(items.filter((i) => i.kind === 'returned').map((i) => i.lessonId));
  const step = pickNextStep(progress.all.filter((x) => !listed.has(x.lesson.id)), recent, me);
  return { progress, items: items.map(fromWaiting), step: step && fromStep(step), raw: step, inReview };
}

const FIRST_STEPS = [
  ['العنوان والملخص.', 'سطران يقولان للطالب ماذا سيتعلّم.'],
  ['قسمك الأول.', 'اكتب «/» لتختار نوع العنصر.'],
  ['أرسله للمراجعة.', 'قائد المادة يقرأه ويردّ عليك.'],
];

// How long they were away, from the layout's read (taken before this visit's
// heartbeat). Kept for the browser session, so a reload does not lose it.
const AWAY_KEY = 'nafeer.away';
function useAway() {
  const lastSeenAt = useContext(ContributorContext)?.lastSeenAt;
  const [days, setDays] = useState(0);
  useEffect(() => {
    try {
      const kept = Number(sessionStorage.getItem(AWAY_KEY) || 0);
      const d = kept || daysAway(lastSeenAt);
      if (d) sessionStorage.setItem(AWAY_KEY, String(d));
      setDays(d);
    } catch { setDays(daysAway(lastSeenAt)); }
  }, [lastSeenAt]);
  return days;
}

// «أهلاً بعودتك»: their lesson as they left it, and a kind way out if they
// no longer have time for it — «أعِده للمتاح», as on the lessons list.
function WelcomeBack({ step, lesson, label, days, me, cells, onHandedBack }) {
  const [state, setState] = useState('ask');
  const updateLesson = useDataStore((s) => s.updateLesson);
  const handBack = async () => {
    setState('busy');
    try {
      const res = await fetch(`/api/content/lessons/${lesson.id}/claim`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      // As the lessons list does after the same request (LessonItem.jsx).
      // Thanked first: once the store moves the lesson, this card gives way.
      onHandedBack(label);
      updateLesson(lesson.id, { owner: null, ownerName: '', unclaimed: true });
    } catch { setState('failed'); }
  };
  return (
    <NowFrame {...step} kicker={`أهلاً بعودتك · غبت ${arCount(days, { one: 'يوماً', two: 'يومين', few: 'أيام', many: 'يوماً' })}`}
      title={`${label} كما تركته`}
      body={state === 'failed' ? 'تعذّر إعادته الآن. جرّب من قائمة الدروس.'
        : canHandBack(lesson, me) ? 'تابع من حيث توقفت. وإن لم يعد عندك وقت له، أعِده للمتاح ليتولّاه غيرك.' : step.body}
      cta={step.cta}
      cells={cells}
      aside={canHandBack(lesson, me) && (
        <Button variant="ghost" size="sm" onClick={handBack} loading={state === 'busy'} className="shrink-0">أعِده للمتاح</Button>
      )} />
  );
}

function ContributorNow({ me, firstDay, requests = [] }) {
  const now = useMyNow(me);
  const away = useAway();
  const [handedBack, setHandedBack] = useState(null);
  if (!now) return null;
  const { items, step, raw, progress } = now;
  // Deliveries first (they wait on the member), then the lessons with the
  // reviewer, then requests still open or taken.
  const delivered = requests.filter((r) => r.status === 'delivered').map((r) => ({ cell: requestCell(r) }));
  const pending = requests.filter((r) => r.status !== 'delivered').map((r) => ({ cell: requestCell(r) }));
  const inReview = [...delivered, ...now.inReview, ...pending];

  if (handedBack) {
    return (
      <NowFrame icon={Sparkles} kicker="أعدناه للمتاح" title={`${handedBack} صار متاحاً لغيرك`}
        body="شكراً لما كتبت فيه، ويبقى اسمك في سجله. حين يعود عندك وقت، تجد هنا درساً تتولّاه." />
    );
  }

  // Back after a week or more, with their own lesson waiting.
  const mine = raw?.x.lesson;
  if (away && !items.length && step && mine?.owner === me && !mine.unclaimed) {
    // The scaffold's «الدرس 3» says nothing; its place in the unit does.
    const label = SCAFFOLD_TITLE_RE.test(String(mine.title || '').trim())
      ? `الدرس ${raw.x.n} من الوحدة ${raw.x.unitN}` : `«${mine.title}»`;
    return <WelcomeBack step={step} lesson={mine} label={label} days={away} onHandedBack={setHandedBack} me={me} cells={inReview.slice(0, 3).map((x) => x.cell)} />;
  }

  // Nothing came back and nothing is left to write.
  if (!items.length && !step) {
    return (
      <NowFrame icon={Sparkles} kicker="الآن"
        title={`لا شيء ينتظرك في ${progress.subject.nameAr}`}
        body="دروسك أُرسلت أو اعتُمدت، ولا درس بلا صاحب. شكراً لك."
        cells={inReview.slice(0, 3).map((x) => x.cell)} />
    );
  }

  // A first lesson, with the three steps beside it.
  if (firstDay && !items.length && step) {
    return (
      <NowFrame {...step} kicker="خطوتك الأولى" cells={[]}
        aside={(
          <ol className="w-full flex flex-col gap-3 p-4 rounded-card bg-sunken">
            {FIRST_STEPS.map(([b, t], i) => (
              <li key={i} className="flex gap-3 items-start t-label font-normal text-fg-muted">
                <span className="w-6 h-6 shrink-0 rounded-full border border-line-accent text-fg-accent flex items-center justify-center t-caption">{i + 1}</span>
                <span><strong className="text-fg-strong font-semibold">{b}</strong> {t}</span>
              </li>
            ))}
            <li><Link href={NAV_BY_ID.guide.href} className="t-label text-fg-accent hover:underline">دليل المادة ←</Link></li>
          </ol>
        )} />
    );
  }

  const [head, ...rest] = items.length ? items : [step];
  const cells = [...rest, ...inReview, ...(items.length && step ? [step] : [])].slice(0, 3).map((x) => x.cell);
  return <NowFrame {...head} cells={cells} />;
}

// `inbox` is fetched by the page, which shares it with the team card.
function LeadNow({ me, inbox, failed, requests }) {
  const mine = useMyNow(me);
  const lessons = useDataStore(useShallow((s) => s.lessons));

  const queue = (inbox?.queue.lessons || []).filter((l) => !l.mine);
  // An empty queue (or a failed read) hands the card to their own work.
  if (failed || (inbox && !queue.length)) return <ContributorNow me={me} requests={requests} />;
  if (!inbox) return <NowFrame icon={Eye} tone="info" kicker="الآن" title="جارٍ تحميل صندوق المراجعة…" />;

  const review = NAV_BY_ID.lead.href;
  const [first, ...more] = queue;
  const owner = lessons.find((l) => l.id === first.contentId)?.ownerName;
  const cells = [];
  if (more.length) cells.push({ tone: 'info', label: 'في الصندوق أيضاً', text: more.slice(0, 2).map((l) => `«${l.label}»`).join(' · ') + (more.length > 2 ? ` و${more.length - 2} غيرها` : ''), href: review });
  const image = inbox.imageRequests?.[0];
  if (image) cells.push({ tone: 'accent', label: 'طلب صورة', text: image.note || image.title, href: lessonHref(image.lessonId) });
  const own = mine?.items[0]?.cell || mine?.step?.cell;
  if (own) cells.push({ ...own, label: own.label === 'بعدها' ? 'درسك' : `درسك · ${own.label}`, tone: undefined });

  return (
    <NowFrame tone="info" icon={Eye} href={review} cta="راجعه الآن"
      kicker={`الآن · بانتظار مراجعتك ${queue.length}`}
      title={`«${first.label}»${owner ? ` من ${owner}` : ''}`}
      body={`أُرسل ${formatRelative(first.submittedAt)} · الأقدم في الصندوق.`}
      cells={cells} />
  );
}

export function NowCard({ me, firstDay, inbox = null, inboxFailed = false, requests = [] }) {
  const lead = useContext(ContributorContext)?.lead;
  if (lead?.active && lead.canReview) return <LeadNow me={me} inbox={inbox} failed={inboxFailed} requests={requests || []} />;
  return <ContributorNow me={me} firstDay={firstDay} requests={requests || []} />;
}
