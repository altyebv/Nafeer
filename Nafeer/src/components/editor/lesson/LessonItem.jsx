'use client';
import { createContext, useContext, useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Pencil, Plus, StickyNote, TriangleAlert, Undo2 } from 'lucide-react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { VARIATION_CONFIG } from '@/components/editor/lesson/LinkVariationModal';
import { lessonHref } from '@/components/editor/layout/nav';
import { lessonReadiness, isAutoTitle } from '@/lib/lessonReadiness';
import { useGuide } from '@/components/editor/guide/useGuide';
import { Badge, Button, Menu, cx } from '@/components/ui';
import { BOARD_BY_ID, canHandBack, lessonState } from '@/lib/board';

// Who is looking, so a row can offer «تولَّ» or hand-back. Set by LessonsPage.
export const ViewerContext = createContext({ me: null, name: '' });

// ─── LessonItem ───────────────────────────────────────────────────────────────
// One full-width row per lesson (DS2 step 6, EdLessonsList): the title links to
// the editor, six readiness marks say what is done, what it holds is said in
// words, and the board state with who holds it (lib/board.js).

export default function LessonItem({ lesson, index, onAddVariation, isVariation, unitLabel }) {
  const { sections, blocks, questions, feedItems, updateLesson } = useDataStore(
    useShallow((s) => ({ sections: s.sections, blocks: s.blocks, questions: s.questions, feedItems: s.feedItems, updateLesson: s.updateLesson })),
  );

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(lesson.title);
  const inputRef = useRef(null);
  useEffect(() => { if (editingTitle) inputRef.current?.focus(); }, [editingTitle]);

  const { on: guide } = useGuide();
  const r = lessonReadiness(lesson, { sections, blocks, questions, feedItems }, { guide });
  const varCfg = lesson.variationType ? VARIATION_CONFIG[lesson.variationType] : null;
  const { me, name } = useContext(ViewerContext);
  const state = BOARD_BY_ID[lessonState(lesson, r.counts.sections > 0)];
  const mine = !!me && lesson.owner === me && !lesson.unclaimed;
  const holder = lesson.unclaimed ? null : mine ? 'عندك' : lesson.ownerName || null;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirmBack, setConfirmBack] = useState(false);

  // Claim, or give back: one request, then the row shows the new holder.
  const take = async (method, holding) => {
    setBusy(true); setProblem('');
    try {
      const res = await fetch(`/api/content/lessons/${lesson.id}/claim`, { method });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      updateLesson(lesson.id, holding
        ? { owner: me, ownerName: name, unclaimed: false }
        : { owner: null, ownerName: '', unclaimed: true });
    } catch (e) { setProblem(e.message || 'تعذّر الاتصال'); }
    setBusy(false);
  };
  const autoTitle = isAutoTitle(lesson.title);
  // Written, but not opened in this browser: what it holds is unknown here, so
  // say that rather than «فارغ».
  const unloaded = !!lesson.started && r.counts.sections === 0;

  const saveTitle = () => {
    if (titleDraft.trim()) updateLesson(lesson.id, { title: titleDraft.trim() });
    else setTitleDraft(lesson.title);
    setEditingTitle(false);
  };

  const menuItems = [
    (!me || mine) && { id: 'rename', label: 'أعد التسمية', icon: Pencil, onSelect: () => { setTitleDraft(lesson.title); setEditingTitle(true); } },
    !isVariation && onAddVariation && { id: 'variation', label: 'أضف تنويعاً', icon: Plus, onSelect: onAddVariation },
    canHandBack(lesson, me) && { id: 'handback', label: 'أعِده للمتاح', icon: Undo2, onSelect: () => setConfirmBack(true), disabled: busy },
  ].filter(Boolean);

  return (
    <>
    <div className={cx('group flex items-center gap-3 px-3 py-2.5 rounded-control hover:bg-hover transition-colors', isVariation && 'ms-6')}>
      {/* A variation sits under its lesson, marked ↳ instead of a number. */}
      <span className="w-6 shrink-0 t-caption tabular-nums text-fg-subtle text-center" aria-hidden={isVariation || undefined}>
        {isVariation ? '↳' : index + 1}
      </span>

      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="flex items-center gap-2 flex-wrap min-w-0">
          {editingTitle ? (
            <input ref={inputRef} value={titleDraft} aria-label="عنوان الدرس"
              onChange={(e) => setTitleDraft(e.target.value)} onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveTitle();
                if (e.key === 'Escape') { setTitleDraft(lesson.title); setEditingTitle(false); }
              }}
              className="flex-1 min-w-0 h-8 px-2 rounded-control bg-page border border-line-accent t-ui text-fg-strong focus:outline-none" />
          ) : (
            <Link href={lessonHref(lesson.id)} className="t-ui text-fg-strong hover:text-fg-accent truncate">
              {lesson.title}
            </Link>
          )}
          {autoTitle && !editingTitle && (
            <span className="inline-flex items-center gap-1 t-caption text-warn" title="عنوان تلقائي من المنهج">
              <TriangleAlert size={12} aria-hidden="true" /> عنوان تلقائي
            </span>
          )}
          {varCfg && <Badge size="sm" tone="special">{varCfg.label}</Badge>}
          <Badge size="sm" tone={state.tone}>{state.label}</Badge>
          {holder && <span className={cx('t-caption', mine ? 'text-fg-accent' : 'text-fg-muted')}>{holder}</span>}
        </span>
        {/* What is missing in words, then N/6 — replaces six 10px bars (UI pass U2). */}
        <span className="t-caption text-fg-subtle truncate"
          title={r.checks.map((c) => `${c.done ? '✓' : '·'} ${c.label}`).join('\n')}>
          {unitLabel ? `${unitLabel} · ` : ''}
          {unloaded ? 'فيه كتابة' : r.complete ? <span className="text-success">مكتمل</span>
            : r.counts.sections === 0 ? 'فارغ' : <>ينقصه: {r.missing.join('، ')}</>}
          {!unloaded && <> · <span dir="ltr" className="tabular-nums">{r.done}/{r.checks.length}</span></>}
          {' · '}{lesson.estimatedMinutes || 15} دقيقة
        </span>
        {problem && <span role="alert" className="t-caption text-danger">{problem}</span>}
      </div>

      {me && lesson.unclaimed && lesson.atlasStatus !== 'archived' && (
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => take('POST', true)}>تولَّ</Button>
      )}

      {lesson.notesCount > 0 && (
        <span className="hidden sm:inline-flex items-center gap-0.5 t-caption text-fg-subtle shrink-0" title={`${lesson.notesCount} ملاحظة`}>
          <StickyNote size={12} aria-hidden="true" />{lesson.notesCount}
        </span>
      )}

      {/* Actions in one ⋯ menu (UI pass U2) — they used to appear on hover only. */}
      {menuItems.length > 0 && <Menu size="sm" variant="ghost" label={`إجراءات ${lesson.title}`} items={menuItems} />}
    </div>
    {confirmBack && (
      <div role="alertdialog" aria-label="تعيد الدرس للمتاح؟"
        className="flex flex-wrap items-center gap-2 ms-9 me-3 mb-1 px-3 py-2 rounded-control bg-warn-surface border border-warn-border t-caption">
        <span className="flex-1 min-w-0 text-fg">تعيده للمتاح؟ يبقى ما كتبته فيه، ويصير لمن يتولّاه من الفريق.</span>
        <Button size="sm" variant="ghost" onClick={() => setConfirmBack(false)}>إلغاء</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setConfirmBack(false); take('DELETE', false); }}>أعده</Button>
      </div>
    )}
    </>
  );
}
