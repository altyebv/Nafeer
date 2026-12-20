'use client';
import { useState } from 'react';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragOverlay,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, ChevronLeft, GripVertical, Lightbulb, Plus, Trash2 } from 'lucide-react';

import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { LEARNING_TYPES, LEARNING_TYPE_CONFIG, SECTION_KIND_CONFIG, BLOCK_TYPE_CONFIG } from '@/shared/constants';
import { Badge, Menu, cx } from '@/components/ui';
import { useGuide } from '@/components/editor/guide/useGuide';
import { blockTag } from '@/lib/basheerRules';
import { useAssistantStore } from '@/store/assistantStore';
import { useAddDrafts, useDrafts } from '@/components/editor/assistant/useAssistant';
import { BlockGhost, SectionGhost } from '@/components/editor/assistant/Drafts';
import { REPLY_BLOCK_TYPES } from '@/lib/assistant/buildPrompt';
import BlockEditor    from '@/components/editor/blocks/BlockEditor';
import AddBlockMenu   from '@/components/editor/blocks/AddBlockMenu';
import ConceptLinker  from '@/components/editor/shared/ConceptLinker';
import { useUndoStore } from '@/store/undoStore';
import { ConflictCard, UnsavedBar, UnsavedDot, useConflict } from '@/components/editor/lesson/SyncMarks';
import CheckpointEditor from '@/components/editor/blocks/CheckpointEditor';
import { unplacedCheckpoints } from '@/lib/checkpoints';
import { useBlockFocus } from '@/store/blockFocusStore';
import { useAtlasSync } from '@/hooks/useAtlasSync';

// ─── SectionEditor ────────────────────────────────────────────────────────────
// DS2 step 4 (canvas board EdContentTab). The header says what the section is
// in words — its role (shown to the student above the title), its purpose
// (فهم / حفظ, which decides the lab and the feed), its part — instead of
// three unlabelled emoji toggles. Blocks are added from one grouped menu,
// opened by the button under the last block or by typing "/" in an empty
// text block.

// The leading edge carries the purpose, in theme-aware status colours.
const PURPOSE_EDGE = {
  UNDERSTANDING: 'border-s-info',
  MEMORIZATION:  'border-s-special',
  HYBRID:        'border-s-accent',
};

const PURPOSE_ITEMS = Object.keys(LEARNING_TYPES).map((key) => ({
  id: key, label: LEARNING_TYPE_CONFIG[key].label, hint: LEARNING_TYPE_CONFIG[key].hint,
}));

// ─── SortableBlockItem ────────────────────────────────────────────────────────
function SortableBlockItem({ block, index, count, subjectId, lessonId, unitId, sectionId, onMove, onDuplicate, tag, onAssist }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const conflict = useConflict(lessonId, block.id);

  const style = {
    transform:  CSS.Transform.toString(transform),
    transition,
    opacity:    isDragging ? 0.35 : 1,
    position:   'relative',
    zIndex:     isDragging ? 0 : 'auto',
  };

  // data-sync-id lets the header's "go to conflict" and the outline scroll here.
  return (
    <div ref={setNodeRef} style={style} data-sync-id={block.id} data-block-type={block.type} className="space-y-2">
      {conflict && <ConflictCard conflict={conflict} />}
      {tag && <p className="w-fit ms-auto px-2 py-0.5 rounded-chip bg-warn-surface border border-warn-border t-caption text-warn">{tag}</p>}
      <div className={cx('relative rounded-card', conflict && 'ring-1 ring-warn-border')}>
        <UnsavedBar show={!!block._dirty && !conflict} />
        <BlockEditor
          block={block}
          subjectId={subjectId}
          dragHandleProps={{ ...attributes, ...listeners }}
          lessonId={lessonId}
          unitId={unitId}
          sectionId={sectionId}
          canMoveUp={index > 0}
          canMoveDown={index < count - 1}
          onMove={onMove}
          onDuplicate={onDuplicate}
          onAssist={onAssist}
        />
      </div>
    </div>
  );
}

