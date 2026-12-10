'use client';
import { useMemo, useState } from 'react';
import { Button, Input, cx } from '@/components/ui';
import { stableMix } from '@/lib/answerGrids';
import MarkerTryout from './MarkerTryout';
import { asArray } from './QuestionForm';

// ─── QuestionTryout («جرّبه كطالب», canvas «Quiz bank · proposed») ──────────
// The question as the student meets it: pick or type, then see what the app
// would say (right or wrong, the wrong choice's note, the explanation, the
// common mistake). Question types the app marks by a person or a grid show
// the model answer instead. Nothing here is saved.

const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

// Loose match for typed answers: spacing, Arabic letter forms, diacritics, digits.
const norm = (s) => String(s ?? '')
  .replace(/[ً-ْـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/\s+/g, ' ').trim().toLowerCase();

function Verdict({ right, note, question }) {
  return (
    <div role="status" className={cx('flex flex-col gap-1.5 rounded-control border px-3 py-2.5',
      right ? 'border-success-border bg-success-surface' : 'border-danger-border bg-danger-surface')}>
      <strong className={cx('t-ui', right ? 'text-success' : 'text-danger')}>{right ? 'إجابة صحيحة' : 'إجابة خاطئة'}</strong>
      {!right && note && <p className="t-label text-fg">{note}</p>}
      {!right && question.mistakeNote && <p className="t-label text-fg">{question.mistakeNote}</p>}
      {question.explanation && <p className="t-label text-fg-muted">{question.explanation}</p>}
    </div>
  );
}

function ModelAnswer({ question, children }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {children}
      {shown ? (
        <div className="flex flex-col gap-1.5 rounded-control border border-line bg-sunken px-3 py-2.5">
          <span className="t-caption text-fg-subtle">الإجابة النموذجية</span>
          <p className="t-label text-fg whitespace-pre-line">{question.correctAnswer}</p>
          {question.explanation && <p className="t-label text-fg-muted">{question.explanation}</p>}
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="w-fit" onClick={() => setShown(true)}>أظهر الإجابة</Button>
      )}
    </div>
  );
}

