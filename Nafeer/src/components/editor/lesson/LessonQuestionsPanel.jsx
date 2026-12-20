'use client';
import { useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import { QUESTION_TYPE_CONFIG } from '@/shared/constants';
import { Button, ConfirmButton, Field, Textarea, cx } from '@/components/ui';
import { AnswerEditor } from '@/components/editor/quizbank/QuestionForm';
import { levelWord } from '@/components/editor/quizbank/QuestionsTab';
import { draftForType, emptyQuestion, hasAnswer, normaliseQuestion } from '@/lib/questionDraft';
import { NOUNS, arCount } from '@/lib/arCount';
import { useGuide } from '@/components/editor/guide/useGuide';
import AssistantButton from '@/components/editor/assistant/AssistantButton';
import { QuestionDrafts } from '@/components/editor/assistant/Drafts';
import { useAddDrafts, useDrafts } from '@/components/editor/assistant/useAssistant';
import { withSuggestions } from '@/lib/basheerRules';
import { SurfaceMarks, WhereItAppears } from '@/components/editor/guide/WhereItAppears';
import { ExternalLink, Plus, X } from 'lucide-react';

// ─── LessonQuestionsPanel (UI pass, canvas «Lesson · questions») ─────────────
// «أسئلة التدريب — بنك الدرس»: the lesson's practice questions, with a quick
// add in the five types written most beside a lesson. It uses the quiz bank's
// own answer editors and clean-up (lib/questionDraft.js), so a question added
// here is the same as one added in the bank; every other type and every
// detail is in the bank. Checkpoints are not made here: they live on their
// blocks in the content.

const QUICK_TYPES = ['TRUE_FALSE', 'MCQ', 'FILL_BLANK', 'COMPARE', 'TABLE'];
const SHORT = { TRUE_FALSE: 'صح / خطأ', MCQ: 'اختيار', FILL_BLANK: 'ملء فراغ', COMPARE: 'مقارنة', TABLE: 'جدول', SHORT_ANSWER: 'قصيرة', EXPLAIN: 'اشرح', MATCH: 'وصّل', ORDER: 'ترتيب', LIST: 'اذكر', FIGURE: 'من الشكل', IMAGE_MARKER: 'علامات' };
export const shortType = (t) => SHORT[t] || QUESTION_TYPE_CONFIG[t]?.label || t;

const freshDraft = (type, lessonId, unitId) =>
  draftForType({ ...emptyQuestion(), lessonId, unitId, isCheckpoint: false }, type, QUESTION_TYPE_CONFIG[type]);

export default function LessonQuestionsPanel({ lessonId, unitId, onOpenGlobal, subjectId, selectedId = null, onSelect }) {
  const { questions, addQuestion, updateQuestion, deleteQuestion } = useDataStore(
    useShallow((s) => ({ questions: s.questions, addQuestion: s.addQuestion, updateQuestion: s.updateQuestion, deleteQuestion: s.deleteQuestion })),
  );
  const { deleteQuestion: atlasDeleteQuestion, syncQuestion } = useAtlasSync();
  const guide = useGuide();

  // Practice questions only: the lesson's checkpoints are listed above this
  // panel and written on their blocks in the content.
  const practice = questions.filter((q) => q.lessonId === lessonId && !q.isCheckpoint);

  // With the guide on, the quick add offers the concepts this lesson's
  // sections teach: a question with none never comes back in review.
  const { sections, concepts } = useDataStore(useShallow((s) => ({ sections: s.sections, concepts: s.concepts })));
  const lessonConcepts = (() => {
    if (!guide.on) return [];
    const ids = new Set(sections.filter((s) => s.lessonId === lessonId).flatMap((s) => s.conceptIds || []));
    return concepts.filter((c) => ids.has(c.id));
  })();

  const [draft, setDraft] = useState(null);   // null: the quick add is closed
  const [added, setAdded] = useState(null);
  // The assistant's drafts; «عدّل» fills the quick add with one.
  const drafts = useDrafts(lessonId, 'questions');
  const { addQuestion: addFromDraft, createConcepts, remove: removeDrafts } = useAddDrafts(lessonId, subjectId);
  const [fromDraft, setFromDraft] = useState(null);
  const editDraft = (d) => { setAdded(null); setFromDraft(d); setDraft({ ...d.data }); };

  const open = (type = 'MCQ') => { setAdded(null); setFromDraft(null); setDraft(freshDraft(type, lessonId, unitId)); };
  const switchType = (type) => setDraft((d) => draftForType(d, type, QUESTION_TYPE_CONFIG[type]));

  const canAdd = !!draft && draft.textAr.trim().length > 0 && hasAnswer(draft);
  const missing = !draft ? null : !draft.textAr.trim() ? 'اكتب نص السؤال' : !hasAnswer(draft) ? 'حدّد الإجابة' : null;

  const add = async () => {
    if (!canAdd) return;
    // A concept the reply named and nobody has yet is made with the question.
    const named = fromDraft ? await createConcepts(fromDraft.newConcepts) : [];
    if (fromDraft) { removeDrafts([fromDraft.id]); setFromDraft(null); }
    const clean = guide.on ? withSuggestions(normaliseQuestion(draft)) : normaliseQuestion(draft);
    const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    addQuestion({ ...clean, id, conceptIds: [...(clean.conceptIds || []), ...named], subjectId: subjectId || undefined });
    if (subjectId) syncQuestion(id, subjectId).catch(() => {});
    setAdded(clean.textAr);
    setDraft(freshDraft(draft.type, lessonId, unitId));   // ready for the next one, same type
  };

  const linkConcept = (q, conceptId) => {
    updateQuestion(q.id, { conceptIds: [...(q.conceptIds || []), conceptId] });
    if (subjectId) syncQuestion(q.id, subjectId).catch(() => {});
  };
  const conceptless = (q) => guide.on && !(q.conceptIds || []).some((id) => concepts.some((c) => c.id === id));

  const remove = (id) => {
    deleteQuestion(id);
    if (subjectId) atlasDeleteQuestion(id);
  };

  return (
    <section aria-labelledby="lesson-practice-title" className="rounded-card border border-line bg-raised overflow-hidden">
      <div className="flex flex-wrap items-start gap-3 px-4 py-3.5">
        <div className="flex flex-col gap-0.5 flex-1 min-w-56">
          <h3 id="lesson-practice-title" className="t-title text-fg-strong">
            أسئلة التدريب — بنك الدرس
            {practice.length > 0 && <span className="t-label text-fg-muted ms-2">{arCount(practice.length, NOUNS.question)}</span>}
          </h3>
          <span className="t-caption text-fg-subtle">تظهر في جلسات التدريب والامتحانات، لا داخل الدرس.</span>
        </div>
        {onOpenGlobal && (
          <button type="button" onClick={() => onOpenGlobal('quizbank')}
            className="inline-flex items-center gap-1 t-label text-fg-muted hover:text-fg-accent">
            فتح بنك الأسئلة <ExternalLink size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      {draft ? (
        <div className="mx-4 mb-4 flex flex-col gap-3 p-3.5 rounded-control border border-line-accent bg-accent-wash">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="t-caption text-fg-subtle me-1.5">سؤال جديد</span>
            <div role="radiogroup" aria-label="نوع السؤال" className="contents">
              {QUICK_TYPES.map((t) => {
                const on = draft.type === t;
                return (
                  <button key={t} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) switchType(t); }}
                    className={cx('h-8 px-3 rounded-chip border t-caption transition-colors',
                      on ? 'border-line-accent bg-accent-wash text-fg-accent font-semibold' : 'border-line-strong bg-page text-fg-muted hover:text-fg')}>
                    {shortType(t)}
                  </button>
                );
              })}
            </div>
          </div>

          <Textarea aria-label="نص السؤال" value={draft.textAr} rows={2} autoFocus
            onChange={(e) => setDraft({ ...draft, textAr: e.target.value })}
            placeholder={draft.type === 'FILL_BLANK' ? 'تُقاس المسافة الحقيقية بضرب المسافة على الصورة في ____ .' : 'نص السؤال كما يقرؤه الطالب…'} />

          <AnswerEditor form={draft} setForm={setDraft} subjectId={subjectId} />

          <Field label="الشرح بعد الإجابة" hint="اختياري: يراه الطالب بعد أن يجيب." why={guide.explain('question.explanation')}>
            <Textarea value={draft.explanation || ''} rows={2} placeholder="لأن …"
              onChange={(e) => setDraft({ ...draft, explanation: e.target.value || null })} />
          </Field>

          {lessonConcepts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="المفهوم" title={guide.why('question.conceptIds')}>
              <span className="t-caption text-fg-subtle me-1.5">المفهوم</span>
              {lessonConcepts.map((c) => {
                const on = (draft.conceptIds || []).includes(c.id);
                return (
                  <button key={c.id} type="button" aria-pressed={on}
                    onClick={() => setDraft({ ...draft, conceptIds: on ? draft.conceptIds.filter((id) => id !== c.id) : [...(draft.conceptIds || []), c.id] })}
                    className={cx('h-8 px-3 rounded-chip border t-caption transition-colors',
                      on ? 'border-success-border bg-success-surface text-success' : 'border-line-strong bg-page text-fg-muted hover:text-fg')}>
                    {c.titleAr}
                  </button>
                );
              })}
            </div>
          )}

          {guide.on && <WhereItAppears question={draft} onChange={setDraft} />}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {missing && <span className="t-caption text-fg-subtle me-auto">{missing} ليُضاف.</span>}
            <Button variant="ghost" onClick={() => { setDraft(null); setAdded(null); }}>إلغاء</Button>
            <Button variant="primary" onClick={add} disabled={!canAdd}>أضف السؤال</Button>
          </div>
          {added && <p role="status" className="t-caption text-success">أُضيف «{added.length > 60 ? `${added.slice(0, 60)}…` : added}». اكتب التالي، أو ألغِ.</p>}
        </div>
      ) : (
        <div className="mx-4 mb-4">
          <span className="inline-flex gap-1 align-middle">
            <Button variant="secondary" icon={Plus} onClick={() => open()}>سؤال تدريب</Button>
            <AssistantButton lessonId={lessonId} place="questions" />
          </span>
          {added && <span role="status" className="t-caption text-success ms-3">أُضيف «{added.slice(0, 40)}»</span>}
        </div>
      )}

      {guide.on && (
        <div className="mx-4 mb-4 empty:hidden">
          <QuestionDrafts lessonId={lessonId} drafts={drafts} onAdd={addFromDraft} onEdit={editDraft} onRemove={removeDrafts}
            selectedId={selectedId} onSelect={onSelect} />
        </div>
      )}

      {practice.length === 0 ? (
        <p className="px-4 py-4 border-t border-line t-label text-fg-subtle">
          لا أسئلة تدريب لهذا الدرس بعد. نقاط التحقق تُضاف من داخل أقسام المحتوى.
        </p>
      ) : (
        <ul>
          {practice.map((q) => (
            <li key={q.id} data-sync-id={`question:${q.id}`} className={cx('group/field group flex flex-wrap items-center gap-3 px-4 py-2.5 border-t border-line scroll-mt-32', selectedId === q.id && 'bg-accent-wash')}>
              <span className="shrink-0 h-6 px-2 inline-flex items-center rounded-chip border border-line-strong t-caption text-fg-muted">{shortType(q.type)}</span>
              <button type="button" aria-pressed={selectedId === q.id} onClick={() => onSelect?.(q.id)} title="اعرضه في الهاتف"
                className="flex-1 min-w-0 t-ui text-fg truncate text-start hover:text-fg-strong">{q.textAr || 'بلا نص'}</button>
              {guide.on && <SurfaceMarks question={q} />}
              <span className="shrink-0 t-caption text-fg-subtle">{levelWord(q.difficulty)}</span>
              <ConfirmButton variant="ghost" size="sm" title="حذف هذا السؤال؟" description="يُحذف من بنك الأسئلة ومن كل امتحان يضمّه."
                onConfirm={() => remove(q.id)} align="end" icon={X} label="حذف السؤال" />
              {conceptless(q) && (
                <div className="w-full flex flex-wrap items-center gap-1.5" role="group" aria-label={`مفهوم «${q.textAr || 'السؤال'}»`}>
                  <span className="t-caption text-warn me-1">بلا مفهوم</span>
                  {lessonConcepts.map((c) => (
                    <button key={c.id} type="button" data-guide-focus onClick={() => linkConcept(q, c.id)}
                      className="h-7 px-2.5 rounded-chip border border-line-strong t-caption text-fg-muted hover:text-fg hover:border-line-accent">
                      + {c.titleAr}
                    </button>
                  ))}
                  {!lessonConcepts.length && <span className="t-caption text-fg-subtle">اربط قسماً بمفهوم أولاً، أو اختره من بنك الأسئلة.</span>}
                  <p className="hidden group-focus-within/field:block w-full t-caption text-fg-muted">{guide.explain('question.conceptIds')}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
