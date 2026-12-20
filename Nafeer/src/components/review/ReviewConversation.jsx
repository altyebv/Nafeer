'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpLeft, CheckCheck, CornerDownLeft, RotateCcw, Undo2, X } from 'lucide-react';
import { Badge, Button, Card, ConfirmButton, EmptyState, Textarea, cx } from '@/components/ui';
import { arCount, formatDate, formatRelative, formatNumber } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import AdminBadge from '@/components/people/AdminBadge';
import { MAX_RETURN_COMMENTS, noteActionError } from '@/lib/review';
import { LessonReader, reviewCall } from '@/components/review/LessonReview';
import ReviewWalk from '@/components/review/ReviewWalk';
import { Levels } from '@/components/editor/lesson/LessonReadiness';
import { useGuide } from '@/components/editor/guide/useGuide';
import { clearWalk, isRoundTwo, loadWalk, reconcileWalk, saveWalk, walkComplete, walkSteps } from '@/lib/walk';

// ─── Review as a conversation (docs/review-conversation.md R1) ───────────────
// The list of conversations, sorted by whose turn it is, and one lesson's
// thread: rounds, the reviewer's notes with the author's answers, what the
// author changed, and a composer that holds the decision. The lesson itself
// sits beside the thread; clicking a part of it anchors the next comment.
//
// Shared by the lead's inbox and the owner's dashboard; each passes its
// `endpoints` (components/review/LessonReview.jsx). Nothing polls: «حدّث»
// and every action reload what they changed.

const TYPE = { lesson: 'درس', concept: 'مفهوم', feedItem: 'بطاقة', question: 'سؤال' };
const GROUPS = [
  { id: 'me',   label: 'دورك' },
  { id: 'them', label: 'دورهم' },
  { id: 'done', label: 'انتهت هذا الأسبوع' },
];

/** The author left the subject or is paused (R5): what a return means now. */
function AuthorAway({ row, endpoints }) {
  if (!row.ownerState || row.mine) return null;
  const who = row.owner || 'صاحب الدرس';
  const gone = row.ownerState === 'gone';
  return (
    <p role="note" className={cx('t-label font-normal p-3 rounded-card border',
      gone ? 'bg-warn-surface border-warn-border text-warn' : 'bg-info-surface border-info-border text-info')}>
      {gone
        ? `${who} لم يعد في فريق المادة، فلن يصله ما تُرجعه. اعتمده إن كان جاهزاً، أو أسنده لعضو آخر يكمله.`
        : `${who} موقوف الآن: يقرأ ولا يعدّل. ما تُرجعه ينتظره حتى يُرفع الإيقاف، أو أسنده لغيره.`}
      {endpoints.teamHref && <> <a href={endpoints.teamHref} className="underline">أسنده من صفحة الفريق</a></>}
    </p>
  );
}

/** One line under a conversation's title: why it is where it is. */
function whyLine(row) {
  const ago = formatRelative(row.at);
  switch (row.why) {
    case 'review':
      if (row.mine) return 'عملك · يراجعه غيرك';
      if (row.ownerState === 'gone') return `غادر ${row.owner || 'صاحبه'} الفريق · أُرسل ${ago}`;
      return row.round > 1 ? `عاد إليك ${ago} · الجولة ${formatNumber(row.round)}` : `أُرسل ${ago}`;
    case 'answered':
      return `ردّ ${row.owner || 'صاحبه'} على ملاحظة · ${ago}`;
    case 'returned':
      if (!row.mine && row.ownerState) return `${row.ownerState === 'gone' ? 'غادر' : 'أُوقف'} ${row.owner || 'صاحبه'} · أُعيد ${ago}`;
      return row.mine ? `درسك · أُعيد إليك ${ago}` : `عند ${row.owner || 'صاحبه'} · أُعيد ${ago}`;
    case 'stale':
      return `مسودة ساكنة · آخر تعديل ${ago}`;
    case 'approved':
      return `اعتُمد ${ago}`;
    default:
      return ago;
  }
}

