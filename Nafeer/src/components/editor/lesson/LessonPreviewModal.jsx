'use client';
import { useEffect, useRef, useState } from 'react';
import { HIGHLIGHT_STYLES, QUESTION_TYPE_CONFIG, SECTION_KIND_CONFIG } from '@/shared/constants';
import { INLINE_TYPES, matchPairs, optionList, sectionWithRecall } from '@/lib/checkpoints';
import { listRows } from '@/lib/listItems';
import FormulaPreview from '@/components/editor/shared/FormulaPreview';
import MathText from '@/components/editor/shared/MathText';
import { MarkedImage } from '@/components/media/MarkerPin';
import { sanitiseMarkers } from '@/lib/markerUtils';
import { ThankButton } from '@/components/editor/lesson/ThankButton';
import { styleKey } from '@/lib/appExport';
import { readVerseMeta, isQuran, verseLines } from '@/lib/verse';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  FileText,
  Info,
  Lightbulb,
  PartyPopper,
  Pencil,
  Save,
  Target,
  Zap,
  X,
} from 'lucide-react';

const LEARNING_ICONS = {
  UNDERSTANDING: Brain,
  MEMORIZATION: Save,
  HYBRID: Zap,
};

const HIGHLIGHT_ICONS = {
  DEFINITION: BookOpen,
  WARNING: AlertTriangle,
  NOTE: Info,
  TIP: Lightbulb,
};

// ─── Phone frame preview — Android Basheer mocker ────────────────────────────
// The modal (any tab) and the live preview beside the content tab both draw
// LessonPhone. `focusSectionId` follows the editor: the phone switches to
// the part that section is in and scrolls it into view.
export default function LessonPreviewModal({ lesson, sections, blocks, questions, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-ink-950/85 backdrop-blur-sm" onClick={onClose} />

      {/* Outer wrapper — label + phone */}
      <div className="relative flex flex-col items-center gap-4">

        {/* Header label */}
        <div className="flex items-center gap-4">
          <span className="text-xs text-ink-600 font-arabic">معاينة — بشير Android</span>
          <button
            onClick={onClose}
            className="text-ink-600 hover:text-ink-300 transition-colors text-sm px-3 py-1 rounded-lg hover:bg-ink-800 font-arabic"
          >
            <X size={13} strokeWidth={1.9} className="inline ml-1" /> إغلاق
          </button>
        </div>

        <LessonPhone lesson={lesson} sections={sections} blocks={blocks} questions={questions} thanks />

        {/* Legend */}
        <div className="flex items-center gap-4 text-[10px] text-ink-500 font-arabic">
          <span className="inline-flex items-center gap-1"><Zap size={11} strokeWidth={1.9} /> تفاعلي</span>
          <span className="inline-flex items-center gap-1"><Brain size={11} strokeWidth={1.9} /> فهم · <Save size={11} strokeWidth={1.9} /> حفظ</span>
          <span className="inline-flex items-center gap-1"><Target size={11} strokeWidth={1.9} /> نقطة تحقق</span>
        </div>
      </div>
    </div>
  );
}

