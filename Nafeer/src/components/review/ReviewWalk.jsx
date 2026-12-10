'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CircleDot, MessageSquarePlus, X } from 'lucide-react';
import { Badge, Button, Card, Select, Textarea, cx } from '@/components/ui';
import { LessonPhone } from '@/components/editor/lesson/LessonPreviewModal';
import QuestionTryout from '@/components/editor/quizbank/QuestionTryout';
import { formatNumber } from '@/lib/format';
import { REACTIONS, WRONG_PREFIX, anchors, walkFindings } from '@/lib/walk';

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

function Trail({ steps, step, reactions, onGo, onSkip, notesOn }) {
  return (
    <nav aria-label="مسار المراجعة" className="flex flex-col gap-1 lg:sticky lg:top-4">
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
                {n > 0 && <Badge size="sm" tone="accent">{formatNumber(n)}</Badge>}
              </button>
            </li>
          );
        })}
      </ol>
      <Button size="sm" variant="ghost" className="self-start mt-2" onClick={onSkip}>تخطَّ المشي</Button>
    </nav>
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

function SectionScreen({ lesson, step, onNote }) {
  const s = step.section;
  const checkpoints = (lesson.checkpoints || []).filter((q) => q.sectionId === s.id);
  const sections = [{ id: s.id, title: s.title, order: s.order, partIndex: 0, learningType: s.learningType, kind: s.kind }];
  return (
    <div className="flex flex-wrap gap-5 items-start justify-center">
      <div className="shrink-0">
        <LessonPhone lesson={lesson} sections={sections} blocks={s.blocks} questions={checkpoints} height="min(640px, 72dvh)" />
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
  if (step.kind === 'before') return [anchors.meta(), anchors.lesson()];
  return [anchors.lesson()];
}
const sameAnchor = (a, b) => a.kind === b.kind && (a.id ?? null) === (b.id ?? null);

function Reactions({ lesson, step, reaction, notes, composer, setComposer, onReact, onAdd, onRemove, onNext, isLast }) {
  const choices = anchorChoices(lesson, step);
  const open = (kind, anchor = step.anchor, text = kind === 'wrong' ? WRONG_PREFIX : '') => setComposer({ kind, anchor, text });
  const add = () => {
    const text = composer.text.trim();
    if (!text || text === WRONG_PREFIX.trim()) return;
    onAdd(composer.anchor, text, composer.kind);
    setComposer(null);
  };
  return (
    <aside aria-label="رأيك في هذه الشاشة" className="flex flex-col gap-3 lg:sticky lg:top-4">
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
          <span className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setComposer(null)}>إلغاء</Button>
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
      <p className="t-caption text-fg-subtle">الملاحظات مسودة في هذا المتصفح حتى تُرسلها مع القرار.</p>
    </aside>
  );
}

/**
 * walk: { step, reactions, notes, skipped } — kept by the caller.
 * decision: the checklist and the decision, shown on the last screen.
 */
export default function ReviewWalk({ lesson, steps, walk, setWalk, decision, onSkip }) {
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
  }));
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
  if (current.kind === 'before') {
    screen = <BeforeScreen findings={findings} onNote={startNote} hasNotes={walk.notes.length > 0} onReturnNow={() => go(last)} />;
  } else if (current.kind === 'section') {
    screen = <SectionScreen lesson={lesson} step={current} onNote={startNote} />;
  } else if (current.kind === 'questions') {
    screen = <QuestionsScreen lesson={lesson} onNote={startNote} />;
  } else if (current.kind === 'feed') {
    screen = <FeedScreen lesson={lesson} onNote={startNote} />;
  } else {
    screen = decision;
  }

  return (
    <div className={cx('grid grid-cols-1 gap-5 items-start',
      current.kind === 'checklist' ? 'lg:grid-cols-[200px_minmax(0,1fr)]' : 'lg:grid-cols-[200px_minmax(0,1fr)_300px]')}>
      <Trail steps={steps} step={step} reactions={walk.reactions} onGo={go} onSkip={onSkip} notesOn={notesOn} />
      <section aria-label={current.title} className="flex flex-col gap-3 min-w-0">
        <span className="flex items-center justify-between gap-2 t-caption text-fg-subtle">
          <span>الشاشة {formatNumber(step + 1)} من {formatNumber(steps.length)}</span>
          <span className="flex gap-1">
            <Button size="sm" variant="ghost" icon={ArrowRight} disabled={step === 0} onClick={() => go(step - 1)}>السابقة</Button>
            {step < last && <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => go(step + 1)}>التالية</Button>}
          </span>
        </span>
        {screen}
      </section>
      {current.kind !== 'checklist' && (
        <Reactions lesson={lesson} step={current} reaction={walk.reactions[current.id]}
          notes={walk.notes.filter((n) => n.stepId === current.id)}
          composer={composer} setComposer={setComposer}
          onReact={(kind) => react(kind)} onAdd={addNote} onRemove={removeNote}
          onNext={() => go(step + 1)} isLast={step === last - 1} />
      )}
    </div>
  );
}