export function ConversationList({ rows, selected, onSelect, doneDays = 7 }) {
  const groups = GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => r.turn === g.id) }));
  return (
    <nav aria-label="المحادثات" className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`conv-${g.id}`} className="flex flex-col gap-1.5">
          <h2 id={`conv-${g.id}`} className={cx('t-caption font-semibold px-1', g.id === 'me' ? 'text-fg-accent' : 'text-fg-subtle')}>
            {g.label} · {formatNumber(g.rows.length)}
          </h2>
          {!g.rows.length && (
            <p className="t-caption text-fg-subtle px-1">
              {g.id === 'me' ? 'لا شيء ينتظرك الآن.' : g.id === 'them' ? 'لا شيء عند أصحابه.' : `لا اعتمادات في آخر ${formatNumber(doneDays)} أيام.`}
            </p>
          )}
          {g.rows.map((r) => {
            const on = r.contentId === selected;
            return (
              <button key={r.contentId} type="button" aria-pressed={on} onClick={() => onSelect(r.contentId)}
                className={cx('flex flex-col gap-1 p-3 rounded-card border text-start transition-colors',
                  on ? 'bg-selected border-line-accent' : 'bg-raised border-line hover:border-line-strong',
                  g.id !== 'me' && !on && 'opacity-90')}>
                <span className="flex items-start justify-between gap-2">
                  <strong className="t-ui text-fg-strong min-w-0">{r.title}</strong>
                  {r.cover && <Badge size="sm" tone="info">بالنيابة · {SUBJECTS_BY_ID[r.cover]?.nameAr || r.cover}</Badge>}
                  {r.type === 'items' && <Badge size="sm">{arCount(r.items.length, { one: 'عنصر واحد', two: 'عنصران', few: 'عناصر', many: 'عنصراً' })}</Badge>}
                </span>
                <span className="t-caption text-fg-subtle">
                  {r.owner && r.why !== 'returned' && r.why !== 'answered' ? `${r.owner} · ` : ''}{whyLine(r)}
                </span>
                {r.tally?.total > 0 && (
                  <span className="flex flex-wrap gap-1.5">
                    {r.round > 1 && r.status === 'review' && <Badge size="sm" tone="warn">الجولة {formatNumber(r.round)}</Badge>}
                    <Badge size="sm" tone={r.tally.open ? 'neutral' : 'success'}>
                      حُسمت {formatNumber(r.tally.fixed + r.tally.dropped)} من {formatNumber(r.tally.total)}
                    </Badge>
                    {r.tally.escalated > 0 && <Badge size="sm" tone="info">عند المؤسس</Badge>}
                  </span>
                )}
              </button>
            );
          })}
        </section>
      ))}
    </nav>
  );
}

// ─── One conversation ─────────────────────────────────────────────────────────

/**
 * `row` is the conversation as the list has it: { contentId, type, title,
 * owner, mine, status, why }. Lessons get the thread; concepts, cards and
 * questions sent alone come grouped per lesson (`type: 'items'`, R5).
 */
export function ReviewThread({ row, endpoints, onDone, onActivity }) {
  if (row.type === 'items') return <ItemsGroup key={row.contentId} row={row} endpoints={endpoints} onDone={onDone} />;
  if (row.type !== 'lesson') return null;
  return <LessonThread key={row.contentId} row={row} endpoints={endpoints} onDone={onDone} onActivity={onActivity} />;
}