// `thanks`: while reading a colleague's lesson, each piece offers
// «شكراً على هذا» (docs/together.md C0). Off in your own editor's phone.
export function LessonPhone({ lesson, sections, blocks, questions, focusSectionId = null, height = 'min(780px, 88dvh)', thanks = false }) {
  // Group sections by partIndex, sorted by order
  const sortedSections = [...sections].sort((a, b) => a.order - b.order);
  const partsMap = sortedSections.reduce((acc, s) => {
    const p = s.partIndex ?? 0;
    if (!acc[p]) acc[p] = [];
    acc[p].push(s);
    return acc;
  }, {});
  const partKeys = Object.keys(partsMap).map(Number).sort((a, b) => a - b);

  const [activePart, setActivePart] = useState(partKeys[0] ?? 0);
  const partNames = ['الجزء الأول', 'الجزء الثاني', 'الجزء الثالث', 'الجزء الرابع'];
  const scrollRef = useRef(null);

  const focusPart = sortedSections.find((x) => x.id === focusSectionId)?.partIndex ?? null;
  useEffect(() => {
    if (focusSectionId == null) return;
    if (focusPart != null) setActivePart(focusPart);
    requestAnimationFrame(() => {
      const el = scrollRef.current?.querySelector(`[data-preview-id="${focusSectionId}"]`);
      if (el && scrollRef.current) scrollRef.current.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' });
    });
  }, [focusSectionId, focusPart]);

  const activeSections = partsMap[activePart] || [];

  // Phone frame — width was hardcoded at 360px, which together with the 3px
  // border and the wrapper's p-4 pushed the frame ~42px off the left edge on
  // a 375px phone. Now it shrinks to fit the viewport.
  return (
    <div
      className="relative flex flex-col overflow-hidden"
      style={{
        width: 'min(360px, calc(100vw - 2rem))',
        height,
        background: '#0e0c09',
        borderRadius: 'clamp(16px, 8vw, 40px)',
        border: '3px solid #2a2520',
        boxShadow: '0 0 0 1px #1a1713, 0 40px 80px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.04)',
      }}
    >
      {/* Status bar */}
      <div className="flex items-center justify-between px-6 pt-4 pb-1 shrink-0" style={{ background: '#0e0c09' }}>
        <span className="text-[11px] text-white/60 font-mono">10:35</span>
        <div className="w-20 h-5 rounded-full bg-black absolute top-2 left-1/2 -translate-x-1/2" />
        <div className="flex items-center gap-1">
          <SignalIcon />
          <WifiIcon />
          <BatteryIcon />
        </div>
      </div>

      {/* App top bar */}
      <div className="flex items-center gap-3 px-4 py-3 shrink-0 border-b" style={{ borderColor: '#1a1713', background: '#0e0c09' }}>
        <button className="text-white/60 text-sm">←</button>
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-semibold font-arabic truncate">{lesson.title}</p>
          <p className="text-white/40 text-[10px] font-arabic">{lesson.estimatedMinutes} دقيقة</p>
        </div>
        {/* Progress pills */}
        <div className="flex gap-1">
          {partKeys.map((p) => (
            <div
              key={p}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: p === activePart ? 20 : 8,
                background: p === activePart ? '#d4891e' : '#2a2520',
              }}
            />
          ))}
        </div>
      </div>

      {/* Part tabs — only if multiple parts */}
      {partKeys.length > 1 && (
        <div className="flex border-b shrink-0" style={{ borderColor: '#1a1713', background: '#0e0c09' }}>
          {partKeys.map((p, pi) => (
            <button
              key={p}
              onClick={() => setActivePart(p)}
              className="flex-1 py-2.5 text-xs font-arabic transition-colors"
              style={{
                color: p === activePart ? '#d4891e' : '#4a4540',
                borderBottom: p === activePart ? '2px solid #d4891e' : '2px solid transparent',
              }}
            >
              {partNames[pi] || `الجزء ${pi + 1}`}
            </button>
          ))}
        </div>
      )}

      {/* Scrollable content */}
      <div ref={scrollRef} className="relative flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
        {activeSections.length === 0 && (
          <div className="flex flex-col items-center justify-center h-48 gap-2">
            <FileText size={34} strokeWidth={1.5} className="text-white/20" />
            <span className="text-white/30 text-xs font-arabic">لا يوجد محتوى في هذا الجزء</span>
          </div>
        )}

        {activeSections.map((section) => {
          // Blocks with the recall questions where the app asks them (lib/checkpoints.js);
          // a type the app cannot ask inside a lesson is left out, as the app leaves it.
          const steps = sectionWithRecall(blocks.filter((b) => b.sectionId === section.id), questions, section.id)
            .filter((s) => (s.kind === 'recall' ? INLINE_TYPES.includes(s.question.type) : s.block.type !== 'QUESTION'));

          return (
            <div key={section.id} data-preview-id={section.id}>
              {/* Section header */}
              <SectionHeader title={section.title} type={section.learningType} kind={section.kind} />
              {thanks && section.by && (
                <div className="group flex justify-end px-4 pt-1"><ThankButton kind="section" id={section.id} by={section.by} className={REVEAL} /></div>
              )}

              <div className="px-4 space-y-3 py-2">
                {steps.map((s) => (s.kind === 'recall'
                  ? <div key={`recall_${s.question.id}`} className="-mx-4"><CheckpointPreview question={s.question} /></div>
                  : thanks && s.block.by
                    ? (
                      <div key={s.block.id} className="group flex flex-col gap-1">
                        <BlockPreview block={s.block} />
                        <div className="flex justify-end"><ThankButton kind="block" id={s.block.id} by={s.block.by} className={REVEAL} /></div>
                      </div>
                    )
                    : <BlockPreview key={s.block.id} block={s.block} />))}
                {steps.length === 0 && (
                  <div className="py-4 text-center text-white/20 text-xs font-arabic">قسم فارغ</div>
                )}
              </div>
            </div>
          );
        })}

        {/* Lesson complete card */}
        {activePart === partKeys[partKeys.length - 1] && activeSections.length > 0 && (
          <LessonCompleteCard lesson={lesson} />
        )}

        <div className="h-8" />
      </div>
    </div>
  );
}

