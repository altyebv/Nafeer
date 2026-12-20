'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { Button, Dialog, Input, Select, Textarea, cx } from '@/components/ui';
import { readData, useDataStore } from '@/store/dataStore';
import { useAssistantStore } from '@/store/assistantStore';
import { takeReply } from '@/components/editor/assistant/useAssistant';
import { buildPrompt, REPLY_BLOCK_TYPES, REPLY_CARD_TYPES, REPLY_QUESTION_TYPES } from '@/lib/assistant/buildPrompt';
import { BLOCK_TYPE_CONFIG, FEED_ITEM_TYPE_CONFIG, QUESTION_TYPE_CONFIG } from '@/shared/constants';
import { SUBJECTS_BY_ID, TRACK_CONFIG, getMathNotation } from '@/shared/curriculum';
import { arCount, NOUNS } from '@/lib/arCount';

// ─── «مع مساعدك» ──────────────────────────────────────────────────────────────
// One small dialog: write what you want and copy the prompt, then the same
// dialog waits for the reply. Nothing is sent from Nafeer to a chatbot; the
// author carries the text both ways.

const FIRST_KEY = 'nafeer-assistant-seen';
const TITLES = { questions: 'أسئلة', feed: 'بطاقات', block: 'عنصر', section: 'قسم' };
const DEFAULTS = {
  questions: { count: 5, types: ['MCQ', 'TRUE_FALSE'] },
  feed: { count: 3, types: ['DEFINITION', 'MINI_QUIZ'] },
  block: { blockType: '' },
  section: { title: '' },
};

// The subject's review checklist and the lead's notes: one request per subject
// per visit, made when the dialog first opens.
const guides = new Map();
function useSubjectGuide(subjectId) {
  const [guide, setGuide] = useState(() => guides.get(subjectId) || null);
  useEffect(() => {
    if (!subjectId) return;
    if (guides.has(subjectId)) { setGuide(guides.get(subjectId)); return; }
    fetch(`/api/content/guide?subjectId=${encodeURIComponent(subjectId)}`)
      .then((r) => r.json())
      .then((res) => { if (res.ok) { guides.set(subjectId, res.data); setGuide(res.data); } })
      .catch(() => { /* the prompt goes without them */ });
  }, [subjectId]);
  return guide;
}

function Chips({ label, all, value, names, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {all.map((t) => {
        const on = value.includes(t);
        return (
          <button key={t} type="button" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={cx('h-7 px-2.5 rounded-chip border t-caption transition-colors',
              on ? 'border-success-border bg-success-surface text-success' : 'border-line-strong text-fg-muted hover:text-fg')}>
            {names[t]?.label || t}
          </button>
        );
      })}
    </div>
  );
}

