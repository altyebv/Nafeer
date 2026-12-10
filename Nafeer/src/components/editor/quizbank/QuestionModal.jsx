'use client';
import { useEffect, useState } from 'react';
import Modal from '@/components/editor/shared/Modal';
import QuestionForm from './QuestionForm';
import QuestionTryout from './QuestionTryout';
import { QUESTION_TYPES, QUESTION_TYPE_CONFIG } from '@/shared/constants';
import { draftForType, hasAnswer } from '@/lib/questionDraft';
import { ArrowRight, Eye, Send, X } from 'lucide-react';
import { Button, ConfirmButton, IconButton, cx } from '@/components/ui';

// ─── QuestionModal (UI pass U3, canvas «Quiz bank · proposed») ───────────────
// The question editor: a panel beside the list on a wide screen, a modal
// elsewhere. Type as small chips, the form (QuestionForm), whether it is
// saved, and «جرّبه كطالب» to answer it the way a student would.

export default function QuestionModal({
  isOpen,
  onClose,
  editingId,
  form,
  setForm,
  onSave,
  concepts,
  units,
  lessons,
  isTestSubject = false,
  subjectId,
  inline = false,
  status,
  onDelete,
  onSubmitForReview,
}) {
  const [trying, setTrying] = useState(false);
  const [baseline, setBaseline] = useState(null);

  // What was last saved: taken when the editor opens on a question.
  useEffect(() => {
    if (isOpen) { setBaseline(JSON.stringify(form)); setTrying(false); }
  }, [isOpen, editingId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = baseline !== null && baseline !== JSON.stringify(form);

  const answered = hasAnswer(form);

  const hasText = form.textAr?.trim().length > 0;
  const canSave = hasText && answered && (form.lessonId || isTestSubject);
  const missing = !hasText ? 'اكتب نص السؤال' : !answered ? 'حدّد الإجابة' : !(form.lessonId || isTestSubject) ? 'اختر الدرس' : null;

  const title = editingId ? 'تعديل السؤال' : 'سؤال جديد';
  const canSend = editingId && subjectId && onSubmitForReview && (!status || status === 'draft') && !dirty;
  const saveState = !editingId ? null : dirty ? { text: 'تغييرات غير محفوظة', cls: 'text-warn' } : { text: 'محفوظ', cls: 'text-success' };

  const typePicker = (
    <div role="radiogroup" aria-label="نوع السؤال" className="flex flex-wrap gap-1.5">
      {Object.keys(QUESTION_TYPES).map((key) => {
        const cfg = QUESTION_TYPE_CONFIG[key];
        const on = form.type === key;
        return (
          <button key={key} type="button" role="radio" aria-checked={on}
            onClick={() => { if (!on) setForm(draftForType(form, key, cfg)); }}
            className={cx('h-8 px-3 rounded-chip border t-caption transition-colors',
              on ? 'border-line-accent bg-accent-wash text-fg-accent font-semibold' : 'border-line-strong text-fg-muted hover:text-fg hover:border-line-accent')}>
            {cfg.label}
          </button>
        );
      })}
    </div>
  );

  const body = trying ? (
    <QuestionTryout key={JSON.stringify(form)} question={form} />
  ) : (
    <div className="flex flex-col gap-5">
      {typePicker}
      <QuestionForm form={form} setForm={setForm} concepts={concepts} units={units} lessons={lessons}
        subjectId={subjectId} isTestSubject={isTestSubject} />
    </div>
  );

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {trying ? (
        <Button variant="secondary" icon={ArrowRight} onClick={() => setTrying(false)}>ارجع للتحرير</Button>
      ) : (
        <>
          <Button variant="primary" onClick={onSave} disabled={!canSave || (editingId && !dirty)} title={missing || undefined}>
            {editingId ? 'احفظ' : 'أضف السؤال'}
          </Button>
          <Button variant="secondary" icon={Eye} onClick={() => setTrying(true)} disabled={!hasText || !answered}>جرّبه كطالب</Button>
          {canSend && (
            <Button variant="secondary" icon={Send} onClick={() => onSubmitForReview(editingId)}>أرسل للمراجعة</Button>
          )}
        </>
      )}
      <span className="flex-1" />
      {editingId && onDelete && !trying && (
        <ConfirmButton variant="ghost" title="حذف هذا السؤال؟" description="يُحذف من البنك ومن كل امتحان يضمّه."
          onConfirm={() => { onDelete(editingId); onClose(); }} align="end">
          حذف
        </ConfirmButton>
      )}
      <Button variant="ghost" onClick={onClose}>{dirty ? 'تجاهل' : 'إغلاق'}</Button>
      {missing && !trying && <p className="basis-full t-caption text-fg-subtle">{missing} ليُحفظ.</p>}
    </div>
  );

  const head = (
    <div className="flex items-center gap-2 min-w-0">
      <h2 className="t-title text-fg-strong">{trying ? 'جرّبه كطالب' : title}</h2>
      {saveState && !trying && <span className={cx('t-caption', saveState.cls)} role="status">{saveState.text}</span>}
    </div>
  );

  // UI pass U3: on a wide screen the editor is a panel beside the list, which
  // stays in view; elsewhere it is the modal it always was.
  if (inline) {
    if (!isOpen) return null;
    return (
      <aside aria-label={title} className="lg:w-[30rem] shrink-0 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] flex flex-col rounded-card border border-line-strong bg-raised overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line">
          {head}
          <IconButton icon={X} size="sm" label="إغلاق" onClick={onClose} />
        </div>
        <div className="p-4 overflow-y-auto min-h-0 flex-1">{body}</div>
        <div className="px-4 py-3 border-t border-line">{footer}</div>
      </aside>
    );
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={trying ? 'جرّبه كطالب' : title} size="xl">
      <div className="flex flex-col gap-5">
        {saveState && !trying && <span className={cx('t-caption -mt-2', saveState.cls)} role="status">{saveState.text}</span>}
        {body}
        <div className="border-t border-line pt-3">{footer}</div>
      </div>
    </Modal>
  );
}
