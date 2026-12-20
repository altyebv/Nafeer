'use client';
import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button, IconButton, cx } from '@/components/ui';
import { useAssistantStore } from '@/store/assistantStore';
import { useDataStore } from '@/store/dataStore';
import { SurfaceDots } from '@/components/editor/guide/WhereItAppears';
import { BlockPreview } from '@/components/editor/blocks/BlockEditor';
import {
  BLOCK_TYPE_CONFIG, COGNITIVE_LEVEL_CONFIG, FEED_ITEM_TYPE_CONFIG, QUESTION_TYPE_CONFIG, SECTION_KIND_CONFIG,
} from '@/shared/constants';

// ─── Drafts, where they will live ─────────────────────────────────────────────
// What a chat's reply brought, shown in the list or section it belongs to, each
// with add, edit and dismiss. Nothing here is saved until added.

const MARK = {
  ready: { sign: '✓', label: 'جاهز', cls: 'bg-success-surface text-success' },
  fix: { sign: '!', label: 'يحتاج تعديل', cls: 'bg-warn-surface text-warn' },
  no: { sign: '✕', label: 'لن يُضاف', cls: 'bg-danger-surface text-danger' },
};
const chip = 'shrink-0 h-6 px-2 inline-flex items-center rounded-chip border t-caption';

const NONE = [];

function Skipped({ lessonId, place }) {
  const skipped = useAssistantStore((s) => s.skipped[lessonId]?.[place]) || NONE;
  if (!skipped.length) return null;
  return (
    <div className="flex items-start gap-2 px-3 py-2 border-t border-line t-caption text-fg-muted">
      <span className="flex-1">لم يكتبه المساعد ({skipped.length}): {skipped.join(' · ')}</span>
      <button type="button" className="text-fg-subtle hover:text-fg" onClick={() => useAssistantStore.getState().clearSkipped(lessonId, place)}>إخفاء</button>
    </div>
  );
}

/** A list of draft rows: the count, «أضف الجاهزة», «تجاهل الكل», then a row each. */
function DraftList({ lessonId, place, drafts, onAdd, onEdit, onRemove, selectedId, onSelect, typeName, textOf, detail }) {
  const [openId, setOpenId] = useState(null);
  const count = (status) => drafts.filter((d) => d.status === status).length;
  const ready = drafts.filter((d) => d.status === 'ready');
  const hasSkipped = useAssistantStore((s) => !!s.skipped[lessonId]?.[place]?.length);
  if (!drafts.length && !hasSkipped) return null;

  return (
    <div role="group" aria-label="مسودات من مساعدك" className="rounded-card border border-dashed border-line-accent overflow-hidden">
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="t-label font-semibold text-fg-strong">من مساعدك · {drafts.length}</span>
          <span className="t-caption text-fg-muted flex-1">
            {[count('ready') && `${count('ready')} جاهزة`, count('fix') && `${count('fix')} تحتاج تعديلاً`, count('no') && `${count('no')} لن تُضاف`].filter(Boolean).join(' · ')}
          </span>
          {ready.length > 0 && <Button size="sm" variant="primary" onClick={async () => { for (const d of ready) await onAdd(d); }}>أضف الجاهزة</Button>}
          <Button size="sm" variant="ghost" onClick={() => onRemove(drafts.map((d) => d.id))}>تجاهل الكل</Button>
        </div>
      )}
      <ul>
        {drafts.map((d) => {
          const mark = MARK[d.status];
          const open = openId === d.id;
          return (
            <li key={d.id} className={cx('border-t border-line', (open || selectedId === d.id) && 'bg-accent-wash')}>
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span role="img" aria-label={mark.label} className={cx('w-5 h-5 shrink-0 inline-flex items-center justify-center rounded-full t-caption font-bold', mark.cls)}>{mark.sign}</span>
                <span className={cx(chip, 'border-line-strong text-fg-muted')}>{typeName(d)}</span>
                <button type="button" aria-expanded={open} onClick={() => { setOpenId(open ? null : d.id); onSelect?.(d.id); }}
                  className="flex-[1_1_12rem] min-w-0 truncate text-start t-ui text-fg">{textOf(d) || 'بلا نص'}</button>
                {d.newConcepts?.map((name) => <span key={name} className={cx(chip, 'border-dashed border-line-accent text-fg-accent')}>{name} · جديد</span>)}
                {(d.issue || d.note) && <span className={cx('t-caption', d.status === 'no' ? 'text-danger' : 'text-warn')}>{d.issue || d.note}</span>}
                <span className="flex gap-0.5">
                  {d.status === 'ready' && <IconButton icon={Check} size="sm" label="أضف" onClick={() => onAdd(d)} />}
                  {d.status !== 'no' && <IconButton icon={Pencil} size="sm" label="عدّل" onClick={() => onEdit(d)} />}
                  <IconButton icon={X} size="sm" label="تجاهل" onClick={() => onRemove([d.id])} />
                </span>
              </div>
              {open && <div className="px-3 pb-3 ps-10 flex flex-col gap-1.5">{detail(d)}</div>}
            </li>
          );
        })}
      </ul>
      <Skipped lessonId={lessonId} place={place} />
    </div>
  );
}

const truthWord = (v) => (v === 'true' ? 'صح' : v === 'false' ? 'خطأ' : '—');