function LessonThread({ row, endpoints, onDone, onActivity }) {
  const guide = useGuide();
  const [thread, setThread] = useState(null);
  const [lesson, setLesson] = useState(null);
  const [error, setError] = useState(null);
  const call = useCallback((url, options) => reviewCall(url, options, endpoints.loginHref), [endpoints]);

  const load = useCallback(async () => {
    try {
      const [t, l] = await Promise.all([call(endpoints.thread(row.contentId)), call(endpoints.detail(row.contentId))]);
      if (t) setThread(t.data);
      if (l) setLesson(l.data);
      setError(null);
    } catch (e) { setError(e.message); }
  }, [call, endpoints, row.contentId]);
  useEffect(() => { load(); }, [load]);
  // A note changed: the thread, and the list's turn with it.
  const changed = useCallback(async () => { await load(); onActivity?.(); }, [load, onActivity]);

  // The next comment's place (the reader), and the walk: its screen, the
  // reactions and the notes not sent yet — one draft per lesson and stamp in
  // this browser (lib/walk.js). A return sends the notes; nothing else writes.
  const [anchor, setAnchor] = useState({ kind: 'lesson', id: null, label: 'الدرس كله' });
  const [walk, setWalk] = useState(null);
  const [tab, setTab] = useState(null);
  const stamp = lesson?.stamp;
  useEffect(() => {
    if (!stamp) return;
    // A walk of an earlier stamp comes back with what changed since marked (R4).
    const loaded = loadWalk(storage(), row.contentId, stamp);
    const saved = reconcileWalk(loaded, walkSteps(lesson, { changesOnly: isRoundTwo(lesson) && !loaded.full }), lesson.edits, lesson.servedAt);
    setWalk(saved);
    setTab((t) => t || (saved.skipped ? 'thread' : 'walk'));
  }, [row.contentId, stamp]);
  // Once decided, the draft is gone for good: nothing may write it back.
  const decidedRef = useRef(false);
  useEffect(() => {
    if (walk && stamp && !decidedRef.current) saveWalk(storage(), row.contentId, stamp, walk);
  }, [walk, row.contentId, stamp]);
  // Round 2 walks what changed since the return, unless asked for all of it.
  const full = !!walk?.full;
  const steps = useMemo(() => (lesson ? walkSteps(lesson, { changesOnly: isRoundTwo(lesson) && !full }) : []), [lesson, full]);

  if (error && !thread) {
    return <EmptyState title="تعذّر فتح المحادثة" description={error} action={<Button onClick={load}>أعد المحاولة</Button>} />;
  }
  if (!thread || !lesson || !walk) return <Card><p className="t-body text-fg-subtle">جارٍ تحميل المحادثة…</p></Card>;

  const mine = !!thread.mine;
  const deciding = thread.status === 'review' && !mine;
  const pending = walk.notes;
  const setPending = (fn) => setWalk((w) => ({ ...w, notes: typeof fn === 'function' ? fn(w.notes) : fn }));
  const countOn = (kind, id) => pending.filter((c) => c.anchor.kind === kind && (c.anchor.id ?? null) === (id ?? null)).length;
  const walked = walkComplete(steps, walk.reactions, walk.skipped);
  const decided = () => { decidedRef.current = true; clearWalk(storage(), row.contentId); onDone(); };
  const skip = () => { setWalk((w) => ({ ...w, skipped: true })); setTab('thread'); };
  const showWalk = deciding && tab === 'walk';

  const decision = deciding && (
    <Decision lesson={lesson} row={row} endpoints={endpoints} call={call}
      anchor={anchor} setAnchor={setAnchor} pending={pending} setPending={setPending}
      walked={walked}
      // A note of the last return still not fixed: the lesson goes back, not out.
      hold={Object.values(walk.answers || {}).includes('no') ? 'ملاحظة من الجولة السابقة لم تُعالج: رجّعه بها بدل أن تعتمده.' : null}
      onWalk={() => {
        // Back to the first screen not yet reacted to.
        setTab('walk');
        setWalk((w) => {
          const open = steps.findIndex((st) => st.kind !== 'checklist' && !w.reactions[st.id]);
          return { ...w, skipped: false, step: open < 0 ? w.step : open };
        });
      }}
      onDone={decided} onStale={load} />
  );

  // Notes of the current round and the questions asked: what the tab counts.
  const noteCount = (thread.tally?.total || 0) + thread.events.filter((e) => e.question).length;
  const header = (
    <header className="flex items-start justify-between gap-3 flex-wrap">
      <div className="flex flex-col gap-1">
        <span className="t-caption text-fg-subtle">
          {lesson.author?.name ? `مع ${lesson.author.name}` : 'بلا مؤلف معروف'}
          {thread.round > 0 ? ` · الجولة ${formatNumber(thread.status === 'review' ? thread.round + 1 : thread.round)}` : ''}
        </span>
        <h2 className="t-h2 text-fg-strong">{thread.title}</h2>
      </div>
      <span className="flex items-center gap-2">
        {deciding && (
          <span role="tablist" aria-label="طريقة المراجعة" className="inline-flex p-0.5 rounded-control bg-sunken border border-line">
            {[['walk', 'امشِ في الدرس'], ['thread', `المحادثة${noteCount ? ` · ${formatNumber(noteCount)}` : ''}`]].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cx('px-3 h-8 rounded-control t-label transition-colors', tab === id ? 'bg-selected text-fg-strong' : 'text-fg-muted hover:text-fg')}>
                {label}
              </button>
            ))}
          </span>
        )}
        {mine && <Badge tone="neutral">درسك</Badge>}
        <Button variant="ghost" size="sm" onClick={load}>حدّث</Button>
      </span>
    </header>
  );

  if (showWalk) {
    return (
      <div className="flex flex-col gap-4 min-w-0">
        {header}
        <AuthorAway row={row} endpoints={endpoints} />
        {guide.on && lesson.levels && <Levels levels={lesson.levels} />}
        <ReviewWalk lesson={lesson} steps={steps} walk={walk} setWalk={setWalk} decision={decision} onSkip={skip}
          onAsk={async (anchor, text) => {
            // «اسأله عنها»: sent now, not a draft; the thread shows it.
            await call(endpoints.notes(row.contentId), { method: 'POST', body: { text, anchor } });
            changed();
          }} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)] items-start">
      <section aria-label={`المحادثة: ${thread.title}`} className="flex flex-col gap-4 min-w-0">
        {header}
        <AuthorAway row={row} endpoints={endpoints} />

        <ol className="flex flex-col gap-3" aria-label="ما جرى في المراجعة">
          {thread.events.map((e, i) => (
            <li key={`${e.kind}-${e.id || ''}-${i}`} className="flex flex-col">
              <Event event={e} thread={thread} mine={mine} endpoints={endpoints} call={call} onChanged={changed} />
            </li>
          ))}
          {!thread.events.length && <li className="t-caption text-fg-subtle">لا شيء بعد في هذه المحادثة.</li>}
        </ol>

        {decision || <TurnNote thread={thread} row={row} mine={mine} author={lesson.author?.name} />}
      </section>

      <aside aria-label="الدرس" className="flex flex-col gap-3 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:pe-1">
        {guide.on && lesson.levels && <Levels levels={lesson.levels} />}
        <h3 className="t-label text-fg-muted">الدرس كما هو الآن</h3>
        <LessonReader lesson={lesson} anchor={anchor} countOn={countOn}
          onPick={deciding ? setAnchor : null} />
      </aside>
    </div>
  );
}