export default function SectionEditor({ section, index = 0, maxPart = 0, subjectId, lessonId, unitId, isLast = false }) {
  const { blocks, concepts, questions, updateSection, addBlock, updateBlock, reorderBlocks, deleteQuestion } = useDataStore(
    useShallow((s) => ({
      blocks: s.blocks, concepts: s.concepts, questions: s.questions, updateSection: s.updateSection,
      addBlock: s.addBlock, updateBlock: s.updateBlock, reorderBlocks: s.reorderBlocks, deleteQuestion: s.deleteQuestion,
    })),
  );
  const { deleteQuestion: deleteQuestionRemote } = useAtlasSync();
  const pendingQuestionIds = useUndoStore(useShallow((s) => s.pending.map((p) => p.questionId).filter(Boolean)));
  const conflict = useConflict(lessonId, section.id);
  const guide = useGuide();
  // What a chat's reply brought for this section: a block, or the blocks of an
  // empty one. A block with no place recorded lands in the lesson's last section.
  const openAssistant = useAssistantStore((s) => s.openPanel);
  const { addBlock: addDraftBlock, addSection: addDraftSection, remove: removeDrafts } = useAddDrafts(lessonId, subjectId);
  const blockDrafts = useDrafts(lessonId, 'block').filter((d) => (d.target.sectionId ? d.target.sectionId === section.id : isLast));
  const fillDrafts = useDrafts(lessonId, 'section').filter((d) => d.target.sectionId === section.id);
  const assist = (target) => openAssistant(lessonId, 'block', { sectionId: section.id, ...target });

  const [isEditingTitle, setIsEditingTitle] = useState(!section.title || /^قسم \d+$/.test(section.title.trim()));
  // null · { mode: 'append' } · { mode: 'replace', blockId } — "/" in an empty text block
  const [menu, setMenu] = useState(null);
  const [showConceptLinker, setShowConceptLinker] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState(null);

  const sectionBlocks = blocks.filter((b) => b.sectionId === section.id).sort((a, b) => a.order - b.order);
  // Checkpoints no block places (restored, or made in the quiz bank): the app
  // asks them after the last block, so that is where they are shown.
  const unplaced = unplacedCheckpoints(sectionBlocks, questions, section.id)
    .filter((q) => !pendingQuestionIds.includes(q.id));
  const placeCheckpoint = (q) => addBlock({ sectionId: section.id, type: 'QUESTION', content: q.id, conceptRef: null });
  const removeCheckpoint = (q) => { deleteQuestion(q.id); deleteQuestionRemote(q.id); };
  const linkedConcepts = concepts.filter((c) => section.conceptIds?.includes(c.id));
  const purpose = section.learningType || 'UNDERSTANDING';
  const kind = section.kind || 'GENERAL';
  const partIndex = section.partIndex ?? 0;

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  // Gone at once with its blocks, back with «تراجع» for a few seconds.
  const handleDelete = () => {
    useUndoStore.getState().deleteSection(section, `القسم «${section.title}»`);
  };

  const pickType = (type) => {
    if (type === 'ASSISTANT') { setMenu(null); assist({}); return; }
    if (menu?.mode === 'replace') {
      updateBlock(menu.blockId, { type, metadata: BLOCK_TYPE_CONFIG[type]?.defaultMeta ?? null });
    } else {
      // A new block opens for editing, closing whichever was open.
      const id = `block_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      addBlock({ id, sectionId: section.id, type, content: '', conceptRef: null });
      useBlockFocus.getState().open(id);
    }
    setMenu(null);
  };

  // "/" typed into an empty text block opens the menu to replace that block.
  const onBodyKeyDown = (e) => {
    if (e.key !== '/' || e.target.tagName !== 'TEXTAREA' || e.target.value !== '') return;
    const host = e.target.closest('[data-sync-id]');
    if (!host || host.dataset.blockType !== 'TEXT') return;
    e.preventDefault();
    setMenu({ mode: 'replace', blockId: host.dataset.syncId });
  };

  const moveBlock = (id, delta) => {
    const ids = sectionBlocks.map((b) => b.id);
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    reorderBlocks(section.id, arrayMove(ids, from, to));
  };

  const duplicateBlock = (block) => {
    const id = `block_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    addBlock({ id, sectionId: section.id, type: block.type, content: block.content, caption: block.caption ?? null, conceptRef: block.conceptRef ?? null, metadata: block.metadata ?? null });
    const ids = sectionBlocks.map((b) => b.id);
    ids.splice(ids.indexOf(block.id) + 1, 0, id);
    reorderBlocks(section.id, ids);
  };

  const setPartIndex = (delta) => {
    const next = Math.max(0, Math.min(maxPart + 1, partIndex + delta));
    updateSection(section.id, { partIndex: next });
  };

  const handleDragEnd = ({ active, over }) => {
    setActiveBlockId(null);
    if (!over || active.id === over.id) return;
    const ids = sectionBlocks.map((b) => b.id);
    const oldIdx = ids.indexOf(active.id);
    const newIdx = ids.indexOf(over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    reorderBlocks(section.id, arrayMove(ids, oldIdx, newIdx));
  };

  const activeBlock = activeBlockId ? sectionBlocks.find((b) => b.id === activeBlockId) : null;
  const Chevron = collapsed ? ChevronLeft : ChevronDown;
  const titleId = `section-title-${section.id}`;

  return (
    <section
      data-sync-id={section.id}
      aria-labelledby={titleId}
      // With the guide on the purpose is not shown (the app does not read it),
      // and the ⋯ menu must be free to drop outside the card.
      className={cx('bg-raised rounded-card border scroll-mt-40', !guide.on && cx('border-s-4 overflow-hidden', PURPOSE_EDGE[purpose]), conflict ? 'border-warn-border' : 'border-line')}
    >
      {/* ── Header: what this section is ─────────────────────────────────── */}
      {/* One row (UI pass U1): title, then purpose and role as chips — they
          used to fill a second row of labelled controls. Wraps on a phone. */}
      <div className={cx('px-4 py-2.5 bg-sunken border-b border-line', guide.on && 'rounded-t-card')}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <GripVertical size={16} className="hidden sm:block shrink-0 text-fg-subtle cursor-grab" aria-hidden="true" />
          <button type="button" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}
            aria-label={collapsed ? 'افتح القسم' : 'طيّ القسم'}
            className="w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-control text-fg-muted hover:bg-hover touch-target">
            <Chevron size={16} />
          </button>

          <span className="t-caption text-fg-subtle tabular-nums shrink-0" aria-hidden="true">{index + 1}</span>
          <div className="flex-1 min-w-[10rem] flex flex-col">
            {isEditingTitle ? (
              <input
                id={titleId}
                type="text"
                value={section.title}
                placeholder="عنوان القسم كما يراه الطالب"
                aria-label="عنوان القسم"
                onChange={(e) => updateSection(section.id, { title: e.target.value })}
                onBlur={() => setIsEditingTitle(false)}
                onKeyDown={(e) => e.key === 'Enter' && setIsEditingTitle(false)}
                className="h-9 px-2 -mx-2 rounded-control bg-page border border-line-accent t-title text-fg-strong focus:outline-none"
                autoFocus
              />
            ) : (
              <button id={titleId} type="button" onClick={() => setIsEditingTitle(true)} title="انقر لتعديل العنوان"
                className="text-start t-title text-fg-strong hover:text-fg-accent truncate touch-target">
                {section.title}
              </button>
            )}
          </div>

          {!guide.on && (
            <select value={purpose} aria-label="غرض القسم" title="غرض القسم"
              onChange={(e) => updateSection(section.id, { learningType: e.target.value })}
              className="h-8 px-2.5 rounded-chip bg-page border border-line-strong t-caption text-fg hover:border-line-accent cursor-pointer touch-target">
              {PURPOSE_ITEMS.map((it) => <option key={it.id} value={it.id}>{it.label}</option>)}
            </select>
          )}
          <select value={kind} aria-label="دور القسم" title="يظهر للطالب فوق عنوان القسم"
            onChange={(e) => updateSection(section.id, { kind: e.target.value })}
            className="h-8 px-2.5 rounded-chip bg-page border border-line-strong t-caption text-fg hover:border-line-accent cursor-pointer touch-target">
            {Object.entries(SECTION_KIND_CONFIG).map(([key, cfg]) => (
              <option key={key} value={key}>{key === 'GENERAL' ? 'بلا دور' : cfg.label}</option>
            ))}
          </select>
          {guide.on && (
            <span data-sync-id={`concept:${section.id}`} className="inline-flex scroll-mt-40">
              <button type="button" data-guide-focus aria-expanded={showConceptLinker && !collapsed}
                title={linkedConcepts.map((c) => c.titleAr).join('، ') || guide.why('section.conceptIds')}
                onClick={() => { setShowConceptLinker(collapsed || !showConceptLinker); setCollapsed(false); }}
                className={cx('h-8 px-2.5 inline-flex items-center gap-1.5 rounded-chip border t-caption touch-target',
                  linkedConcepts.length ? 'border-success-border text-success' : 'border-dashed border-warn text-warn')}>
                {linkedConcepts.length ? (
                  <>
                    <Lightbulb size={12} aria-hidden="true" />
                    <span className="max-w-40 truncate">{linkedConcepts[0].titleAr}</span>
                    {linkedConcepts.length > 1 && <span dir="ltr">+{linkedConcepts.length - 1}</span>}
                  </>
                ) : '+ ماذا يشرح؟'}
              </button>
            </span>
          )}
            {maxPart > 0 && !collapsed && (
              <span className="flex items-center gap-1">
                <span className="t-caption text-fg-muted">الجزء</span>
                <button type="button" onClick={() => setPartIndex(-1)} disabled={partIndex === 0} aria-label="انقل للجزء السابق"
                  className="w-7 h-7 rounded-control text-fg-muted hover:bg-hover disabled:opacity-30 touch-target">‹</button>
                <span className="t-label tabular-nums text-fg w-4 text-center">{partIndex + 1}</span>
                <button type="button" onClick={() => setPartIndex(1)} aria-label="انقل للجزء التالي"
                  className="w-7 h-7 rounded-control text-fg-muted hover:bg-hover touch-target">›</button>
              </span>
            )}
          <UnsavedDot show={!!section._dirty && !conflict} />
          <span className="hidden sm:inline t-caption text-fg-subtle tabular-nums shrink-0">
            {sectionBlocks.length ? `${sectionBlocks.length} عناصر` : 'فارغ'}
          </span>
          {guide.on && (
            <Menu size="sm" variant="ghost" label="غرض القسم" items={PURPOSE_ITEMS.map((it) => ({
              id: it.id, label: `${it.id === purpose ? '✓ ' : ''}الغرض: ${it.label}`,
              onSelect: () => updateSection(section.id, { learningType: it.id }),
            }))} />
          )}
          <button type="button" onClick={handleDelete} aria-label={`حذف القسم «${section.title}»`} title="حذف القسم (يمكن التراجع)"
            className="w-8 h-8 inline-flex items-center justify-center rounded-control text-fg-muted hover:text-danger hover:bg-hover touch-target"><Trash2 size={15} /></button>
        </div>
      </div>

      {conflict && <div className="px-4 pt-3"><ConflictCard conflict={conflict} /></div>}

      {/* ── Body ─────────────────────────────────────────────────────────── */}
      {!collapsed && (
        <div className="p-4 space-y-3" onKeyDown={onBodyKeyDown}>
          {!guide.on && (
            <div className="flex items-center gap-2 flex-wrap">
              {linkedConcepts.map((c) => (
                <Badge key={c.id} tone="accent" size="sm" icon={Lightbulb}>{c.titleAr}</Badge>
              ))}
              <button type="button" onClick={() => setShowConceptLinker(!showConceptLinker)}
                className="t-caption text-fg-muted hover:text-fg-accent touch-target">
                {showConceptLinker ? 'إغلاق' : linkedConcepts.length ? '+ مفهوم آخر' : '+ ربط مفهوم'}
              </button>
            </div>
          )}
          {showConceptLinker && (
            <>
              <ConceptLinker sectionId={section.id} linkedConceptIds={section.conceptIds || []} />
              {guide.on && <p className="t-caption text-fg-muted">{guide.explain('section.conceptIds')}</p>}
            </>
          )}

          {sectionBlocks.length === 0 && !menu && (
            <div className="flex flex-col gap-3 p-4 rounded-card border border-dashed border-line-strong">
              <span className="t-label text-fg-muted">ابدأ القسم بفقرة تشرح الفكرة، ثم أضف صورة أو مثالاً.</span>
              <span className="flex gap-2">
                <button type="button" onClick={() => pickType('TEXT')}
                  className="h-8 px-3 rounded-control bg-accent text-fg-on-accent t-label font-semibold touch-target">+ فقرة</button>
                <button type="button" data-add-block onClick={() => setMenu({ mode: 'append' })}
                  className="h-8 px-3 rounded-control border border-line-strong text-fg t-label hover:bg-hover touch-target">عنصر آخر…</button>
                {guide.on && (
                  <button type="button" onClick={() => openAssistant(lessonId, 'section', { sectionId: section.id })}
                    className="h-8 px-2 t-label text-fg-accent hover:underline touch-target">أو اكتبه مع مساعدك</button>
                )}
              </span>
            </div>
          )}

          <DndContext sensors={sensors} collisionDetection={closestCenter}
            onDragStart={({ active }) => setActiveBlockId(active.id)} onDragEnd={handleDragEnd} onDragCancel={() => setActiveBlockId(null)}>
            <SortableContext items={sectionBlocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {sectionBlocks.map((block, i) => (
                  <SortableBlockItem key={block.id}
                    onAssist={guide.on && REPLY_BLOCK_TYPES.includes(block.type) ? () => assist({ blockId: block.id }) : undefined}
                    tag={guide.on ? blockTag(block, questions, section.id) : null} block={block} index={i} count={sectionBlocks.length}
                    subjectId={subjectId} lessonId={lessonId} unitId={unitId} sectionId={section.id}
                    onMove={(delta) => moveBlock(block.id, delta)} onDuplicate={() => duplicateBlock(block)} />
                ))}
              </div>
            </SortableContext>
            <DragOverlay dropAnimation={{ duration: 180, easing: 'ease' }}>
              {activeBlock && (
                <div className="opacity-90 shadow-overlay rounded-card ring-1 ring-line-accent pointer-events-none">
                  <BlockEditor block={activeBlock} subjectId={subjectId} dragHandleProps={{}} overlay
                    lessonId={lessonId} unitId={unitId} sectionId={section.id} />
                </div>
              )}
            </DragOverlay>
          </DndContext>

          {guide.on && blockDrafts.map((d) => (
            <BlockGhost key={d.id} draft={d} onAdd={() => addDraftBlock(d, section.id)}
              onEdit={() => addDraftBlock(d, section.id, { edit: true })} onRemove={() => removeDrafts([d.id])} />
          ))}
          {guide.on && fillDrafts.map((d) => (
            <SectionGhost key={d.id} draft={d} onAdd={() => addDraftSection(d)} onRemove={() => removeDrafts([d.id])} />
          ))}

          {unplaced.map((q) => (
            <div key={q.id} data-sync-id={q.id}>
              <CheckpointEditor question={q} placed={false} sectionId={section.id} editKey={`q:${q.id}`}
                lessonId={lessonId} unitId={unitId} subjectId={subjectId}
                onPlace={() => placeCheckpoint(q)} onRemove={() => removeCheckpoint(q)} />
            </div>
          ))}

          {menu ? (
            <AddBlockMenu onSelect={pickType} onClose={() => setMenu(null)} assistant={guide.on && menu.mode !== 'replace'}
              title={menu.mode === 'replace' ? 'حوّل الفقرة الفارغة إلى…' : 'إضافة عنصر'} />
          ) : sectionBlocks.length > 0 && (
            <div className="flex items-center gap-3">
              <button type="button" data-add-block onClick={() => setMenu({ mode: 'append' })}
                className="inline-flex items-center gap-1.5 h-9 px-3 touch-target rounded-control border border-dashed border-line-strong text-fg-muted hover:text-fg-accent hover:border-line-accent t-label">
                <Plus size={14} /> إضافة عنصر
              </button>
              <span className="t-caption text-fg-subtle hidden sm:inline">أو اكتب <kbd className="px-1 rounded-chip border border-line t-caption">/</kbd> في فقرة فارغة</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
