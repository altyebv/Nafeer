'use client';
import { useMemo } from 'react';
import { withFormulaPoints } from '@/lib/questionPoints';
import {
  COGNITIVE_LEVELS,
  COGNITIVE_LEVEL_CONFIG,
  QUESTION_SOURCES,
  QUESTION_SOURCE_CONFIG,
} from '@/shared/constants';
import { Badge, Field, Input, Segmented, Select, Textarea, cx } from '@/components/ui';
import { ChevronDown } from 'lucide-react';
import MatchPairs from './MatchPairs';
import MCQOptions from './McqOptions';
import OrderItems from './OrderItems';
import FillBlankWords from './FillBlankWords';
import TableAnswer from './TableAnswer';
import CompareAnswer from './CompareAnswer';
import MarkerFields from './MarkerFields';
import { useGuide } from '@/components/editor/guide/useGuide';
import { WhereItAppears } from '@/components/editor/guide/WhereItAppears';
import { choose, isSuggested, questionValue } from '@/lib/basheerRules';

// ─── QuestionForm (UI pass U3, canvas «Quiz bank · proposed») ────────────────
// What a question needs up front: its text, the answer, why, which lesson and
// how hard. Everything else (source, concepts, grade, timing, the common
// mistake, other accepted answers) folds under «تفاصيل أكثر».

export const asArray = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  if (!value) return fallback;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const mcqOptionsFrom = (form) => asArray(form.options, ['', '', '', '']);
const matchPairsFrom = (form) => asArray(form.options, [{ right: '', left: '' }, { right: '', left: '' }]);
const orderItemsFrom = (form) => asArray(form.options, ['', '', '']);

// Difficulty is stored 1–5; people pick it in three words (QuestionsTab's levelWord).
const LEVELS = [
  { id: 2, label: 'سهل' },
  { id: 3, label: 'متوسط' },
  { id: 4, label: 'صعب' },
];
const levelOf = (d) => ((d || 1) <= 2 ? 2 : d === 3 ? 3 : 4);

const ANSWER_LABEL = {
  MCQ: 'الخيارات',
  TRUE_FALSE: 'الإجابة الصحيحة',
  IMAGE_MARKER: 'الصورة والعلامات',
  MATCH: 'الأزواج',
  ORDER: 'الترتيب الصحيح',
  FILL_BLANK: 'الفراغ وإجابته',
};
const ANSWER_HINT = {
  MCQ: 'اضغط حرف الخيار الصحيح.',
};

// The answer, edited the way its type needs. Also used by the lesson editor's quick add.
export function AnswerEditor({ form, setForm, subjectId }) {
  const setField = (key, value) => setForm({ ...form, [key]: value });

    if (form.type === 'IMAGE_MARKER') {
      return <MarkerFields form={form} setForm={setForm} subjectId={subjectId} />;
    }

    if (form.type === 'TRUE_FALSE') {
      return (
        <div role="radiogroup" aria-label="الإجابة الصحيحة" className="grid grid-cols-2 gap-2">
          {[['true', 'صح', 'border-success-border bg-success-surface text-success'], ['false', 'خطأ', 'border-danger-border bg-danger-surface text-danger']].map(([value, label, on]) => (
            <button key={value} type="button" role="radio" aria-checked={form.correctAnswer === value}
              onClick={() => setField('correctAnswer', value)}
              className={cx('h-11 rounded-control border t-ui font-semibold transition-colors',
                form.correctAnswer === value ? on : 'border-line-strong bg-page text-fg-muted hover:border-line-accent')}>
              {label}
            </button>
          ))}
        </div>
      );
    }

    if (form.type === 'MCQ') {
      const options = mcqOptionsFrom(form);
      const correctIndex = options.findIndex((option) => option === form.correctAnswer);
      const notes = asArray(form.optionNotes, []);
      return (
        <MCQOptions
          options={options}
          correctIndex={correctIndex}
          notes={notes}
          onNotesChange={(next) => setForm({ ...form, optionNotes: next })}
          onChange={(next, nextNotes) => setForm({
            ...form,
            options: next,
            optionNotes: nextNotes ?? notes,
            correctAnswer: next[correctIndex] || '',
          })}
          onCorrectChange={(index) => setForm({ ...form, correctAnswer: options[index] || '' })}
        />
      );
    }

    if (form.type === 'MATCH') {
      return <MatchPairs pairs={matchPairsFrom(form)} onChange={(pairs) => setForm({ ...form, options: pairs, correctAnswer: 'MATCH_PAIRS' })} />;
    }

    if (form.type === 'ORDER') {
      return <OrderItems items={orderItemsFrom(form)} onChange={(items) => setForm({ ...form, options: items, correctAnswer: items.filter(Boolean).join(' | ') })} />;
    }

    if (form.type === 'FILL_BLANK') {
      return (
        <FillBlankWords
          textAr={form.textAr}
          answer={form.correctAnswer}
          options={asArray(form.options)}
          onChange={(patch) => setForm({ ...form, ...patch })}
          onInsertGap={() => setField('textAr', `${(form.textAr || '').trimEnd()} ____`)}
        />
      );
    }

    // Both keep their own model while typed and hand the form the saved shape
    // (lib/answerGrids.js), so the app can mark them instead of the student.
    if (form.type === 'TABLE') return <TableAnswer question={form} onChange={(patch) => setForm({ ...form, ...patch })} />;
    if (form.type === 'COMPARE') return <CompareAnswer question={form} onChange={(patch) => setForm({ ...form, ...patch })} />;

    return (
      <Textarea
        aria-label="الإجابة"
        value={form.correctAnswer || ''}
        onChange={(e) => setField('correctAnswer', e.target.value)}
        rows={form.type === 'LIST' ? 4 : 3}
        placeholder={
          form.type === 'LIST' ? 'اكتب العناصر المطلوبة، كل عنصر في سطر…'
            : form.type === 'EXPLAIN' ? 'النقاط الأساسية التي يجب أن تظهر في الإجابة…'
              : 'الإجابة النموذجية…'
        }
      />
    );
  }