// localStorage, where the browser allows it.
const storage = () => { try { return window.localStorage; } catch { return null; } };

/** What the conversation is waiting on, where nothing can be decided. */
function TurnNote({ thread, row, mine, author }) {
  const who = author || row.owner || 'صاحبه';
  let text;
  if (thread.status === 'approved') text = 'اعتُمد الدرس. أي تعديل بعد النشر يفتح جولة جديدة هنا.';
  else if (thread.status === 'review') text = 'درسك بانتظار مراجعة غيرك: القائد الآخر للمادة أو مؤسس المنصة.';
  else if (thread.returned && mine) text = 'أُعيد إليك. تعالج الملاحظات وتردّ عليها من محرر الدرس.';
  else if (thread.returned) {
    const t = thread.tally;
    text = t.open
      ? `الدرس عند ${who}: ${formatNumber(t.open)} من ${formatNumber(t.total)} ملاحظة مفتوحة. ردّ على أي ملاحظة أعلاه، أو أسقطها إن اقتنعت.`
      : `حسم ${who} كل الملاحظات. يعود الدرس إليك حين يعيد إرساله.`;
  } else text = `مسودة عند ${who}، لم تُرسل للمراجعة بعد.`;
  return <p role="status" className="t-label font-normal p-3 rounded-card bg-sunken border border-line text-fg-muted">{text}</p>;
}

// ─── Events ───────────────────────────────────────────────────────────────────

function Event({ event: e, thread, mine, endpoints, call, onChanged }) {
  switch (e.kind) {
    case 'round':
      return (
        <div className="flex items-center gap-3 my-1" role="separator" aria-label={`الجولة ${e.round}`}>
          <span className="flex-1 border-t border-line" />
          <span className="t-caption text-fg-subtle">
            الجولة {formatNumber(e.round)} · {e.by ? `أرسله ${e.by} · ` : ''}{formatDate(e.at, 'shortDateTime')}
          </span>
          <span className="flex-1 border-t border-line" />
        </div>
      );
    case 'returned':
      return (
        <p className="self-center t-caption text-fg-subtle px-3 py-1 rounded-chip border border-line">
          أعاده {e.by || 'المراجِع'} مع {notesWord(e.count)} · {formatRelative(e.at)}
        </p>
      );
    case 'approved':
      return (
        <p className="self-center t-caption text-success px-3 py-1 rounded-chip border border-success-border bg-success-surface">
          اعتمده {e.by || 'المراجِع'} · {formatRelative(e.at)}
        </p>
      );
    case 'edit':
      return <EditEvent e={e} />;
    case 'note':
      return <NoteEvent e={e} thread={thread} mine={mine} endpoints={endpoints} call={call} onChanged={onChanged} />;
    default:
      return null;
  }
}

