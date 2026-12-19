'use client';
import { useGuide } from '@/components/editor/guide/useGuide';

const optionLabels = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

// notes / onNotesChange are optional: one note per choice, in the same order,
// saying why that choice is wrong. The app shows it when a student picks it.
// With the authoring guide on, the note's placeholder is its «ليه؟» line: a
// box this small explains itself (docs/authoring-guide.md).
export default function MCQOptions({ options, correctIndex, onChange, onCorrectChange, notes = null, onNotesChange = null }) {
  const opts = options.length ? options : ['', '', '', ''];
  const withNotes = typeof onNotesChange === 'function';
  const notePlaceholder = useGuide().why('question.optionNotes') || 'لماذا هذا الخيار خطأ؟ (اختياري)';

  const updateNote = (index, value) => {
    const next = opts.map((_, idx) => notes?.[idx] || '');
    next[index] = value;
    onNotesChange(next);
  };

  const updateOption = (index, value) => {
    const next = [...opts];
    next[index] = value;
    onChange(next);
  };

  const addOption = () => onChange([...opts, '']);

  const removeOption = (index) => {
    const next = opts.filter((_, idx) => idx !== index);
    onChange(next, withNotes ? opts.map((_, idx) => notes?.[idx] || '').filter((_, idx) => idx !== index) : undefined);
    if (correctIndex === index) onCorrectChange(-1);
    else if (correctIndex > index) onCorrectChange(correctIndex - 1);
  };

  return (
    <div className="space-y-2">
      {opts.map((option, index) => {
        const isCorrect = correctIndex === index;
        return (
          <div key={index} className="space-y-1">
          <div
            className={`grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-control border p-2 transition-colors ${
              isCorrect ? 'border-success-border bg-success-surface' : 'border-line bg-sunken'
            }`}
          >
            <button
              type="button"
              onClick={() => onCorrectChange(index)}
              className={`flex h-8 w-8 items-center justify-center rounded-control border t-label font-semibold transition-colors ${
                isCorrect
                  ? 'border-success-border bg-success text-page'
                  : 'border-line-strong text-fg-muted hover:border-line-accent hover:text-fg'
              }`}
              title="تحديد كإجابة صحيحة"
              aria-pressed={isCorrect}
              aria-label={`الخيار ${optionLabels[index] || index + 1}: ${isCorrect ? "الإجابة الصحيحة" : "اجعله الإجابة الصحيحة"}`}
            >
              {optionLabels[index] || index + 1}
            </button>
            <input
              type="text"
              value={option}
              onChange={(e) => updateOption(index, e.target.value)}
              className="min-w-0 h-10 rounded-control border border-line-strong bg-page px-3 t-ui text-fg outline-none placeholder:text-fg-subtle focus:border-line-accent focus:ring-1 focus:ring-line-accent"
              placeholder={`الخيار ${optionLabels[index] || index + 1}`}
            />
            <button
              type="button"
              onClick={() => removeOption(index)}
              className="rounded-control p-2 text-fg-subtle transition-colors hover:bg-danger-surface hover:text-danger"
              title="حذف الخيار"
              aria-label="حذف الخيار"
            >
              ×
            </button>
          </div>
          {withNotes && !isCorrect && option.trim() && (
            <input
              type="text"
              value={notes?.[index] || ''}
              onChange={(e) => updateNote(index, e.target.value)}
              className="w-full h-9 rounded-control border border-line bg-page px-3 t-label text-fg outline-none placeholder:text-fg-subtle focus:border-line-accent"
              placeholder={notePlaceholder}
            />
          )}
          </div>
        );
      })}
      <button
        type="button"
        onClick={addOption}
        className="rounded-control border border-dashed border-line-strong px-3 py-2 t-label text-fg-muted transition-colors hover:border-line-accent hover:text-fg-accent"
      >
        + أضف خياراً
      </button>
    </div>
  );
}
