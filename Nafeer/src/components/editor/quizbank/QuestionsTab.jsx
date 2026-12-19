'use client';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, Input, Select, cx } from '@/components/ui';
import StatusBadge from '@/components/editor/shared/StatusBadge';
import { NOUNS, arCount } from '@/lib/arCount';
import { useGuide } from '@/components/editor/guide/useGuide';
import { SurfaceDots } from '@/components/editor/guide/WhereItAppears';
import {
  QUESTION_TYPES,
  QUESTION_TYPE_CONFIG,
  QUESTION_SOURCES,
  QUESTION_SOURCE_CONFIG,
} from '@/shared/constants';

// ─── QuestionsTab ─────────────────────────────────────────────────────────────
// UI pass U3 (canvas «Quiz bank · proposed»):
//   • a column to browse by unit and lesson, with counts; a lesson with no
//     question is flagged
//   • scannable rows — type, question, source, level in words, status —
//     instead of a card grid with «D2 · 1pt» in code font
//   • picking a row opens it in the side panel (`panel`, from QuizBankPage);
//     the list stays in view
// Everything comes from the stores already loaded — no request.

// Difficulty is stored 1–5; the list says it in words.
export const levelWord = (d) => ((d || 1) <= 2 ? 'سهل' : d === 3 ? 'متوسط' : 'صعب');

const STATUSES = [
  { id: 'draft',    label: 'مسودة' },
  { id: 'review',   label: 'بانتظار المراجعة' },
  { id: 'approved', label: 'معتمد' },
];