function Stepper({ value, onChange }) {
  const btn = 'w-7 h-7 text-fg hover:bg-hover disabled:opacity-30';
  return (
    <span className="inline-flex items-center rounded-control border border-line-strong">
      <button type="button" aria-label="أقل" className={btn} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <span className="min-w-6 text-center t-label tabular-nums text-fg-strong">{value}</span>
      <button type="button" aria-label="أكثر" className={btn} disabled={value >= 15} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}

export default function AssistantPanel({ lesson, unit, subjectId, onPlace }) {
  const panel = useAssistantStore((s) => s.panel);
  if (!panel || panel.lessonId !== lesson.id) return null;
  return <Panel key={panel.key} panel={panel} lesson={lesson} unit={unit} subjectId={subjectId} onPlace={onPlace} />;
}

function Panel({ panel, lesson, unit, subjectId, onPlace }) {
  const { place, key, target } = panel;
  const pending = useAssistantStore((s) => s.pending[lesson.id]?.[key]);
  const { closePanel, copied, cancel } = useAssistantStore.getState();
  const blocks = useDataStore((s) => s.blocks);
  const sections = useDataStore((s) => s.sections);
  const concepts = useDataStore((s) => s.concepts);
  const questions = useDataStore((s) => s.questions);
  const rewriting = target.blockId ? blocks.find((b) => b.id === target.blockId) : null;
  const guide = useSubjectGuide(subjectId);

  const [ask, setAsk] = useState(() => pending?.ask || {
    text: '', ...DEFAULTS[place],
    ...(rewriting && REPLY_BLOCK_TYPES.includes(rewriting.type) && { blockType: rewriting.type }),
  });
  const set = (patch) => setAsk((a) => ({ ...a, ...patch }));
  const [editing, setEditing] = useState(!pending);
  const [shown, setShown] = useState(null);     // the whole prompt, when «عرض» or a blocked clipboard asks
  const [copyFailed, setCopyFailed] = useState(false);
  const [box, setBox] = useState(false);        // the paste box, when the clipboard cannot be read
  const [problem, setProblem] = useState('');
  const [first, setFirst] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(FIRST_KEY)) { setFirst(true); localStorage.setItem(FIRST_KEY, '1'); }
    } catch { /* storage blocked */ }
  }, []);

  const lessonSections = sections.filter((s) => s.lessonId === lesson.id);
  const lessonConcepts = concepts.filter((c) => lessonSections.some((s) => s.conceptIds?.includes(c.id)));
  const asked = questions.filter((q) => q.lessonId === lesson.id).length;

  const prompt = () => {
    const data = readData();
    const catalog = SUBJECTS_BY_ID[subjectId];
    return buildPrompt({
      place, ask, target, lesson, unit, guide,
      subject: {
        nameAr: catalog?.nameAr || data.subject?.nameAr, track: TRACK_CONFIG[catalog?.track]?.label,
        arabicNotation: getMathNotation(subjectId) === 'ARABIC',
      },
      lessons: data.lessons, sections: data.sections, blocks: data.blocks, questions: data.questions,
      concepts: data.concepts.filter((c) => !c.subjectId || c.subjectId === subjectId), feedItems: data.feedItems,
    });
  };

  const copy = async () => {
    const text = prompt();
    try {
      await navigator.clipboard.writeText(text);
      setCopyFailed(false); setShown(null);
    } catch {
      // Blocked: show the text to copy by hand, and wait for the reply all the same.
      setCopyFailed(true); setShown(text);
    }
    copied(lesson.id, { place, key, target, ask });
    setEditing(false); setProblem('');
  };

  const read = (text) => {
    const taken = takeReply(text, lesson.id);
    if (!taken) { setProblem('هذا ليس رداً من الطلب. انسخ رد المساعد كاملاً، ومعه كتلة JSON.'); return; }
    if (taken !== true) onPlace?.(taken);
  };
  const paste = async () => {
    setProblem('');
    try { read(await navigator.clipboard.readText()); }
    catch { setBox(true); }
  };

  const waiting = !!pending && !editing;
  return (
    <Dialog open onClose={closePanel} size="sm" title="مع مساعدك"
      description={`${TITLES[place]}${place === 'block' && rewriting ? ' · إعادة كتابة' : ''} · «${lesson.title}»`}>
      <div className="flex flex-col gap-3">
        {(panel.error || problem) && <p role="alert" className="t-label text-danger">{panel.error || problem}</p>}

        {waiting ? (
          <>
            <p className="flex items-center gap-2 t-label text-success">
              <Check size={15} strokeWidth={2.25} aria-hidden="true" />
              {copyFailed ? 'انسخ الطلب من الصندوق، ثم ارجع بالرد.' : 'نُسخ. الصقه في أي محادثة، ثم ارجع بالرد.'}
            </p>
            <Button variant="primary" onClick={paste}>الصق الرد</Button>
            {box && (
              <Textarea aria-label="الصق الرد هنا" rows={3} autoFocus placeholder="الصق الرد هنا"
                onChange={(e) => e.target.value && read(e.target.value)} />
            )}
            <p className="t-caption text-fg-muted">أو اضغط Ctrl+V في أي مكان من الدرس: نفير يعرف الرد من وسمه، ويضع المسودات في مكانها.</p>
            <div className="flex flex-wrap gap-4 t-caption">
              <button type="button" className="text-fg-accent hover:underline" onClick={copy}>انسخ مرة أخرى</button>
              <button type="button" className="text-fg-accent hover:underline" onClick={() => { setEditing(true); setShown(null); }}>عدّل الطلب</button>
              <button type="button" className="text-fg-muted hover:underline" onClick={() => { cancel(lesson.id, key); closePanel(); }}>ألغِ الطلب</button>
            </div>
          </>
        ) : (
          <>
            <Textarea aria-label="ماذا تريد؟" rows={3} value={ask.text} autoFocus onChange={(e) => set({ text: e.target.value })}
              placeholder="ماذا تريد؟ بكلامك، بالعامية أو الفصحى. مثلاً: الطلاب بيلخبطوا في عدّ الأصفار." />
            {place === 'questions' && (
              <div className="flex flex-wrap items-center gap-2">
                <Stepper value={ask.count} onChange={(count) => set({ count })} />
                <Chips label="أنواع الأسئلة" all={REPLY_QUESTION_TYPES} value={ask.types} names={QUESTION_TYPE_CONFIG} onChange={(types) => set({ types })} />
              </div>
            )}
            {place === 'feed' && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Stepper value={ask.count} onChange={(count) => set({ count })} />
                  <Chips label="أنواع البطاقات" all={REPLY_CARD_TYPES} value={ask.types} names={FEED_ITEM_TYPE_CONFIG} onChange={(types) => set({ types })} />
                </div>
                {lessonConcepts.length > 0 && (
                  <Select aria-label="المفهوم" value={ask.conceptId || ''} onChange={(e) => set({ conceptId: e.target.value })}>
                    <option value="">كل مفاهيم الدرس</option>
                    {lessonConcepts.map((c) => <option key={c.id} value={c.id}>{c.titleAr}</option>)}
                  </Select>
                )}
              </>
            )}
            {place === 'block' && (
              <Select aria-label="نوع العنصر" value={ask.blockType} onChange={(e) => set({ blockType: e.target.value })}>
                <option value="">النوع: تلقائي</option>
                {REPLY_BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_TYPE_CONFIG[t]?.label || t}</option>)}
              </Select>
            )}
            {place === 'section' && !target.sectionId && (
              <Input aria-label="عنوان القسم" value={ask.title} onChange={(e) => set({ title: e.target.value })} placeholder="عنوان القسم (اختياري)" />
            )}
            <p className="t-caption text-fg-muted">
              يُرسل معه: نص الدرس · {arCount(lessonConcepts.length, NOUNS.concept, 'بلا مفاهيم')} · {arCount(asked, NOUNS.question, 'بلا أسئلة')}
              {guide && (guide.checklist?.length || guide.assistantNotes) ? ' · دليل المادة' : ''} ·{' '}
              <button type="button" className="text-fg-accent hover:underline" aria-expanded={!!shown}
                onClick={() => setShown(shown ? null : prompt())}>{shown ? 'أخفِ' : 'عرض'}</button>
            </p>
            <Button variant="primary" onClick={copy}>انسخ الطلب</Button>
          </>
        )}

        {shown && (
          <Textarea aria-label="الطلب كاملاً" readOnly rows={10} value={shown} onFocus={(e) => e.target.select()} />
        )}
        {first && (
          <p className="t-caption text-fg-subtle border-t border-line pt-2">
            أول مرة؟ انسخه لأي مساعد تستعمله، ثم الصق رده هنا. ما يعود مسودات تراجعها أنت قبل أن تُضاف.{' '}
            <Link href="/editor/guide?tab=basheer#assistant" onClick={closePanel} className="text-fg-accent hover:underline">كيف؟</Link>
          </p>
        )}
      </div>
    </Dialog>
  );
}