function EditEvent({ e }) {
  const what = e.action === 'deleted' ? 'حذف' : e.action === 'created' ? 'أضاف' : 'عدّل';
  return (
    <div className="self-start max-w-[36rem] flex flex-col gap-1.5 p-3 rounded-card bg-raised border border-line">
      <span className="t-caption text-fg-subtle">
        {e.by || 'المؤلف'} {what} {e.entity === 'section' ? 'قسماً' : 'عنصراً'}{e.label ? ` · ${e.label}` : ''} · {formatRelative(e.at)}
      </span>
      {e.words && (
        <>
          {e.words.from && <p className="read t-label font-normal text-fg-subtle line-through" dir="auto">{clip(e.words.from)}</p>}
          {e.words.to && <p className="read t-label font-normal text-success" dir="auto">{clip(e.words.to)}</p>}
        </>
      )}
    </div>
  );
}

const notesWord = (n) => arCount(n, { one: 'ملاحظة واحدة', two: 'ملاحظتين', few: 'ملاحظات', many: 'ملاحظة' });

const clip = (text, n = 280) => (text.length > n ? `${text.slice(0, n)}…` : text);

const STATE = {
  open:    { label: 'مفتوحة', tone: 'warn' },
  fixed:   { label: 'عولجت',  tone: 'success' },
  dropped: { label: 'أُسقطت', tone: 'neutral' },
};