export default function QuestionForm({ form, setForm, concepts, units, lessons, subjectId, isTestSubject = false }) {
  const setField = (key, value) => setForm({ ...form, [key]: value });
  const guide = useGuide();
  // With the guide on, thinking level and time follow the question as Nafeer's
  // suggestion until the author sets them (lib/basheerRules.js); saving writes
  // the suggestion. With it off, the stored value as before.
  const suggested = (key) => guide.on && isSuggested(form, key, 'question');
  const valueOf = (key) => (guide.on ? questionValue(form, key) : form[key]);
  const setChosen = (key, value) => setForm(guide.on
    ? { ...form, [key]: value, chosen: choose(form, key, 'question') }
    : { ...form, [key]: value });

  const sortedUnits = useMemo(() => [...units].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [units]);
  const lessonsOf = (unitId) => lessons.filter((l) => l.unitId === unitId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const orphanLessons = lessons.filter((l) => !units.some((u) => u.id === l.unitId));

  const linked = (form.conceptIds || []).length;
  const missingConcept = concepts.length > 0 && linked === 0;
  const typesAnswer = (form.type === 'FILL_BLANK' && asArray(form.options).length === 0) || form.type === 'SHORT_ANSWER';

  return (
    <div className="flex flex-col gap-4">
      <Field label="نص السؤال" required hint="كما يقرؤه الطالب.">
        <Textarea
          value={form.textAr || ''}
          onChange={(e) => setField('textAr', e.target.value)}
          rows={3}
          className="t-body leading-8"
          placeholder="مثال: ما العامل الرئيس الذي أدى إلى …؟"
          autoFocus
        />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="t-label text-fg mb-2">
          {ANSWER_LABEL[form.type] || 'الإجابة الصحيحة أو نموذج التصحيح'}<span className="text-danger ms-1" aria-hidden="true">*</span>
          {ANSWER_HINT[form.type] && <span className="t-caption text-fg-subtle ms-2">{ANSWER_HINT[form.type]}</span>}
        </legend>
        <AnswerEditor form={form} setForm={setForm} subjectId={subjectId} />
      </fieldset>

      {form.type === 'FIGURE' && (
        <div className="rounded-control border border-line bg-sunken p-3">
          <MarkerFields form={form} setForm={setForm} subjectId={subjectId} />
        </div>
      )}

      <Field label="الشرح بعد الإجابة" hint="لماذا هذه هي الإجابة؟ يراه الطالب بعد أن يجيب." why={guide.explain('question.explanation')}>
        <Textarea value={form.explanation || ''} onChange={(e) => setField('explanation', e.target.value || null)} rows={2}
          placeholder="لأن …" />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 items-start">
        <Field label="الدرس" required={!isTestSubject}>
          <Select
            value={form.lessonId || ''}
            onChange={(e) => {
              const lesson = lessons.find((item) => item.id === e.target.value);
              setForm({ ...form, lessonId: e.target.value || null, unitId: lesson?.unitId || null, sectionId: null });
            }}
          >
            <option value="">اختر الدرس</option>
            {sortedUnits.map((u, i) => (
              <optgroup key={u.id} label={`الوحدة ${i + 1} · ${u.title}`}>
                {lessonsOf(u.id).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
              </optgroup>
            ))}
            {orphanLessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </Select>
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="t-label text-fg">المستوى</span>
          <Segmented label="المستوى" items={LEVELS} value={levelOf(form.difficulty)} onChange={(v) => setForm(withFormulaPoints(form, { ...form, difficulty: v }))} />
        </div>
      </div>

      {/* The feed's switch lives in its place here, not as a box under «تفاصيل أكثر». */}
      {guide.on && <WhereItAppears question={form} onChange={setForm} />}

      <details className="group rounded-control border border-line bg-sunken">
        <summary className="flex items-center justify-between gap-2 cursor-pointer list-none px-3 py-2.5 t-label text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 flex-wrap">
            تفاصيل أكثر
            <span className="t-caption text-fg-subtle">المصدر، المفاهيم والدرجة</span>
            {missingConcept && <Badge size="sm" tone="warn">بلا مفهوم</Badge>}
          </span>
          <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
        </summary>

        <div className="flex flex-col gap-4 px-3 pb-4 pt-1">
          {concepts.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="t-label text-fg mb-1.5">المفاهيم{linked > 0 && <span className="t-caption text-fg-subtle ms-2">{linked}</span>}</legend>
              {missingConcept && (
                <p className="t-caption text-warn">بلا مفهوم لا يعرف التطبيق ما تدرّب عليه الطالب ولا أين يضعف.</p>
              )}
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {concepts.map((concept) => {
                  const active = (form.conceptIds || []).includes(concept.id);
                  return (
                    <button key={concept.id} type="button" aria-pressed={active}
                      onClick={() => {
                        const current = form.conceptIds || [];
                        setField('conceptIds', active ? current.filter((id) => id !== concept.id) : [...current, concept.id]);
                      }}
                      className={cx('h-8 px-3 rounded-chip border t-caption transition-colors',
                        active ? 'border-line-accent bg-accent-wash text-fg-accent' : 'border-line-strong bg-page text-fg-muted hover:text-fg')}>
                      {concept.titleAr}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <Field label="المصدر" why={guide.explain('question.source')}>
              <Select value={form.source || 'ORIGINAL'} onChange={(e) => setField('source', e.target.value)}>
                {Object.keys(QUESTION_SOURCES).map((key) => <option key={key} value={key}>{QUESTION_SOURCE_CONFIG[key].label}</option>)}
              </Select>
            </Field>
            <Field label="السنة">
              <Input type="number" inputMode="numeric" value={form.sourceYear || ''} placeholder="2024"
                onChange={(e) => setField('sourceYear', Number(e.target.value) || null)} />
            </Field>
          </div>
          {/* For reviewers and leads: stored, never shown to the student. */}
          <Field label="من أين بالضبط" hint="يراه المراجع مع السؤال، ولا يظهر للطالب.">
            <Input maxLength={200} value={form.sourceDetails || ''} onChange={(e) => setField('sourceDetails', e.target.value)}
              placeholder="مثال: تدريب (3) ص 42، أو امتحان الشهادة، السؤال الثاني" />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="المستوى المعرفي" why={guide.explain('question.cognitiveLevel')} suggested={suggested('cognitiveLevel')}>
              <Select value={valueOf('cognitiveLevel') || 'RECALL'} onChange={(e) => setChosen('cognitiveLevel', e.target.value)}>
                {Object.keys(COGNITIVE_LEVELS).map((key) => <option key={key} value={key}>{COGNITIVE_LEVEL_CONFIG[key].label}</option>)}
              </Select>
            </Field>
            <Field label="الدرجة">
              <Input type="number" min="1" inputMode="numeric" value={form.points || 1} onChange={(e) => setField('points', Number(e.target.value) || 1)} />
            </Field>
            <Field label="الزمن بالثواني" suggested={suggested('estimatedSeconds')}>
              <Input type="number" min="10" step="5" inputMode="numeric" value={valueOf('estimatedSeconds') || 60}
                onChange={(e) => setChosen('estimatedSeconds', Number(e.target.value) || 60)} />
            </Field>
          </div>

          <Field label="الخطأ الشائع" hint="يظهر للطالب بعد إجابة خاطئة.">
            <Textarea value={form.mistakeNote || ''} onChange={(e) => setField('mistakeNote', e.target.value || null)} rows={2}
              placeholder="أين يخطئ الطلاب عادةً في هذا السؤال؟" />
          </Field>

          {/* With a word bank the student picks the word, so other spellings only matter when typed. */}
          {typesAnswer && (
            <Field label="إجابات أخرى مقبولة" hint="كل إجابة في سطر: صيغ أو كتابات أخرى تُحسب صحيحة.">
              <Textarea value={(form.acceptedAnswers || []).join('\n')} rows={2} placeholder={'331\n٣٣١'}
                onChange={(e) => setField('acceptedAnswers', e.target.value ? e.target.value.split('\n') : [])} />
            </Field>
          )}

          {!guide.on && (
            <label className="flex w-fit cursor-pointer items-center gap-2 t-label text-fg">
              <input type="checkbox" checked={!!form.feedEligible} onChange={(e) => setField('feedEligible', e.target.checked)} className="w-4 h-4" />
              يظهر في التغذية
            </label>
          )}
          {/* Checkpoints are not made here: they are written where the lesson asks them. */}
          <p className="t-caption text-fg-subtle">لسؤال يُسأل داخل الدرس، أضف «نقطة تحقق» في مكانها من محتوى الدرس.</p>
        </div>
      </details>
    </div>
  );
}