export function QuestionDrafts(props) {
  const concepts = useDataStore((s) => s.concepts);
  const detail = ({ data: q, conceptIds }) => (
    <>
      {q.type === 'MCQ' && q.options?.map((o, i) => (
        <span key={o} className={cx('t-label', o === q.correctAnswer ? 'text-success' : 'text-fg-muted')}>
          {o === q.correctAnswer ? '✓ ' : '· '}{o}{q.optionNotes?.[i] && <span className="t-caption text-fg-subtle"> — {q.optionNotes[i]}</span>}
        </span>
      ))}
      {q.type === 'TRUE_FALSE' && <span className="t-label text-success">{truthWord(q.correctAnswer)}</span>}
      {q.type === 'ORDER' && <ol className="list-decimal ps-5 t-label text-fg-muted">{q.options.map((o) => <li key={o}>{o}</li>)}</ol>}
      {q.type === 'MATCH' && q.options.map((p, i) => <span key={i} className="t-label text-fg-muted">{p.right} ↔ {p.left}</span>)}
      {q.type === 'FILL_BLANK' && <span className="t-label text-fg-muted">{q.options?.map((w) => (w === q.correctAnswer ? `✓ ${w}` : w)).join(' · ')}</span>}
      {q.explanation && <span className="t-caption text-fg-muted">الشرح: {q.explanation}</span>}
      <span className="flex flex-wrap items-center gap-1.5">
        {concepts.filter((c) => conceptIds.includes(c.id)).map((c) => <span key={c.id} className={cx(chip, 'border-success-border text-success')}>{c.titleAr}</span>)}
        <span className={cx(chip, 'border-line-strong text-fg-muted')}>{COGNITIVE_LEVEL_CONFIG[q.cognitiveLevel]?.label}</span>
        <SurfaceDots question={q} />
      </span>
    </>
  );
  return <DraftList {...props} place="questions" typeName={(d) => QUESTION_TYPE_CONFIG[d.data.type]?.label || d.data.type} textOf={(d) => d.data.textAr} detail={detail} />;
}

export function CardDrafts(props) {
  const concepts = useDataStore((s) => s.concepts);
  const detail = ({ data: c }) => (
    <>
      <span className="t-label text-fg whitespace-pre-wrap">{c.contentAr}</span>
      {c.back && <span className="t-label text-fg-muted">الظهر: {c.back}</span>}
      {c.interactionType === 'SWIPE_TF' && <span className="t-label text-success">{truthWord(c.correctAnswer)}</span>}
      {c.interactionType === 'MCQ' && <span className="t-label text-fg-muted whitespace-pre-wrap">{c.options}{`\n✓ ${c.correctAnswer}`}</span>}
      {c.explanation && <span className="t-caption text-fg-muted">التفسير: {c.explanation}</span>}
      <span className="t-caption text-fg-subtle">◆ {concepts.find((x) => x.id === c.conceptId)?.titleAr || 'بلا مفهوم'}</span>
    </>
  );
  return <DraftList {...props} place="feed" typeName={(d) => FEED_ITEM_TYPE_CONFIG[d.data.type]?.label || d.data.type} textOf={(d) => d.data.contentAr} detail={detail} />;
}

// The lesson as the app draws it, so a draft is judged as the student sees it.
const Preview = ({ block }) => (
  <div className="bsh" style={{ background: 'var(--b-paper)', borderRadius: 10, overflow: 'hidden' }}><BlockPreview block={block} /></div>
);

function Ghost({ draft, title, onAdd, onEdit, onRemove, children }) {
  return (
    <div role="group" aria-label={`مسودة: ${title}`} className="flex flex-col gap-2 p-3 rounded-card border border-dashed border-line-accent">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx(chip, 'border-line-strong text-fg-muted')}>{title}</span>
        <span className="t-caption text-fg-muted flex-1">مسودة من مساعدك</span>
        {(draft.issue || draft.note) && <span className={cx('t-caption', draft.status === 'no' ? 'text-danger' : 'text-warn')}>{draft.issue || draft.note}</span>}
        {draft.status !== 'no' && <IconButton icon={Check} size="sm" label="أضف" onClick={onAdd} />}
        {draft.status !== 'no' && onEdit && <IconButton icon={Pencil} size="sm" label="أضف وعدّل" onClick={onEdit} />}
        <IconButton icon={X} size="sm" label="تجاهل" onClick={onRemove} />
      </div>
      {children}
    </div>
  );
}

export function BlockGhost({ draft, onAdd, onEdit, onRemove }) {
  return (
    <Ghost draft={draft} title={BLOCK_TYPE_CONFIG[draft.data.type]?.label || draft.data.type} onAdd={onAdd} onEdit={onEdit} onRemove={onRemove}>
      {draft.status === 'no' ? <p className="t-label text-fg-muted">{draft.data.content}</p> : <Preview block={draft.data} />}
    </Ghost>
  );
}

export function SectionGhost({ draft, onAdd, onRemove }) {
  const { title, kind, blocks } = draft.data;
  return (
    <Ghost draft={draft} title={kind !== 'GENERAL' ? `قسم · ${SECTION_KIND_CONFIG[kind]?.label}` : 'قسم'} onAdd={onAdd} onRemove={onRemove}>
      <strong className="t-title text-fg-strong">{title || 'بلا عنوان'}</strong>
      {draft.newConcepts.length > 0 && <span className="t-caption text-fg-accent">مفاهيم جديدة: {draft.newConcepts.join(' · ')}</span>}
      {blocks.map((b, i) => <Preview key={i} block={b} />)}
    </Ghost>
  );
}