function NoteEvent({ e, thread, mine, endpoints, call, onChanged }) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const side = endpoints.side;
  const note = { noteType: e.question ? 'message' : 'review_feedback', round: e.round, state: e.state, escalated: e.escalated };
  const lessonRound = { reviewState: { round: thread.round } };
  const can = (action) => !mine && !noteActionError(action, note, side, lessonRound);

  const act = async (action, body = {}) => {
    setBusy(action); setError(null);
    try {
      await call(endpoints.note(thread.contentId, e.id), { method: 'PATCH', body: { action, ...body } });
      if (action === 'reply') { setText(''); setReplying(false); }
      await onChanged();
    } catch (err) { setError(err.message); }
    finally { setBusy(null); }
  };

  const st = STATE[e.state] || STATE.open;
  return (
    <div className="flex flex-col gap-2">
      <div className="self-end w-full max-w-[36rem] flex flex-col gap-2 p-3 rounded-card bg-accent-wash border border-line-accent">
        <span className="flex items-center justify-between gap-2 flex-wrap">
          <span className="t-caption text-fg-accent">{e.anchor?.label || 'الدرس كله'}</span>
          <span className="flex items-center gap-1.5">
            {e.escalated && <Badge size="sm" tone="info">عند المؤسس</Badge>}
            {e.question
              ? <Badge size="sm" tone="info">{e.replies.some((r) => r.role === 'contributor') ? 'أجاب' : 'سؤال'}</Badge>
              : <Badge size="sm" tone={st.tone}>{st.label}</Badge>}
          </span>
        </span>
        <p className="read t-body text-fg">{e.text}</p>
        <span className="t-caption text-fg-subtle inline-flex items-center gap-1 flex-wrap">
          {e.by} <AdminBadge name={e.by} role={e.role} /> · {formatRelative(e.at)}
          {e.state !== 'open' && e.stateByName ? ` · ${e.state === 'fixed' ? 'عالجها' : 'أسقطها'} ${e.stateByName} ${formatRelative(e.stateAt)}` : ''}
        </span>
      </div>

      {e.replies.map((r, i) => {
        const fromAuthor = r.role === 'contributor';
        return (
          <div key={i} className={cx('w-full max-w-[32rem] flex flex-col gap-1 p-3 rounded-card border',
            fromAuthor ? 'self-start bg-raised border-line' : 'self-end bg-accent-wash border-line-accent')}>
            <p className="read t-label font-normal text-fg">{r.text}</p>
            <span className="t-caption text-fg-subtle inline-flex items-center gap-1">{r.by} <AdminBadge name={r.by} role={r.role} /> · {formatRelative(r.at)}</span>
          </div>
        );
      })}

      {!mine && (
        <div className="self-end flex flex-wrap items-center gap-1.5">
          {can('reply') && !replying && (e.question ? e.replies.length > 0 : true) && (
            <Button size="sm" variant="ghost" icon={CornerDownLeft} onClick={() => setReplying(true)}>ردّ</Button>
          )}
          {can('drop') && (
            <ConfirmButton size="sm" variant="ghost" tone="accent" icon={CheckCheck} title="إسقاط الملاحظة؟" align="end"
              description="تُعدّ محسومة، فلا تمنع إعادة الإرسال. يراها صاحب الدرس مُسقطة باسمك."
              confirmLabel="أسقطها" onConfirm={() => act('drop')} disabled={!!busy}>
              اقتنعت، أسقطها
            </ConfirmButton>
          )}
          {can('reopen') && (
            <Button size="sm" variant="ghost" icon={RotateCcw} loading={busy === 'reopen'} onClick={() => act('reopen')}>
              {e.state === 'fixed' ? 'لم تُعالج، أعد فتحها' : 'أعد فتحها'}
            </Button>
          )}
          {can('escalate') && e.replies.some((r) => r.role === 'contributor') && (
            <ConfirmButton size="sm" variant="ghost" tone="accent" icon={ArrowUpLeft} title="رفع الملاحظة لمؤسس المنصة؟" align="end"
              description="حين لا تتفقان: يقرأ المؤسس الملاحظة والردود ويحسمها."
              confirmLabel="ارفعها" onConfirm={() => act('escalate')} disabled={!!busy}>
              اسأل مؤسس المنصة
            </ConfirmButton>
          )}
        </div>
      )}

      {replying && (
        <div className="self-end w-full max-w-[36rem] flex flex-col gap-2">
          <Textarea aria-label="ردّك على الملاحظة" rows={2} value={text} maxLength={1000}
            onChange={(ev) => setText(ev.target.value)} placeholder="اكتب ردّك…"
            onKeyDown={(ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && text.trim()) act('reply', { text }); }} />
          <span className="flex gap-2 justify-end">
            {!text && e.state === 'open' && (
              <Button size="sm" variant="ghost" onClick={() => setText('ما زالت قائمة: ')} className="me-auto">ما زالت قائمة</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => { setReplying(false); setText(''); }}>إلغاء</Button>
            <Button size="sm" loading={busy === 'reply'} disabled={!text.trim()} onClick={() => act('reply', { text })}>أرسل الرد</Button>
          </span>
        </div>
      )}
      {error && <p role="alert" className="self-end t-caption text-danger">{error}</p>}
    </div>
  );
}

// ─── The decision ─────────────────────────────────────────────────────────────

