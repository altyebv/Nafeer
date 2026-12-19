'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CircleDot, MessageSquarePlus, X } from 'lucide-react';
import { Badge, Button, Card, Select, Textarea, cx } from '@/components/ui';
import { LessonPhone } from '@/components/editor/lesson/LessonPreviewModal';
import QuestionTryout from '@/components/editor/quizbank/QuestionTryout';
import { formatNumber, formatRelative } from '@/lib/format';
import { REACTIONS, WRONG_PREFIX, anchors, isRoundTwo, previousNotes, sectionEdits, walkFindings, widgetBlocks } from '@/lib/walk';
import WidgetsScreen from '@/components/review/WidgetsScreen';
import AdminBadge from '@/components/people/AdminBadge';

// ─── The review walk (docs/review-conversation.md R3, concept A) ──────────────
// The trail on one side, the lesson as the student meets it in the middle,
// the reactions on the other. Checkpoints and questions are answered for
// real; a wrong first answer offers to become a note. Notes are drafts until
// the decision (the last screen) sends them; ReviewConversation keeps them in
// this browser (lib/walk.js).

const MARK = {
  ok:    { icon: Check, cls: 'text-success', label: 'تمام' },
  note:  { icon: CircleDot, cls: 'text-fg-accent', label: 'ملاحظة' },
  wrong: { icon: AlertTriangle, cls: 'text-danger', label: 'خطأ' },
};

function Trail({ steps, step, reactions, changed, onGo, onSkip, notesOn }) {
  const list = <TrailList steps={steps} step={step} reactions={reactions} changed={changed} onGo={onGo} notesOn={notesOn} />;
  const marked = steps.filter((s) => reactions[s.id]).length;
  return (
    <>
      {/* Narrow screens (R5): the trail folds under one line. */}
      <details className="2xl:hidden xl:col-span-2 rounded-card border border-line bg-raised">
        <summary className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer t-label text-fg">
          <span className="truncate">{steps[step]?.title}</span>
          <span className="t-caption text-fg-subtle shrink-0">علّمت {formatNumber(marked)} من {formatNumber(steps.length)}</span>
        </summary>
        <div className="px-1.5 pb-2 flex flex-col">
          {list}
          <Button size="sm" variant="ghost" className="self-start mt-1" onClick={onSkip}>تخطَّ المشي</Button>
        </div>
      </details>
      <nav aria-label="مسار المراجعة" className="hidden 2xl:flex flex-col gap-1 sticky top-4">
        {list}
        <Button size="sm" variant="ghost" className="self-start mt-2" onClick={onSkip}>تخطَّ المشي</Button>
      </nav>
    </>
  );
}

function TrailList({ steps, step, reactions, changed, onGo, notesOn }) {
  return (
      <ol className="flex flex-col gap-0.5">
        {steps.map((s, i) => {
          const r = reactions[s.id];
          const Mark = r ? MARK[r].icon : null;
          const n = notesOn(s.id);
          return (
            <li key={s.id}>
              <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => onGo(i)}
                className={cx('w-full flex items-center gap-2 px-2.5 py-2 rounded-control text-start t-label transition-colors',
                  i === step ? 'bg-selected text-fg-strong' : 'text-fg-muted hover:bg-hover')}>
                <span className="w-4 shrink-0 flex justify-center">
                  {Mark ? <Mark size={14} strokeWidth={2.2} className={MARK[r].cls} aria-label={MARK[r].label} />
                    : <span className="w-2 h-2 rounded-full border border-line-strong" aria-hidden="true" />}
                </span>
                <span className="flex-1 min-w-0 truncate">{s.title}</span>
                {changed.includes(s.id) && !r && <Badge size="sm" tone="warn">تغيّر</Badge>}
                {n > 0 && <Badge size="sm" tone="accent">{formatNumber(n)}</Badge>}
              </button>
            </li>
          );
        })}
      </ol>
  );
}

