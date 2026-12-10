'use client';
import { ChevronDown, ChevronLeft, Pencil, X } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { useDataStore }    from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import LessonItem          from '@/components/editor/lesson/LessonItem';
import AddVariationModal   from '@/components/editor/lesson/AddVariationModal';
import { IconButton, cx } from '@/components/ui';

const ARABIC_ORDINALS = ['الأولى','الثانية','الثالثة','الرابعة','الخامسة',
                         'السادسة','السابعة','الثامنة','التاسعة','العاشرة'];

// ─── UnitCard ─────────────────────────────────────────────────────────────────
// UI pass U2 (canvas «Lessons list · proposed»):
//   • one-row header on the design tokens: number, title, «الوحدة الأولى»,
//     a small progress bar with «2 جاهز من 7», and «4 مخفية» while filtering
//   • lessons in one column in the unit's order, variations under their lesson
//   • a filter hides rows; the unit stays (shows = null when not filtering)
//
// info: lessonReadiness per lesson id, computed once by LessonsPage.
export default function UnitCard({ unit, index, info = {}, shows = null }) {
  const { lessons, updateUnit, addLesson } = useDataStore(
    useShallow((s) => ({ lessons: s.lessons, updateUnit: s.updateUnit, addLesson: s.addLesson })),
  );

  const [expanded,      setExpanded]      = useState(true);
  const [editingTitle,  setEditingTitle]  = useState(false);
  const [titleDraft,    setTitleDraft]    = useState(unit.title);
  const [addingLesson,  setAddingLesson]  = useState(false);
  const [newTitle,      setNewTitle]      = useState('');
  // The parent lesson a variation is being created for.
  const [variationTarget, setVariationTarget] = useState(null);
  const addInputRef   = useRef(null);
  const titleInputRef = useRef(null);

  useEffect(() => { if (addingLesson)  addInputRef.current?.focus();   }, [addingLesson]);
  useEffect(() => { if (editingTitle)  titleInputRef.current?.focus(); }, [editingTitle]);

  const unitLessons = lessons
    .filter((l) => l.unitId === unit.id)
    .sort((a, b) => a.order - b.order);
  const total  = unitLessons.length;
  const ready  = unitLessons.filter((l) => info[l.id]?.done === 6).length;
  const pct    = total ? (ready / total) * 100 : 0;
  const visible = (l) => !shows || shows(l);
  const hidden = shows ? unitLessons.filter((l) => !shows(l)).length : 0;

  const saveTitle = () => {
    if (titleDraft.trim()) updateUnit(unit.id, { title: titleDraft.trim() });
    else setTitleDraft(unit.title);
    setEditingTitle(false);
  };

  const confirmAddLesson = () => {
    if (!newTitle.trim()) { setAddingLesson(false); return; }
    addLesson({ unitId: unit.id, title: newTitle.trim() });
    setNewTitle('');
    setAddingLesson(false);
  };

  const ordinal = ARABIC_ORDINALS[index] || `${index + 1}`;
  const Chevron = expanded ? ChevronDown : ChevronLeft;
  const bodyId  = `unit-body-${unit.id}`;

  // Main lessons in order, each followed by its variations. A variation whose
  // lesson is filtered out still shows, marked ↳, where its lesson would be.
  const rows = unitLessons.filter((l) => !l.parentLesson).flatMap((main) => {
    const kids = unitLessons.filter((l) => l.parentLesson === main.id && visible(l));
    return [...(visible(main) ? [{ lesson: main }] : []), ...kids.map((k) => ({ lesson: k, variation: true }))];
  });

  return (
    <section aria-labelledby={`unit-title-${unit.id}`} className="rounded-card border border-line bg-raised overflow-hidden">
      {/* ── Header: one row ───────────────────────────────────────────────── */}
      <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3', expanded && 'border-b border-line')}>
        <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} aria-controls={bodyId}
          aria-label={`${expanded ? 'طي' : 'توسيع'} ${unit.title}`}
          className="w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-control text-fg-muted hover:bg-hover touch-target">
          <Chevron size={16} />
        </button>
        <span className="t-label tabular-nums text-fg-subtle shrink-0" aria-hidden="true">{index + 1}</span>

        <div className="flex-1 min-w-[12rem] flex items-baseline gap-2">
          {editingTitle ? (
            <input
              ref={titleInputRef}
              value={titleDraft}
              aria-label="اسم الوحدة"
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter')  { e.preventDefault(); saveTitle(); }
                if (e.key === 'Escape') { setTitleDraft(unit.title); setEditingTitle(false); }
              }}
              className="flex-1 min-w-0 h-8 px-2 rounded-control bg-page border border-line-accent t-title text-fg-strong focus:outline-none"
            />
          ) : (
            <h2 id={`unit-title-${unit.id}`} className="t-title text-fg-strong truncate">{unit.title}</h2>
          )}
          <span className="t-caption text-fg-subtle shrink-0">الوحدة {ordinal}</span>
          {unit.bookTitle && <span className="t-caption text-fg-accent shrink-0">{unit.bookTitle}</span>}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="w-20 h-1.5 rounded-chip bg-hover overflow-hidden" aria-hidden="true">
            <span className="block h-full bg-success" style={{ width: `${pct}%` }} />
          </span>
          <span className={cx('t-caption tabular-nums', total && ready === total ? 'text-success' : 'text-fg-muted')}>
            {ready} جاهز من {total}
          </span>
          {hidden > 0 && <span className="t-caption text-fg-subtle">{hidden} مخفية</span>}
          {!editingTitle && (
            <IconButton icon={Pencil} size="sm" label={`أعد تسمية ${unit.title}`}
              onClick={() => { setTitleDraft(unit.title); setEditingTitle(true); }} />
          )}
        </div>
      </div>

      {/* ── Lessons: one column ───────────────────────────────────────────── */}
      {expanded && (
        <div id={bodyId} className="p-2">
          {total === 0 ? (
            <button type="button" onClick={() => setAddingLesson(true)}
              className="w-full py-8 rounded-control border border-dashed border-line-strong t-label text-fg-muted hover:text-fg-accent hover:border-line-accent">
              لا توجد دروس بعد — أضف أول درس
            </button>
          ) : rows.length === 0 ? (
            <p className="px-3 py-2 t-caption text-fg-subtle">كل دروس هذه الوحدة مخفية بالتصفية.</p>
          ) : (
            <div className="flex flex-col">
              {rows.map(({ lesson, variation }, i) => {
                const prev = rows[i - 1]?.lesson;
                const showGroup = !variation && lesson.groupId && lesson.groupId !== prev?.groupId;
                return (
                  <div key={lesson.id}>
                    {showGroup && <LessonGroupSubHeader title={lesson.groupTitle || lesson.groupId} />}
                    <LessonItem
                      lesson={lesson}
                      index={unitLessons.findIndex((l) => l.id === lesson.id)}
                      isVariation={variation}
                      onAddVariation={variation ? undefined : () => setVariationTarget(lesson)}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Add lesson — not while filtering, where a new row could not show. */}
          {!shows && (addingLesson ? (
            <div className="flex gap-2 mt-2 pt-2 border-t border-line">
              <input
                ref={addInputRef}
                value={newTitle}
                aria-label="عنوان الدرس الجديد"
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter')  confirmAddLesson();
                  if (e.key === 'Escape') setAddingLesson(false);
                }}
                placeholder="عنوان الدرس… ثم Enter"
                className="flex-1 h-9 px-3 rounded-control bg-page border border-line-strong t-ui text-fg focus:outline-none focus:border-line-accent"
              />
              <button type="button" onClick={confirmAddLesson}
                className="h-9 px-3 rounded-control border border-line-accent t-label text-fg-accent hover:bg-hover">
                إضافة
              </button>
              <IconButton icon={X} size="sm" label="إلغاء" onClick={() => setAddingLesson(false)} />
            </div>
          ) : total > 0 && (
            <button type="button" onClick={() => setAddingLesson(true)}
              className="w-full mt-1 h-9 rounded-control t-caption text-fg-muted hover:text-fg-accent hover:bg-hover">
              + إضافة درس
            </button>
          ))}
        </div>
      )}

      {variationTarget && (
        <AddVariationModal
          parentLesson={variationTarget}
          unitId={unit.id}
          onCreated={() => {/* lesson lands in store — list re-renders automatically */}}
          onClose={() => setVariationTarget(null)}
        />
      )}
    </section>
  );
}

// ─── LessonGroupSubHeader ─────────────────────────────────────────────────────
// Rendered inside a unit when consecutive lessons share a groupId.
function LessonGroupSubHeader({ title }) {
  return (
    <div className="flex items-center gap-2 px-3 pt-3 pb-1">
      <span className="t-caption font-semibold text-fg-muted">{title}</span>
      <span className="flex-1 h-px bg-line" aria-hidden="true" />
    </div>
  );
}