function Decision({ lesson, row, endpoints, call, anchor, setAnchor, pending, setPending, walked = true, hold = null, onWalk, onDone, onStale }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [ticked, setTicked] = useState(() => new Set());
  const checklist = lesson.checklist || [];
  const checklistDone = ticked.size === checklist.length;

  const add = () => {
    const text = draft.trim();
    if (!text || pending.length >= MAX_RETURN_COMMENTS) return;
    setPending((list) => [...list, { key: Date.now(), text, anchor }]);
    setDraft('');
    setAnchor({ kind: 'lesson', id: null, label: 'الدرس كله' });
  };
  const toggle = (i) => setTicked((s) => {
    const next = new Set(s);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });

  const decide = async (status) => {
    setBusy(status); setError(null);
    try {
      await call(endpoints.decide, {
        method: 'PATCH',
        body: {
          contentId: row.contentId, type: 'lesson', status,
          // Only what was read can be approved (lib/reviewStamp.js).
          ...(status === 'approved' ? { seen: lesson.stamp } : {}),
          ...(status === 'draft' ? { comments: pending.map(({ text, anchor: a }) => ({ text, anchor: { kind: a.kind, id: a.id, label: a.label } })) } : {}),
        },
      });
      setPending([]);
      onDone();
    } catch (e) {
      setError(e.message); setBusy(null);
      // Changed while it was being read: show it as it is now, to be read again.
      if (e.status === 409 && status === 'approved') { setTicked(new Set()); onStale(); }
    }
  };

  const who = lesson.author?.name || row.owner || 'صاحبه';
  return (
    <Card tone="accent" title="قرارك">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="t-label text-fg-muted">ملاحظة جديدة على: <strong className="text-fg-strong">{anchor.label}</strong></span>
          <Textarea aria-label="نص الملاحظة" rows={2} value={draft} maxLength={1000}
            onChange={(e) => setDraft(e.target.value)} placeholder="ما الذي يحتاج تغييراً، ولماذا؟ اختر جزءاً من الدرس لتعلّق عليه."
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }} />
          <Button size="sm" variant="secondary" onClick={add} className="self-start"
            disabled={!draft.trim() || pending.length >= MAX_RETURN_COMMENTS}>+ أضف الملاحظة</Button>
        </div>

        {pending.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="ملاحظات لم تُرسل">
            {pending.map((c) => (
              <li key={c.key} className="flex gap-2 p-2.5 rounded-control bg-sunken">
                <span className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="t-caption text-fg-accent">{c.anchor.label}</span>
                  <span className="read t-label font-normal text-fg">{c.text}</span>
                </span>
                <button type="button" aria-label="احذف الملاحظة" onClick={() => setPending((l) => l.filter((x) => x.key !== c.key))}
                  className="self-start p-1 rounded-control text-fg-subtle hover:text-danger">
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {checklist.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="t-label text-fg-muted mb-1">قبل الاعتماد · {formatNumber(ticked.size)} من {formatNumber(checklist.length)}</legend>
            {checklist.map((text, i) => (
              <label key={i} className="flex items-start gap-2 t-label font-normal text-fg cursor-pointer">
                <input type="checkbox" className="mt-1 accent-accent" checked={ticked.has(i)} onChange={() => toggle(i)} />
                <span className="read">{text}</span>
              </label>
            ))}
          </fieldset>
        )}

        {lesson.draftConcepts?.length > 0 && (
          <p role="note" className="t-label font-normal p-3 rounded-card bg-warn-surface border border-warn-border text-warn">
            مفاهيم لم تُعتمد بعد: {lesson.draftConcepts.join('، ')}. إن اعتمدت الدرس الآن يصل التطبيق دون ربطه بها، ودون بطاقاتها.
          </p>
        )}
        {error && <p role="alert" className="t-label text-danger">{error}</p>}

        <div className="flex flex-wrap items-center gap-2">
          {/* Only a lesson walked to the end — or whose walk was skipped on
              purpose — can be approved (docs/review-conversation.md R3). */}
          {walked && !hold && (
            <ConfirmButton variant="primary" size="md" tone="accent" confirmLabel="اعتمده" align="start"
              disabled={!!busy || !checklistDone} title="اعتماد الدرس؟" onConfirm={() => decide('approved')}
              description={pending.length ? `لديك ${notesWord(pending.length)} لم تُرسل، والاعتماد يتجاهلها.` : 'يُعتمد معه ما فيه من أسئلة وبطاقات، ويصبح جاهزاً للنشر.'}>
              {busy === 'approved' ? 'جارٍ…' : 'اعتمده'}
            </ConfirmButton>
          )}
          <ConfirmButton variant="secondary" size="md" tone="accent" confirmLabel="رجّعه" align="start"
            disabled={!!busy || !pending.length} title={`إعادة الدرس إلى ${who}؟`} onConfirm={() => decide('draft')}
            description="يعود مسودة، وتظهر كل ملاحظة في مكانها من محرره. يردّ عليها أو يعالجها، ولا يعيد الإرسال قبل أن تُحسم كلها."
            icon={Undo2}>
            {busy === 'draft' ? 'جارٍ…' : pending.length ? `رجّعه لـ${who} مع ${notesWord(pending.length)}` : 'رجّعه (أضف ملاحظة أولاً)'}
          </ConfirmButton>
          {!walked && (
            <span className="t-caption text-fg-subtle">
              لم تكمل المشي بعد، فلا اعتماد الآن.{onWalk && <> <button type="button" className="text-fg-accent hover:underline" onClick={onWalk}>أكمل المشي</button></>}
            </span>
          )}
          {hold && <span className="t-caption text-warn">{hold}</span>}
          {walked && !hold && !checklistDone && <span className="t-caption text-fg-subtle">أكمل قائمة المراجعة قبل الاعتماد.</span>}
        </div>
      </div>
    </Card>
  );
}

// ─── Concepts, cards and questions sent alone (R5) ────────────────────────────
// One conversation per lesson (or «عناصر منفردة»): each item approved or sent
// back on its own, or every one of them approved at once.

function ItemsGroup({ row, endpoints, onDone }) {
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState({});
  const [error, setError] = useState(null);
  const decide = (item, status) => reviewCall(endpoints.decide,
    { method: 'PATCH', body: { contentId: item.contentId, type: item.type, status } }, endpoints.loginHref);

  const one = async (item, status) => {
    setBusy(item.contentId); setError(null);
    try { await decide(item, status); setDone((d) => ({ ...d, [item.contentId]: status })); }
    catch (e) { setError(e.message); }
    finally { setBusy(null); }
  };
  const open = row.items.filter((i) => !i.mine && !done[i.contentId]);
  const all = async () => {
    setBusy('all'); setError(null);
    const failed = [];
    for (const item of open) {
      // One at a time: a refusal (stale, say) leaves the rest decided.
      try { await decide(item, 'approved'); setDone((d) => ({ ...d, [item.contentId]: 'approved' })); }
      catch (e) { failed.push(`${item.label.slice(0, 40)}: ${e.message}`); }
    }
    setBusy(null);
    if (failed.length) setError(failed.join(' · ')); else onDone();
  };
  const left = row.items.filter((i) => !done[i.contentId]).length;

  return (
    <Card title={row.title}>
      <div className="flex flex-col gap-3">
        <p className="t-label font-normal text-fg-muted">
          {row.lessonId ? 'أُرسلت وحدها، والدرس ليس في المراجعة الآن.' : 'عناصر لا تتبع درساً.'} يُعتمد كل منها أو يعود مسودة لصاحبه.
        </p>
        <ul className="flex flex-col divide-y divide-line">
          {row.items.map((i) => {
            const d = done[i.contentId];
            return (
              <li key={i.contentId} className="flex items-center gap-3 flex-wrap py-2.5">
                <Badge size="sm">{TYPE[i.type]}</Badge>
                <span className={cx('read t-label flex-1 min-w-0', d ? 'text-fg-subtle' : 'text-fg')}>{i.label}</span>
                {d ? <Badge size="sm" tone={d === 'approved' ? 'success' : 'neutral'}>{d === 'approved' ? 'اعتُمد' : 'أُعيد'}</Badge>
                  : i.mine ? <Badge size="sm" tone="neutral">عملك — يراجعه غيرك</Badge> : (
                    <span className="flex gap-1.5">
                      <Button size="sm" variant="primary" loading={busy === i.contentId} disabled={!!busy} onClick={() => one(i, 'approved')}>اعتمده</Button>
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => one(i, 'draft')}>أعِده</Button>
                    </span>
                  )}
              </li>
            );
          })}
        </ul>
        {error && <p role="alert" className="t-label text-danger">{error}</p>}
        <span className="flex flex-wrap items-center gap-2">
          {open.length > 1 && (
            <ConfirmButton variant="primary" size="md" tone="accent" confirmLabel="اعتمدها كلها" align="start"
              title={`اعتماد ${formatNumber(open.length)} عنصراً؟`} disabled={!!busy} onConfirm={all}
              description="يُعتمد كل ما لم تقرّر فيه بعد. ما يرفضه الخادم (تغيّر بعد فتحه مثلاً) يبقى لتراه.">
              {busy === 'all' ? 'جارٍ…' : `اعتمد الكل (${formatNumber(open.length)})`}
            </ConfirmButton>
          )}
          {!left && <Button variant="secondary" onClick={onDone}>تم</Button>}
        </span>
      </div>
    </Card>
  );
}

/** Pick the conversation to open: the one asked for, else the oldest waiting on the viewer. */
export function useOpenConversation(rows, initial = null) {
  const [selected, setSelected] = useState(initial);
  const current = useMemo(
    () => rows.find((r) => r.contentId === selected) || rows.find((r) => r.turn === 'me') || rows[0] || null,
    [rows, selected],
  );
  return [current, setSelected];
}