// `onVerdict(right)` hears the first answer where the app marks it (MCQ, true
// or false, the word bank, a typed answer) — the review walk turns a wrong one
// into a note (docs/review-conversation.md R3).
export default function QuestionTryout({ question, onVerdict }) {
  const [picked, setPicked] = useState(null);
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(false);
  const q = question;
  const options = asArray(q.options);
  const mixed = useMemo(() => (q.type === 'ORDER' ? stableMix(options.filter(Boolean)) : []), [q.type, options]);
  const leftMixed = useMemo(() => (q.type === 'MATCH' ? stableMix(options.map((p) => p.left).filter(Boolean)) : []), [q.type, options]);

  const text = q.type === 'FILL_BLANK' ? (q.textAr || '').split('____') : null;

  const body = (() => {
    if (q.type === 'IMAGE_MARKER') return <MarkerTryout question={q} />;

    if (q.type === 'MCQ' || q.type === 'TRUE_FALSE') {
      const choices = q.type === 'MCQ'
        ? options.map((o, i) => ({ value: o, label: o, mark: LETTERS[i] || i + 1, note: asArray(q.optionNotes)[i] })).filter((c) => c.value?.trim())
        : [{ value: 'true', label: 'صح' }, { value: 'false', label: 'خطأ' }];
      const choice = choices.find((c) => c.value === picked);
      return (
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-label="اختر إجابة" className={cx('gap-2', q.type === 'TRUE_FALSE' ? 'grid grid-cols-2' : 'flex flex-col')}>
            {choices.map((c) => {
              const isPicked = picked === c.value;
              const isRight = c.value === q.correctAnswer;
              return (
                <button key={c.value} type="button" role="radio" aria-checked={isPicked} disabled={picked !== null}
                  onClick={() => { setPicked(c.value); onVerdict?.(c.value === q.correctAnswer); }}
                  className={cx('flex items-center gap-3 min-h-11 px-3 py-2 rounded-control border text-start t-ui transition-colors disabled:cursor-default',
                    picked === null ? 'border-line-strong bg-page text-fg hover:border-line-accent'
                      : isRight ? 'border-success-border bg-success-surface text-success'
                        : isPicked ? 'border-danger-border bg-danger-surface text-danger' : 'border-line bg-page text-fg-subtle')}>
                  {c.mark && <span className="t-label w-5 shrink-0 text-center">{c.mark}</span>}
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
          {choice && <Verdict right={choice.value === q.correctAnswer} note={choice.note} question={q} />}
        </div>
      );
    }

    if (q.type === 'FILL_BLANK' && options.length) {
      const words = stableMix([q.correctAnswer, ...options].filter(Boolean));
      return (
        <div className="flex flex-col gap-2">
          <span className="t-caption text-fg-subtle">بنك الكلمات</span>
          <div className="flex flex-wrap gap-1.5">
            {words.map((w) => (
              <button key={w} type="button" disabled={picked !== null} onClick={() => { setPicked(w); onVerdict?.(w === q.correctAnswer); }}
                className={cx('h-9 px-3 rounded-chip border t-label transition-colors disabled:cursor-default',
                  picked === null ? 'border-line-strong bg-page text-fg hover:border-line-accent'
                    : w === q.correctAnswer ? 'border-success-border bg-success-surface text-success'
                      : w === picked ? 'border-danger-border bg-danger-surface text-danger' : 'border-line text-fg-subtle')}>
                {w}
              </button>
            ))}
          </div>
          {picked !== null && <Verdict right={picked === q.correctAnswer} question={q} />}
        </div>
      );
    }

    if (q.type === 'FILL_BLANK' || q.type === 'SHORT_ANSWER') {
      const right = [q.correctAnswer, ...(q.acceptedAnswers || [])].filter(Boolean).some((a) => norm(a) === norm(typed));
      return (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { setChecked(true); onVerdict?.(right); } }}>
          <div className="flex gap-2">
            <Input aria-label="إجابتك" value={typed} disabled={checked} onChange={(e) => setTyped(e.target.value)} placeholder="اكتب إجابتك…" />
            <Button type="submit" variant="secondary" disabled={checked || !typed.trim()}>تحقّق</Button>
          </div>
          {checked && <Verdict right={right} note={right ? null : `الإجابة: ${q.correctAnswer}`} question={q} />}
        </form>
      );
    }

    if (q.type === 'ORDER') {
      return (
        <ModelAnswer question={{ ...q, correctAnswer: options.filter(Boolean).map((x, i) => `${i + 1}. ${x}`).join('\n') }}>
          <span className="t-caption text-fg-subtle">يرتّبها الطالب بالسحب، وتصله مخلوطة هكذا:</span>
          <ol className="flex flex-col gap-1.5">
            {mixed.map((x) => <li key={x} className="px-3 py-2 rounded-control border border-line-strong bg-page t-label text-fg">{x}</li>)}
          </ol>
        </ModelAnswer>
      );
    }

    if (q.type === 'MATCH') {
      const pairs = options.filter((p) => p.right && p.left);
      return (
        <ModelAnswer question={{ ...q, correctAnswer: pairs.map((p) => `${p.right} ↔ ${p.left}`).join('\n') }}>
          <span className="t-caption text-fg-subtle">يصل كل عنصر بما يقابله:</span>
          <div className="grid grid-cols-2 gap-2">
            <ul className="flex flex-col gap-1.5">{pairs.map((p) => <li key={p.right} className="px-3 py-2 rounded-control border border-line-strong bg-page t-label">{p.right}</li>)}</ul>
            <ul className="flex flex-col gap-1.5">{leftMixed.map((l) => <li key={l} className="px-3 py-2 rounded-control border border-line-strong bg-page t-label">{l}</li>)}</ul>
          </div>
        </ModelAnswer>
      );
    }

    // EXPLAIN, LIST, TABLE, COMPARE, FIGURE…: the student writes; show the model.
    return (
      <ModelAnswer question={{ ...q, correctAnswer: ['TABLE', 'COMPARE'].includes(q.type) ? 'يُصحَّح بجدول الإجابة الذي كتبته.' : q.correctAnswer }}>
        <textarea aria-label="إجابتك" rows={3} placeholder="يكتب الطالب إجابته هنا…"
          className="w-full rounded-control border border-line-strong bg-page px-3 py-2 t-ui text-fg placeholder:text-fg-subtle" />
      </ModelAnswer>
    );
  })();

  return (
    <div className="flex flex-col gap-4">
      <p className="t-caption text-fg-subtle">هكذا يراه الطالب. لا يُحفظ شيء هنا.</p>
      <p className="t-body text-fg-strong leading-8">
        {text ? text.map((part, i) => (
          <span key={i}>{part}{i < text.length - 1 && <span className="inline-block w-20 mx-1 border-b-2 border-line-accent align-middle" aria-label="فراغ" />}</span>
        )) : q.textAr}
      </p>
      {body}
      {(picked !== null || checked) && q.type !== 'IMAGE_MARKER' && (
        <Button size="sm" variant="ghost" className="w-fit" onClick={() => { setPicked(null); setTyped(''); setChecked(false); }}>جرّب مرة أخرى</Button>
      )}
    </div>
  );
}