// ─── Section header (matches Android SectionHeader.kt) ────────────────────────
function SectionHeader({ title, type, kind }) {
  const typeColor = type === 'MEMORIZATION' ? '#7c6fc4' : type === 'HYBRID' ? '#d4891e' : '#5b8dd9';
  const Icon = LEARNING_ICONS[type] || Brain;
  const role = kind && kind !== 'GENERAL' ? SECTION_KIND_CONFIG[kind]?.label : null;
  return (
    <div className="flex items-center gap-2 px-4 py-3 mt-2" style={{ borderBottom: '1px solid #1a1713' }}>
      <div className="w-0.5 h-4 rounded-full" style={{ background: typeColor }} />
      <span className="flex flex-col">
        {role && <span className="text-[10px] font-arabic text-white/50">{role}</span>}
        <span className="text-white/80 text-sm font-semibold font-arabic">{title}</span>
      </span>
      <span className="text-[10px] mr-auto" style={{ color: typeColor }}>
        <Icon size={13} strokeWidth={1.9} />
      </span>
    </div>
  );
}

// The resting thanks button shows on hover or focus; always on touch screens.
const REVEAL = 'opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100';

// ─── Block renderers ──────────────────────────────────────────────────────────
function BlockPreview({ block }) {
  switch (block.type) {

    case 'TEXT':
      return (
        <p className="text-white/85 text-sm font-arabic leading-relaxed">
          {block.content ? <MathText text={block.content} /> : <span className="text-white/20">نص فارغ</span>}
        </p>
      );

    case 'HEADING': {
      const level = block.metadata?.level ?? 2;
      return (
        <p className={`text-white font-bold font-arabic ${level === 2 ? 'text-lg' : 'text-base'}`}
          style={{ color: '#d4891e' }}>
          {block.content || `عنوان ${level === 2 ? 'رئيسي' : 'فرعي'}`}
        </p>
      );
    }

    case 'INTERACTIVE_IMAGE':
      if (block.content) {
        return (
          <MarkedImage src={block.content} alt={block.metadata?.alt || ''}
            markers={sanitiseMarkers(block.metadata?.markers)} caption={block.caption} />
        );
      }
    // falls through — no image yet: the plain placeholder
    case 'IMAGE':
    case 'GIF': {
      return (
        <div className="rounded-xl overflow-hidden" style={{ background: '#0e0c09' }}>
          {block.content ? (
            <div className="relative select-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={block.content}
                alt={block.metadata?.alt || ''}
                className="w-full h-auto block"
                draggable={false}
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 gap-2">
              {block.type === 'GIF'
                ? <Zap size={26} strokeWidth={1.6} className="text-white/20" />
                : <FileText size={26} strokeWidth={1.6} className="text-white/20" />}
              <span className="text-white/30 text-xs font-mono">لم يتم اختيار صورة</span>
            </div>
          )}
          {block.caption && (
            <p className="text-white/50 text-xs font-arabic text-center px-3 py-2">{block.caption}</p>
          )}
        </div>
      );
    }

    case 'FORMULA':
      return (
        <div className="rounded-xl px-4 py-4 text-center" style={{ background: '#1a1713' }}>
          <p className="text-xs font-arabic font-semibold mb-2 text-right text-white/60">{block.caption || 'قانون'}</p>
          <FormulaPreview latex={block.content || ''} className="text-white/90" />
          {!block.content && (
            <p className="font-mono text-xs mt-1" style={{ color: '#5c5648' }}>معادلة</p>
          )}
        </div>
      );

    case 'HIGHLIGHT_BOX': {
      const style  = styleKey(block.metadata?.style, 'NOTE');
      const colors = {
        DEFINITION: { bg: '#0f172a', border: '#3b82f6', text: '#93c5fd' },
        WARNING:    { bg: '#1f0a0a', border: '#ef4444', text: '#fca5a5' },
        NOTE:       { bg: '#1c1200', border: '#f59e0b', text: '#fcd34d' },
        TIP:        { bg: '#0a1f0a', border: '#22c55e', text: '#86efac' },
      };
      const c   = colors[style] || colors.NOTE;
      const cfg = HIGHLIGHT_STYLES[style];
      const Icon = HIGHLIGHT_ICONS[style] || Info;
      return (
        <div className="rounded-xl p-3" style={{ background: c.bg, borderRight: `3px solid ${c.border}` }}>
          <p className="text-xs mb-1.5 font-arabic" style={{ color: c.text }}>
            <Icon size={12} strokeWidth={1.9} className="inline ml-1" /> {cfg?.label}
          </p>
          <p className="text-sm font-arabic text-white/80 leading-relaxed">
            {block.content || '…'}
          </p>
        </div>
      );
    }

    case 'EXAMPLE': {
      const interactive = block.metadata?.interactive ?? false;
      // A step is a string, or { text, predict } when the student predicts it first.
      const steps       = (block.metadata?.steps ?? []).map((s) => (typeof s === 'string' ? s : s?.text ?? ''));
      return (
        <div className="rounded-xl overflow-hidden" style={{ background: '#0a1f1c', border: '1px solid #134e4a' }}>
          <div className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: '1px solid #134e4a' }}>
            <span className="text-xs inline-flex items-center gap-1" style={{ color: '#2dd4bf' }}><Pencil size={12} strokeWidth={1.9} /> {block.caption || 'مثال محلول'}</span>
            {interactive && <span className="text-[10px] px-1.5 py-0.5 rounded font-arabic inline-flex items-center gap-1" style={{ background: '#134e4a', color: '#5eead4' }}><Zap size={10} strokeWidth={1.9} /> تفاعلي</span>}
          </div>
          <div className="p-3 space-y-2">
            {interactive && steps.length > 0 ? (
              steps.map((step, i) => (
                <div key={i} className="flex gap-2 items-start">
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono shrink-0"
                    style={{ background: '#134e4a', color: '#5eead4' }}>{i + 1}</div>
                  <p className="text-sm font-arabic text-white/80">{step ? <MathText text={step} /> : '…'}</p>
                </div>
              ))
            ) : (
              <p className="text-sm font-arabic text-white/80 leading-relaxed">{block.content ? <MathText text={block.content} /> : '…'}</p>
            )}
          </div>
        </div>
      );
    }

    case 'TIP':
      return (
        <div className="rounded-xl p-3" style={{ background: '#1c0f00', borderRight: '3px solid #f97316' }}>
          <p className="text-xs mb-1.5 font-arabic" style={{ color: '#fb923c' }}>◈ نصيحة</p>
          <p className="text-sm font-arabic text-white/80 leading-relaxed">{block.content ? <MathText text={block.content} /> : '…'}</p>
        </div>
      );

    case 'LIST': {
      const style = styleKey(block.metadata?.style, 'BULLET');
      // As the app reads it: items, sub-items, and linked items underlined. Item text is plain there.
      const rows = listRows(block.content, block.metadata);
      let n = 0;
      let sub = 0;
      return (
        <div className="space-y-1.5">
          {rows.length === 0 && <p className="text-white/20 text-xs font-arabic">قائمة فارغة</p>}
          {rows.map((row, i) => {
            if (row.level === 0) { n += 1; sub = 0; } else sub += 1;
            return (
              <div key={i} className={`flex items-start gap-2 ${row.level === 1 ? 'ps-5' : ''}`}>
                <span className="text-sm shrink-0 mt-0.5" style={{ color: '#d4891e' }}>
                  {style === 'NUMBERED' ? `${row.level === 0 ? n : sub}.` : row.level === 0 ? '•' : '◦'}
                </span>
                <p className={`text-sm font-arabic text-white/80 ${row.conceptRef ? 'underline decoration-dotted underline-offset-4' : ''}`}>{row.text}</p>
              </div>
            );
          })}
        </div>
      );
    }

    case 'TABLE': {
      let parsed = null;
      try { parsed = JSON.parse(block.content); } catch { /* ignore */ }
      if (!parsed?.headers) return <p className="text-white/20 text-xs font-arabic text-center py-3">جدول</p>;
      return (
        <div className="space-y-1.5">
        <p className="text-xs font-arabic font-semibold text-white/60">{block.caption || 'جدول'}</p>
        <div className="rounded-xl overflow-hidden text-xs" style={{ border: '1px solid #2a2520' }}>
          <div className="grid font-semibold" style={{ gridTemplateColumns: `repeat(${parsed.headers.length}, 1fr)`, background: '#1a1713' }}>
            {parsed.headers.map((h, i) => (
              <div key={i} className="px-2 py-1.5 text-white/70 font-arabic border-r last:border-r-0" style={{ borderColor: '#2a2520' }}>{h}</div>
            ))}
          </div>
          {(parsed.rows || []).map((row, ri) => (
            <div key={ri} className="grid" style={{ gridTemplateColumns: `repeat(${parsed.headers.length}, 1fr)`, background: ri % 2 ? '#0f0d0a' : '#0e0c09' }}>
              {row.map((cell, ci) => (
                <div key={ci} className="px-2 py-1.5 text-white/60 font-arabic border-r last:border-r-0" style={{ borderColor: '#1a1713' }}>{cell}</div>
              ))}
            </div>
          ))}
        </div>
        </div>
      );
    }

    case 'QUOTE':
      return (
        <div className="pr-3" style={{ borderRight: '3px solid #4a4540' }}>
          <p className="text-sm italic font-arabic text-white/50 leading-relaxed">{block.content || '…'}</p>
          {block.caption && <p className="text-xs font-arabic text-white/40 mt-1">— {block.caption}</p>}
        </div>
      );

    case 'VERSE': {
      const meta  = readVerseMeta(block.metadata);
      const lines = verseLines(block.content);
      const ref   = isQuran(meta) ? [meta.surah && `سورة ${meta.surah}`, meta.ayah].filter(Boolean).join(' ') : '';
      return (
        <div className="text-center space-y-1">
          {lines.map((line, i) => (
            <p key={i} className="text-base font-arabic text-white/85 leading-loose">{line.replace(/\s*\|\s*/, '   ')}</p>
          ))}
          {(block.caption || ref) && <p className="text-xs font-arabic text-white/40">{block.caption || ref}</p>}
        </div>
      );
    }

    case 'DIVIDER':
      return <div className="h-px" style={{ background: '#2a2520' }} />;

    default:
      return <p className="text-white/30 text-xs font-mono">[{block.type}]</p>;
  }
}