/** A question answered as a student; a wrong first answer offers a note. */
function Played({ question, onWrong }) {
  const [wrong, setWrong] = useState(null);
  return (
    <div className="flex flex-col gap-2">
      <QuestionTryout question={question} onVerdict={(right) => setWrong((w) => (w === null ? !right : w))} />
      {wrong && (
        <Button size="sm" variant="secondary" icon={MessageSquarePlus} className="self-start" onClick={onWrong}>
          أخطأت فيها كطالب — حوّلها لملاحظة
        </Button>
      )}
    </div>
  );
}

/** What the author changed in this section, before or after (R4). */
function Changes({ edits }) {
  const [side, setSide] = useState('to');
  const shown = edits.filter((e) => e.words || e.action !== 'edited');
  if (!shown.length) return null;
  const what = { created: 'أُضيف', deleted: 'حُذف', edited: 'عُدّل' };
  return (
    <section aria-label="ما تغيّر هنا" className="flex flex-col gap-2 p-3 rounded-card bg-warn-surface border border-warn-border">
      <span className="flex items-center justify-between gap-2">
        <h3 className="t-label text-warn">ما تغيّر هنا · {formatNumber(shown.length)}</h3>
        <span role="tablist" aria-label="قبل أو بعد" className="inline-flex p-0.5 rounded-control bg-sunken border border-line">
          {[['from', 'قبل'], ['to', 'بعد']].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={side === id} onClick={() => setSide(id)}
              className={cx('px-2.5 h-7 rounded-control t-caption', side === id ? 'bg-selected text-fg-strong' : 'text-fg-muted')}>{label}</button>
          ))}
        </span>
      </span>
      <ul className="flex flex-col gap-2">
        {shown.map((e, i) => (
          <li key={`${e.id}-${i}`} className="flex flex-col gap-0.5">
            <span className="t-caption text-fg-subtle">{what[e.action] || e.action} {e.entity === 'section' ? 'القسم' : 'عنصر'}{e.label ? ` · ${e.label}` : ''} · {e.by} · {formatRelative(e.at)}</span>
            {e.words ? (
              <p className={cx('read t-label font-normal', side === 'from' ? 'text-fg-muted' : 'text-fg')} dir="auto">
                {(side === 'from' ? e.words.from : e.words.to) || <span className="text-fg-subtle">— لا شيء —</span>}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function SectionScreen({ lesson, step, onNote }) {
  const s = step.section;
  const edits = sectionEdits(lesson.edits, s.id);
  const checkpoints = (lesson.checkpoints || []).filter((q) => q.sectionId === s.id);
  const sections = [{ id: s.id, title: s.title, order: s.order, partIndex: 0, learningType: s.learningType, kind: s.kind, by: s.by }];
  return (
    <div className="flex flex-col gap-4">
    {edits.length > 0 && <Changes edits={edits} />}
    <div className="flex flex-wrap gap-5 items-start justify-center">
      <div className="shrink-0">
        <LessonPhone lesson={lesson} sections={sections} blocks={s.blocks} questions={checkpoints} height="min(640px, 72dvh)" thanks />
      </div>
      {checkpoints.length > 0 && (
        <section aria-label="نقاط التحقق" className="flex flex-col gap-3 flex-1 min-w-[18rem]">
          <h3 className="t-label text-fg-muted">نقاط التحقق · أجب كما يجيب الطالب</h3>
          {checkpoints.map((q) => (
            <Card key={q.id} padding="sm">
              <Played question={q}
                onWrong={() => onNote(step.anchor, `نقطة التحقق «${String(q.textAr || '').slice(0, 80)}»: أخطأت فيها حين أجبت كطالب — `)} />
            </Card>
          ))}
        </section>
      )}
    </div>
    </div>
  );
}

/** Round 2: each note of the last return, «عولجت؟» (R4). */
function PreviousScreen({ lesson, answers, onAnswer }) {
  const notes = previousNotes(lesson);
  return (
    <div className="flex flex-col gap-3 max-w-2xl">
      <p className="t-label font-normal text-fg-muted">
        أعدته بهذه الملاحظات. انظر هل عولجت فعلاً: «لا» تضيف ملاحظة جديدة بها تُرسل إن أعدته.
      </p>
      {notes.map((n) => {
        const a = answers[n.id];
        return (
          <Card key={n.id} padding="sm">
            <div className="flex flex-col gap-2">
              <span className="flex items-center justify-between gap-2 t-caption">
                <span className="text-fg-accent">{n.anchor?.label || 'الدرس كله'}</span>
                <Badge size="sm" tone={n.state === 'dropped' ? 'neutral' : n.state === 'fixed' ? 'success' : 'warn'}>
                  {n.state === 'dropped' ? 'أُسقطت' : n.state === 'fixed' ? `عالجها ${n.stateByName || 'المؤلف'}` : 'مفتوحة'}
                </Badge>
              </span>
              <p className="read t-body text-fg">{n.text}</p>
              {n.replies?.length > 0 && (
                <ul className="flex flex-col gap-1 ps-3 border-s-2 border-line">
                  {n.replies.map((r, i) => (
                    <li key={i} className="t-label font-normal text-fg-muted"><span className="text-fg-subtle">{r.authorName}<AdminBadge name={r.authorName} role={r.authorRole} />:</span> {r.text}</li>
                  ))}
                </ul>
              )}
              {n.state !== 'dropped' && (
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="t-label text-fg-muted">عولجت؟</span>
                  <Button size="sm" variant={a === 'yes' ? 'primary' : 'secondary'} icon={Check} disabled={!!a} onClick={() => onAnswer(n, 'yes')}>نعم</Button>
                  <Button size="sm" variant={a === 'no' ? 'danger' : 'secondary'} disabled={!!a} onClick={() => onAnswer(n, 'no')}>لا، لم تُعالج</Button>
                  {a && <Button size="sm" variant="ghost" onClick={() => onAnswer(n, null)}>تراجع</Button>}
                </span>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function QuestionsScreen({ lesson, onNote }) {
  return (
    <div className="flex flex-col gap-3 max-w-2xl">
      {lesson.questions.map((q, i) => {
        const anchor = anchors.question(q, i);
        return (
          <Card key={q.id} padding="sm">
            <div className="flex flex-col gap-2">
              <span className="flex items-center justify-between gap-2 t-caption text-fg-subtle">
                <span>{anchor.label} · {q.type}</span>
                <Button size="sm" variant="ghost" icon={MessageSquarePlus} onClick={() => onNote(anchor, '')}>علّق</Button>
              </span>
              <Played question={q.play || { ...q, textAr: q.text, options: q.choices, correctAnswer: q.answer }}
                onWrong={() => onNote(anchor, 'أخطأت فيه حين أجبت كطالب — ')} />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function FeedScreen({ lesson, onNote }) {
  return (
    <div className="flex flex-col gap-3 max-w-2xl">
      {lesson.feed.map((f, i) => {
        const anchor = anchors.feed(f, i);
        return (
          <Card key={f.id} padding="sm">
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2 t-caption text-fg-subtle">
                <span>{anchor.label} · {f.type}</span>
                <Button size="sm" variant="ghost" icon={MessageSquarePlus} onClick={() => onNote(anchor, '')}>علّق</Button>
              </span>
              <p className="read t-body text-fg">{f.text}</p>
              {f.back && <p className="read t-label font-normal text-fg-muted">الوجه الخلفي: {f.back}</p>}
              {f.answer && <p className="t-caption text-success">الإجابة: {f.answer}</p>}
              {f.explanation && <p className="t-caption text-fg-subtle">الشرح: {f.explanation}</p>}
              {f.held && <p className="t-caption text-warn">لن تُعتمد مع الدرس: {f.held}</p>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function BeforeScreen({ findings, onNote, onReturnNow, hasNotes }) {
  return (
    <Card title="ما لا يُظهره الهاتف">
      <div className="flex flex-col gap-3">
        {findings.length === 0 ? (
          <p className="t-body text-fg-muted">لا فراغات ولا شيء سيُترك عند الاعتماد. ابدأ المشي.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {findings.map((f) => (
              <li key={f.id} className={cx('flex items-start gap-3 p-3 rounded-control border',
                f.blocks ? 'bg-danger-surface border-danger-border' : 'bg-sunken border-line')}>
                <span className={cx('read t-label font-normal flex-1', f.blocks ? 'text-danger' : 'text-fg')}>{f.text}</span>
                <Button size="sm" variant="ghost" icon={MessageSquarePlus} onClick={() => onNote(f.anchor, `${f.text}.`)}>ملاحظة</Button>
              </li>
            ))}
          </ul>
        )}
        {hasNotes && (
          <p className="t-caption text-fg-subtle">
            يكفي هذا لإعادته؟ <button type="button" className="text-fg-accent hover:underline" onClick={onReturnNow}>رجّعه دون مشي ←</button>
          </p>
        )}
      </div>
    </Card>
  );
}

/** Where a note on this screen can sit: the screen itself, or one of its parts. */
function anchorChoices(lesson, step) {
  if (step.kind === 'section') {
    const s = step.section;
    return [step.anchor, ...s.blocks.map((b, bi) => anchors.block(b, step.index, bi))];
  }
  if (step.kind === 'questions') return [anchors.lesson(), ...lesson.questions.map((q, i) => anchors.question(q, i))];
  if (step.kind === 'feed') return [anchors.lesson(), ...lesson.feed.map((f, i) => anchors.feed(f, i))];
  if (step.kind === 'widgets') return [anchors.lesson(), ...widgetBlocks(lesson).map((w) => w.anchor)];
  if (step.kind === 'before') return [anchors.meta(), anchors.lesson()];
  return [anchors.lesson()];
}
const sameAnchor = (a, b) => a.kind === b.kind && (a.id ?? null) === (b.id ?? null);

function Reactions({ lesson, step, reaction, notes, composer, setComposer, onReact, onAdd, onRemove, onNext, isLast, onAsk }) {
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(null);
  const [askError, setAskError] = useState(null);
  const author = lesson.author?.name || 'صاحب الدرس';
  // «اسأله عنها»: the text goes to the author now, as a question; not a draft.
  const ask = async () => {
    const text = composer.text.trim();
    if (!text || !onAsk) return;
    setAsking(true); setAskError(null);
    try { await onAsk(composer.anchor, text); setComposer(null); setAsked(composer.anchor.label); }
    catch (e) { setAskError(e.message); }
    finally { setAsking(false); }
  };
  const choices = anchorChoices(lesson, step);
  const open = (kind, anchor = step.anchor, text = kind === 'wrong' ? WRONG_PREFIX : '') => setComposer({ kind, anchor, text });
  const add = () => {
    const text = composer.text.trim();
    if (!text || text === WRONG_PREFIX.trim()) return;
    onAdd(composer.anchor, text, composer.kind);
    setComposer(null);
  };
  return (
    <aside aria-label="رأيك في هذه الشاشة" className={cx('flex flex-col gap-3 xl:sticky xl:top-4',
      // Narrow screens (R5): a bar at the bottom, the screen scrolling above it.
      'max-xl:sticky max-xl:bottom-0 max-md:bottom-[calc(64px+env(safe-area-inset-bottom,0px))] max-xl:z-10 max-xl:px-1 max-xl:py-3 max-xl:bg-page max-xl:border-t max-xl:border-line max-xl:max-h-[55vh] max-xl:overflow-y-auto')}>
      <h3 className="t-title text-fg-strong">{step.title}</h3>
      <div className="flex flex-col gap-2">
        <Button variant={reaction === 'ok' ? 'primary' : 'secondary'} icon={Check} onClick={() => { onReact('ok'); onNext(); }}>
          {REACTIONS.ok}{isLast ? '' : '، التالي'}
        </Button>
        <Button variant={reaction === 'note' ? 'primary' : 'secondary'} icon={CircleDot} onClick={() => open('note')}>{REACTIONS.note}</Button>
        <Button variant={reaction === 'wrong' ? 'danger' : 'secondary'} icon={AlertTriangle} onClick={() => open('wrong')}>{REACTIONS.wrong}</Button>
      </div>

      {composer && (
        <div className="flex flex-col gap-2 p-3 rounded-card bg-raised border border-line-accent">
          {choices.length > 1 && (
            <Select aria-label="على أي جزء" value={choices.findIndex((c) => sameAnchor(c, composer.anchor))}
              onChange={(e) => setComposer((c) => ({ ...c, anchor: choices[Number(e.target.value)] }))}>
              {choices.map((c, i) => <option key={`${c.kind}-${c.id}`} value={i}>{c.label}</option>)}
            </Select>
          )}
          <Textarea aria-label="نص الملاحظة" rows={3} maxLength={1000} autoFocus value={composer.text}
            onChange={(e) => setComposer((c) => ({ ...c, text: e.target.value }))}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }}
            placeholder="ما الذي يحتاج تغييراً، ولماذا؟" />
          {askError && <p role="alert" className="t-caption text-danger">{askError}</p>}
          <span className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setComposer(null)}>إلغاء</Button>
            {onAsk && composer.kind === 'note' && (
              <Button size="sm" variant="secondary" loading={asking} disabled={!composer.text.trim()} onClick={ask}
                title={`يصل ${author} الآن سؤالاً، دون أن يُعاد الدرس`}>اسأله عنها</Button>
            )}
            <Button size="sm" onClick={add} disabled={!composer.text.trim() || composer.text.trim() === WRONG_PREFIX.trim()}>أضف الملاحظة</Button>
          </span>
        </div>
      )}

      {notes.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="ملاحظاتك على هذه الشاشة">
          {notes.map((n) => (
            <li key={n.key} className="flex gap-2 p-2.5 rounded-control bg-sunken">
              <span className="flex flex-col gap-0.5 flex-1 min-w-0">
                <span className="t-caption text-fg-accent">{n.anchor.label}</span>
                <span className="read t-label font-normal text-fg">{n.text}</span>
              </span>
              <button type="button" aria-label="احذف الملاحظة" onClick={() => onRemove(n.key)}
                className="self-start p-1 rounded-control text-fg-subtle hover:text-danger">
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {reaction && reaction !== 'ok' && !composer && (
        <Button variant="ghost" icon={ArrowLeft} onClick={onNext} className="self-start">التالي</Button>
      )}
      {asked && <p role="status" className="t-caption text-info">أُرسل سؤالك عن «{asked}» إلى {author}. جوابه في المحادثة.</p>}
      <p className="t-caption text-fg-subtle max-md:hidden">الملاحظات مسودة في هذا المتصفح حتى تُرسلها مع القرار؛ «اسأله عنها» يصله الآن.</p>
    </aside>
  );
}

/**
 * walk: { step, reactions, notes, skipped } — kept by the caller.
 * decision: the checklist and the decision, shown on the last screen.
 */
export default function ReviewWalk({ lesson, steps, walk, setWalk, decision, onSkip, onAsk }) {
  const roundTwo = isRoundTwo(lesson);
  const onToggleFull = () => setWalk((w) => ({ ...w, full: !w.full, step: 0 }));
  const [composer, setComposer] = useState(null);
  const findings = useMemo(() => walkFindings(lesson), [lesson]);
  const step = Math.min(walk.step, steps.length - 1);
  const current = steps[step];
  const last = steps.length - 1;

  const go = (i) => { setComposer(null); setWalk((w) => ({ ...w, step: Math.max(0, Math.min(i, last)) })); };
  const react = (kind, stepId = current.id) => setWalk((w) => ({
    ...w,
    // A note outranks تمام: once a screen has a note, it stays marked so.
    reactions: { ...w.reactions, [stepId]: kind === 'ok' && w.reactions[stepId] && w.reactions[stepId] !== 'ok' ? w.reactions[stepId] : kind },
    // Walked again since it changed.
    changed: (w.changed || []).filter((id) => id !== stepId),
  }));
  // «عولجت؟» on a note of the last return. «لا» carries it into the new round
  // as a draft note; once every note is answered the screen is done.
  const answer = (note, value) => setWalk((w) => {
    const answers = { ...(w.answers || {}) };
    const key = `prev:${note.id}`;
    let notes = w.notes.filter((n) => n.key !== key);
    if (value) answers[note.id] = value; else delete answers[note.id];
    if (value === 'no') notes = [...notes, { key, text: `لم تُعالج بعد: ${note.text}`, anchor: note.anchor || anchors.lesson(), stepId: 'previous' }];
    const open = previousNotes(lesson).filter((n) => n.state !== 'dropped');
    const reactions = { ...w.reactions };
    if (open.every((n) => answers[n.id])) reactions.previous = open.some((n) => answers[n.id] === 'no') ? 'note' : 'ok';
    else delete reactions.previous;
    return { ...w, answers, notes, reactions };
  });
  const addNote = (anchor, text, kind = 'note') => {
    setWalk((w) => ({
      ...w,
      notes: [...w.notes, { key: `${Date.now()}-${w.notes.length}`, text, anchor, stepId: current.id }],
    }));
    react(kind === 'wrong' ? 'wrong' : 'note');
  };
  const removeNote = (key) => setWalk((w) => ({ ...w, notes: w.notes.filter((n) => n.key !== key) }));
  const startNote = (anchor, text) => setComposer({ kind: 'note', anchor, text });
  const notesOn = (stepId) => walk.notes.filter((n) => n.stepId === stepId).length;

  let screen;
  if (current.kind === 'previous') {
    screen = <PreviousScreen lesson={lesson} answers={walk.answers || {}} onAnswer={answer} />;
  } else if (current.kind === 'before') {
    screen = <BeforeScreen findings={findings} onNote={startNote} hasNotes={walk.notes.length > 0} onReturnNow={() => go(last)} />;
  } else if (current.kind === 'section') {
    screen = <SectionScreen lesson={lesson} step={current} onNote={startNote} />;
  } else if (current.kind === 'questions') {
    screen = <QuestionsScreen lesson={lesson} onNote={startNote} />;
  } else if (current.kind === 'feed') {
    screen = <FeedScreen lesson={lesson} onNote={startNote} />;
  } else if (current.kind === 'widgets') {
    screen = <WidgetsScreen lesson={lesson} onNote={startNote} />;
  } else {
    screen = decision;
  }

  return (
    <div className={cx('grid grid-cols-1 gap-5 items-start',
      // The walk sits beside the inbox list: three columns only when wide.
      current.kind === 'checklist' || current.kind === 'previous' ? '2xl:grid-cols-[200px_minmax(0,1fr)]'
        : 'xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[200px_minmax(0,1fr)_300px]')}>
      <Trail steps={steps} step={step} reactions={walk.reactions} changed={walk.changed || []} onGo={go} onSkip={onSkip} notesOn={notesOn} />
      <section aria-label={current.title} className="flex flex-col gap-3 min-w-0">
        {(walk.changed || []).length > 0 && (
          <p role="status" className="t-label font-normal p-3 rounded-card bg-warn-surface border border-warn-border text-warn">
            تغيّر الدرس منذ بدأت المشي: علّمنا {formatNumber(walk.changed.length)} من الشاشات «تغيّر». امشِها من جديد قبل الاعتماد؛ ملاحظاتك باقية.
          </p>
        )}
        {roundTwo && (
          <p className="flex flex-wrap items-center gap-2 t-caption text-fg-subtle">
            {walk.full
              ? <>تمشي الدرس كاملاً.</>
              : <>الجولة {formatNumber(lesson.reviewState.round + 1)}: تمشي ما تغيّر منذ أعدته فقط، والأسئلة والبطاقات لا تُتتبّع تغييراتها.</>}
            <button type="button" className="text-fg-accent hover:underline" onClick={onToggleFull}>
              {walk.full ? 'ما تغيّر فقط' : 'امشِ الدرس كاملاً'}
            </button>
          </p>
        )}
        <span className="flex items-center justify-between gap-2 t-caption text-fg-subtle">
          <span>الشاشة {formatNumber(step + 1)} من {formatNumber(steps.length)}</span>
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" icon={ArrowRight} disabled={step === 0} onClick={() => go(step - 1)}>السابقة</Button>
            {step < last && <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => go(step + 1)}>التالية</Button>}
          </span>
        </span>
        {screen}
      </section>
      {current.kind !== 'checklist' && current.kind !== 'previous' && (
        <Reactions lesson={lesson} step={current} reaction={walk.reactions[current.id]}
          notes={walk.notes.filter((n) => n.stepId === current.id)}
          composer={composer} setComposer={setComposer}
          onReact={(kind) => react(kind)} onAdd={addNote} onRemove={removeNote}
          onNext={() => go(step + 1)} isLast={step === last - 1} onAsk={onAsk} />
      )}
    </div>
  );
}