export default function QuestionsTab({ questions, units = [], lessons = [], selectedId, onEdit, onAddQuestion, panel = null, panelOpen = false }) {
  // With the editor open beside it the list is narrow: rows keep the two-line
  // phone layout instead of the five columns.
  const W = (cls) => (panelOpen ? '' : cls);
  const guide = useGuide();
  const [scope, setScope]               = useState('all');   // 'all' | 'none' | unit:<id> | lesson:<id>
  const [filterType, setFilterType]     = useState('');
  const [filterSource, setFilterSource] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch]             = useState('');

  const sortedUnits = useMemo(() => [...units].sort((a, b) => a.order - b.order), [units]);
  const lessonsOf = (unitId) => lessons.filter((l) => l.unitId === unitId && !l.parentLesson).sort((a, b) => a.order - b.order);
  const lessonById = useMemo(() => Object.fromEntries(lessons.map((l) => [l.id, l])), [lessons]);
  const unitOf = (q) => q.unitId || lessonById[q.lessonId]?.unitId || null;

  const perLesson = useMemo(() => questions.reduce((acc, q) => {
    if (q.lessonId) acc[q.lessonId] = (acc[q.lessonId] || 0) + 1;
    return acc;
  }, {}), [questions]);
  const perUnit = (unitId) => questions.filter((q) => unitOf(q) === unitId).length;
  const noLesson = questions.filter((q) => !q.lessonId).length;
  const [openUnit, setOpenUnit] = useState(null);

  const inScope = (q) => scope === 'all' ? true
    : scope === 'none' ? !q.lessonId
    : scope.startsWith('unit:') ? unitOf(q) === scope.slice(5)
    : q.lessonId === scope.slice(7);

  const term = search.trim().toLowerCase();
  const filtered = questions.filter((q) => {
    const text = `${q.textAr || ''} ${q.textEn || ''} ${q.correctAnswer || ''}`.toLowerCase();
    const status = q.atlasStatus || 'draft';
    return inScope(q)
      && (!filterType || q.type === filterType)
      && (!filterSource || q.source === filterSource)
      && (!filterStatus || status === filterStatus)
      && (!term || text.includes(term));
  });
  const filtering = !!(filterType || filterSource || filterStatus || term) || scope !== 'all';
  const clear = () => { setScope('all'); setFilterType(''); setFilterSource(''); setFilterStatus(''); setSearch(''); };

  const scopeBtn = (id, label, count, { indent = false, warn = false } = {}) => (
    <button key={id} type="button" onClick={() => setScope(id)} aria-current={scope === id ? 'true' : undefined}
      className={cx('w-full flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-control text-start t-label transition-colors',
        indent && 'ps-6', scope === id ? 'bg-accent-wash text-fg-accent' : 'text-fg hover:bg-hover')}>
      <span className="truncate">{label}</span>
      <span className={cx('t-caption tabular-nums shrink-0', warn ? 'text-warn' : scope === id ? '' : 'text-fg-subtle')}>{count}</span>
    </button>
  );

  return (
    <div className="flex flex-col lg:flex-row lg:items-start gap-6">
      {/* ── Browse by unit and lesson ──────────────────────────────────────── */}
      {/* Below lg the column folds into the «الدرس» filter beside the others. */}
      <nav aria-label="تصفح حسب الدرس" className="hidden lg:flex w-56 shrink-0 sticky top-24 flex-col gap-0.5 max-h-[calc(100dvh-8rem)] overflow-y-auto scrollbar-none">
        <span className="t-caption text-fg-subtle px-2.5 pb-1.5">حسب الدرس</span>
        {scopeBtn('all', 'كل الأسئلة', questions.length)}
        {sortedUnits.map((u, i) => {
          const open = openUnit === u.id || scope === `unit:${u.id}` || lessonsOf(u.id).some((l) => scope === `lesson:${l.id}`);
          return (
            <div key={u.id} className="flex flex-col gap-0.5">
              <button type="button" onClick={() => { setScope(`unit:${u.id}`); setOpenUnit(u.id); }} aria-expanded={open}
                aria-current={scope === `unit:${u.id}` ? 'true' : undefined}
                className={cx('w-full flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-control text-start t-label transition-colors',
                  scope === `unit:${u.id}` ? 'bg-accent-wash text-fg-accent' : 'text-fg hover:bg-hover')}>
                <span className="truncate">الوحدة {i + 1} · {u.title}</span>
                <span className="t-caption tabular-nums text-fg-subtle shrink-0">{perUnit(u.id)}</span>
              </button>
              {open && lessonsOf(u.id).map((l) => scopeBtn(`lesson:${l.id}`, l.title, perLesson[l.id] || 0, { indent: true, warn: !perLesson[l.id] }))}
            </div>
          );
        })}
        {noLesson > 0 && scopeBtn('none', 'بلا درس', noLesson)}
      </nav>

      {/* ── The list ───────────────────────────────────────────────────────── */}
      <section aria-label="الأسئلة" className="flex-1 min-w-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-56">
            <span className="sr-only">ابحث في الأسئلة</span>
            <Search size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-fg-subtle" aria-hidden="true" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث في نص السؤال أو الإجابة…" className="ps-9" />
          </label>
          <div className="lg:hidden max-w-full">
          <Select aria-label="الدرس" value={scope} onChange={(e) => setScope(e.target.value)} className="w-auto max-w-full">
            <option value="all">الدرس: الكل</option>
            {sortedUnits.map((u, i) => (
              <optgroup key={u.id} label={`الوحدة ${i + 1} · ${u.title}`}>
                <option value={`unit:${u.id}`}>كل الوحدة ({perUnit(u.id)})</option>
                {lessonsOf(u.id).map((l) => <option key={l.id} value={`lesson:${l.id}`}>{l.title} ({perLesson[l.id] || 0})</option>)}
              </optgroup>
            ))}
            {noLesson > 0 && <option value="none">بلا درس ({noLesson})</option>}
          </Select>
          </div>
          <Select aria-label="النوع" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="w-auto">
            <option value="">النوع: الكل</option>
            {Object.keys(QUESTION_TYPES).map((key) => <option key={key} value={key}>{QUESTION_TYPE_CONFIG[key].label}</option>)}
          </Select>
          <Select aria-label="المصدر" value={filterSource} onChange={(e) => setFilterSource(e.target.value)} className="w-auto">
            <option value="">المصدر: الكل</option>
            {Object.keys(QUESTION_SOURCES).map((key) => <option key={key} value={key}>{QUESTION_SOURCE_CONFIG[key].label}</option>)}
          </Select>
          <Select aria-label="الحالة" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-auto">
            <option value="">الحالة: الكل</option>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </div>

        <div className="flex items-center justify-between gap-3 px-1 t-caption text-fg-subtle">
          <span>{filtering ? `${filtered.length} من ${questions.length}` : arCount(questions.length, NOUNS.question)}</span>
          {filtering && <button type="button" onClick={clear} className="text-fg-accent hover:underline">مسح التصفية</button>}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title={questions.length === 0 ? 'لا توجد أسئلة بعد' : scope.startsWith('lesson:') && !filtering ? 'لا أسئلة لهذا الدرس' : 'لا نتائج مطابقة'}
            description={questions.length === 0 ? 'ابدأ بسؤال واحد مرتبط بدرس محدد، ثم وسّع البنك بالتدريج.' : 'جرّب درساً آخر أو قلّل التصفية.'}
            action={questions.length === 0 || scope.startsWith('lesson:')
              ? <button type="button" onClick={onAddQuestion} className="t-label text-fg-accent hover:underline">+ سؤال جديد</button> : null}
          />
        ) : (
          <div role="list" className="rounded-card border border-line bg-raised overflow-hidden">
            <div aria-hidden="true" className={cx('hidden gap-3 px-4 py-2 bg-sunken t-caption text-fg-subtle', W('md:grid grid-cols-[7rem_minmax(0,1fr)_9rem_4rem_8rem]'))}>
              <span>النوع</span><span>السؤال</span><span>الدرس · المصدر</span><span>المستوى</span><span>الحالة</span>
            </div>
            {filtered.map((q) => {
              const src = QUESTION_SOURCE_CONFIG[q.source];
              const lesson = lessonById[q.lessonId];
              return (
                <button key={q.id} type="button" role="listitem" onClick={() => onEdit(q)}
                  aria-current={selectedId === q.id ? 'true' : undefined}
                  className={cx('w-full text-start grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-center px-4 py-3 border-t border-line transition-colors',
                    selectedId === q.id ? 'bg-accent-wash' : 'hover:bg-hover', W('md:grid-cols-[7rem_minmax(0,1fr)_9rem_4rem_8rem]'))}>
                  <span className={cx('order-2 justify-self-end inline-flex items-center h-6 px-2 rounded-chip border border-line-strong t-caption text-fg w-fit', W('md:order-none md:justify-self-start'))}>
                    {QUESTION_TYPE_CONFIG[q.type]?.label || q.type}
                  </span>
                  <span className={cx('order-1 t-ui text-fg-strong line-clamp-2', W('md:order-none md:line-clamp-1'))}>{q.textAr || 'بلا نص'}</span>
                  <span className={cx('order-3 t-caption text-fg-muted truncate col-span-2', W('md:order-none md:col-span-1'))}>
                    {lesson ? lesson.title : 'بلا درس'}{src ? ` · ${src.label}${q.sourceYear ? ` ${q.sourceYear}` : ''}` : ''}
                    <span className={W('md:hidden')}> · {levelWord(q.difficulty)}</span>
                  </span>
                  <span className={cx('hidden t-caption text-fg-muted', W('md:block'))}>{levelWord(q.difficulty)}</span>
                  <span className={cx('hidden items-center gap-2', W('md:flex'))}>
                    <StatusBadge status={q.atlasStatus || 'draft'} />
                    {guide.on && <SurfaceDots question={q} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {panel}
    </div>
  );
}