// ─── Checkpoint card ──────────────────────────────────────────────────────────
function CheckpointPreview({ question }) {
  // As the app asks it: choices as written, the items to order mixed up (by a fixed turn, so the preview is steady).
  // A match shows its terms with an empty slot each, and the answers mixed below them;
  // a gap stands in the sentence, and the words to fill it are the choices.
  const isMatch = question.type === 'MATCH';
  const pairs = isMatch ? matchPairs(question.options) : [];
  const opts = isMatch ? pairs.map((p) => p.left) : optionList(question.options).map(String);
  const items = ['ORDER', 'MATCH'].includes(question.type) && opts.length > 1 ? [...opts.slice(1), opts[0]] : opts;
  const choices = question.type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : items;
  // The first run of underscores is the gap (GapSentence in ReaderQuestion.kt); with none, it closes the sentence.
  const sentence = String(question.textAr || 'السؤال');
  const gap = question.type === 'FILL_BLANK' ? sentence.match(/_{2,}/) : null;
  const before = gap ? sentence.slice(0, gap.index) : sentence;
  const after = gap ? sentence.slice(gap.index + gap[0].length) : '';
  return (
    <div className="mx-4 my-3 rounded-xl p-3" style={{ background: '#0f1620', border: '1px solid #1e3a5f' }}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-xs inline-flex items-center gap-1" style={{ color: '#60a5fa' }}>
          <Target size={12} strokeWidth={1.9} /> نقطة تحقق
        </span>
        <span className="text-[10px] px-1.5 py-0.5 rounded font-arabic" style={{ background: '#1e3a5f', color: '#93c5fd' }}>
          {QUESTION_TYPE_CONFIG[question.type]?.label || question.type}
        </span>
      </div>
      {question.type === 'FILL_BLANK' ? (
        <p className="text-sm font-arabic text-white/80 leading-relaxed mb-3">
          <MathText text={before} />
          <span className="inline-block min-w-[3.5rem] mx-1 border-b-2 align-baseline" style={{ borderColor: '#60a5fa' }}>&nbsp;</span>
          {after && <MathText text={after} />}
        </p>
      ) : (
        <p className="text-sm font-arabic text-white/80 leading-relaxed mb-3"><MathText text={question.textAr || 'السؤال'} /></p>
      )}
      {isMatch && pairs.length > 0 && (
        <div className="space-y-1.5 mb-2">
          {pairs.map((p, i) => (
            <div key={i} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg" style={{ background: '#1a1713' }}>
              <span className="flex-1 text-xs font-arabic text-white/70">{p.right}</span>
              <span className="w-16 h-5 rounded border border-dashed flex-shrink-0" style={{ borderColor: '#3b4a5a' }} />
            </div>
          ))}
          <div className="h-px" style={{ background: '#2a2520' }} />
        </div>
      )}
      <div className="space-y-1.5">
        {choices.map((opt, i) => (
          <div key={i} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg" style={{ background: '#1a1713' }}>
            {question.type === 'ORDER'
              ? <span className="w-4 text-center text-[10px] font-mono flex-shrink-0" style={{ color: '#3b4a5a' }}>⋮⋮</span>
              : <div className="w-4 h-4 rounded-full border flex-shrink-0" style={{ borderColor: '#3b4a5a' }} />}
            <span className="text-xs font-arabic text-white/60">{opt}</span>
          </div>
        ))}
        {choices.length === 0 && (
          <p className="text-xs text-white/30 font-arabic text-center py-1">لا توجد خيارات</p>
        )}
      </div>
      <button className="w-full mt-3 py-2 rounded-lg text-xs font-semibold font-arabic transition-all"
        style={{ background: '#1e3a5f', color: '#60a5fa' }}>
        تحقق
      </button>
    </div>
  );
}

// ─── Lesson complete card ─────────────────────────────────────────────────────
function LessonCompleteCard({ lesson }) {
  return (
    <div className="mx-4 my-4 rounded-2xl p-4 text-center" style={{ background: 'linear-gradient(135deg, #1c1200, #0e0c09)', border: '1px solid #2a2215' }}>
      <PartyPopper size={34} strokeWidth={1.6} className="mx-auto mb-2" style={{ color: '#d4891e' }} />
      <p className="text-white font-semibold font-arabic mb-1">أتممت الدرس!</p>
      <p className="text-white/50 text-xs font-arabic mb-3">{lesson.title}</p>
      {lesson.metadata?.forwardPull && (
        <p className="text-xs font-arabic mb-3 px-2" style={{ color: '#d4891e' }}>
          {lesson.metadata.forwardPull}
        </p>
      )}
      <button className="px-6 py-2.5 rounded-xl text-sm font-semibold font-arabic w-full"
        style={{ background: '#d4891e', color: '#0e0c09' }}>
        التالي
      </button>
    </div>
  );
}

// ─── Phone chrome icons ───────────────────────────────────────────────────────
function SignalIcon() {
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
      <rect x="0" y="6" width="2" height="4" rx="0.5" fill="white" fillOpacity="0.6" />
      <rect x="3" y="4" width="2" height="6" rx="0.5" fill="white" fillOpacity="0.6" />
      <rect x="6" y="2" width="2" height="8" rx="0.5" fill="white" fillOpacity="0.6" />
      <rect x="9" y="0" width="2" height="10" rx="0.5" fill="white" fillOpacity="0.6" />
    </svg>
  );
}

function WifiIcon() {
  return (
    <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
      <path d="M7 8.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" fill="white" fillOpacity="0.6" />
      <path d="M4 6a4.2 4.2 0 0 1 6 0" stroke="white" strokeOpacity="0.6" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M1.5 3.5a7.5 7.5 0 0 1 11 0" stroke="white" strokeOpacity="0.6" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" fill="none">
      <rect x="0.5" y="0.5" width="18" height="11" rx="2.5" stroke="white" strokeOpacity="0.5" />
      <rect x="2" y="2" width="12" height="8" rx="1.5" fill="white" fillOpacity="0.7" />
      <path d="M20 4v4a2 2 0 0 0 0-4Z" fill="white" fillOpacity="0.4" />
    </svg>
  );
}
