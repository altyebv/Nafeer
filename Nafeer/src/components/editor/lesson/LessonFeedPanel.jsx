'use client';
import { useEffect, useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import {
  FEED_ITEM_TYPES, FEED_ITEM_TYPE_CONFIG,
  INTERACTION_TYPES, INTERACTION_TYPE_CONFIG,
} from '@/shared/constants';
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  CreditCard,
  ExternalLink,
  Lightbulb,
  ListChecks,
  Ruler,
  Sigma,
  Smartphone,
  Target,
  ToggleRight,
  X,
} from 'lucide-react';
import CardCounter from '@/components/editor/guide/CardCounter';
import { useGuide } from '@/components/editor/guide/useGuide';
import AssistantButton from '@/components/editor/assistant/AssistantButton';
import { CardDrafts } from '@/components/editor/assistant/Drafts';
import { useAddDrafts, useDrafts } from '@/components/editor/assistant/useAssistant';

const inputClass =
  'w-full px-3 py-2 bg-ink-950 border border-ink-700 rounded-lg text-sand-200 text-sm ' +
  'focus:ring-1 focus:ring-sand-500 focus:border-sand-500 focus:outline-none font-arabic placeholder-ink-600';

const isInteractive = (type) => type === 'MINI_QUIZ';
const isFlashCard   = (type) => type === 'FLASH_CARD';

const FEED_ICONS = {
  DEFINITION: BookOpen,
  FORMULA: Sigma,
  DATE: CalendarDays,
  FACT: CheckCircle2,
  RULE: Ruler,
  TIP: Lightbulb,
  MINI_QUIZ: Target,
  FLASH_CARD: CreditCard,
};

const emptyForm = {
  type: 'DEFINITION', conceptId: '',
  contentAr: '', back: '',
  interactionType: '', correctAnswer: '',
};

export default function LessonFeedPanel({ lessonId, unitId, lessonConceptIds, onOpenGlobal, subjectId }) {
  const { feedItems, concepts, lessons, addFeedItem, updateFeedItem, deleteFeedItem } = useDataStore(
    useShallow((s) => ({ feedItems: s.feedItems, concepts: s.concepts, lessons: s.lessons, addFeedItem: s.addFeedItem, updateFeedItem: s.updateFeedItem, deleteFeedItem: s.deleteFeedItem })),
  );
  const { syncFeedItem, deleteFeedItem: atlasDeleteFeedItem } = useAtlasSync();
  const guide = useGuide();

  // Feed items that belong to this lesson
  const lessonFeedItems = feedItems.filter((f) => f.lessonId === lessonId);

  // Concepts linked to this lesson's sections — offered first in the picker
  const linkedConcepts  = concepts.filter((c) => lessonConceptIds?.includes(c.id));
  const otherConcepts   = concepts.filter((c) => !lessonConceptIds?.includes(c.id));
  const orderedConcepts = [...linkedConcepts, ...otherConcepts];

  // With the guide on, a card with no concept opens the panel: it needs one.
  const unlinked = (f) => guide.on && !concepts.some((c) => c.id === f.conceptId);
  const [isOpen,   setIsOpen]   = useState(() => lessonFeedItems.some(unlinked));
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState(emptyForm);

  // The assistant's drafts; «عدّل» fills the quick add with one, and what the
  // form has no field for (choices, explanation) stays from the draft.
  const drafts = useDrafts(lessonId, 'feed');
  const { addCard, createConcepts, remove: removeDrafts } = useAddDrafts(lessonId, subjectId);
  const [fromDraft, setFromDraft] = useState(null);
  useEffect(() => { if (guide.on && drafts.length) setIsOpen(true); }, [guide.on, drafts.length]);
  const editDraft = (d) => {
    setFromDraft(d);
    setForm(Object.fromEntries(Object.keys(emptyForm).map((k) => [k, d.data[k] ?? ''])));
    setShowForm(true);
  };

  const resetForm = () => { setForm({ ...emptyForm }); setFromDraft(null); };

  const handleTypeChange = (type) => {
    setForm({ ...emptyForm, conceptId: form.conceptId, type });
  };

  const handleAdd = async () => {
    if (!form.contentAr.trim()) return;
    if (fromDraft) {
      const named = form.conceptId ? [] : await createConcepts(fromDraft.newConcepts);
      await addCard({ ...fromDraft, newConcepts: [], data: { ...fromDraft.data, ...form, conceptId: form.conceptId || named[0] || null, back: form.back || null, interactionType: form.interactionType || null, correctAnswer: form.correctAnswer || null } });
      resetForm();
      setShowForm(false);
      return;
    }
    addFeedItem({
      ...form,
      lessonId,
      unitId,
      conceptId:       form.conceptId       || null,
      back:            form.back            || null,
      interactionType: form.interactionType || null,
      correctAnswer:   form.correctAnswer   || null,
      priority:        1,
    });
    resetForm();
    setShowForm(false);
  };

  const handleDelete = (feedItemId) => {
    deleteFeedItem(feedItemId);
    if (subjectId) atlasDeleteFeedItem(feedItemId);
  };

  const canSubmit = form.contentAr.trim().length > 0;

  return (
    <div className="bg-ink-900 rounded-xl border border-ink-800 overflow-hidden">

      {/* ── Panel header ──────────────────────────────────────────── */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-3 px-4 py-3 bg-ink-800/40 hover:bg-ink-800/70 transition-colors text-right"
      >
        <Smartphone size={17} strokeWidth={1.9} className="text-sand-500" />
        <span className="flex-1 text-sm font-semibold text-ink-200 font-arabic">بطاقات التغذية</span>
        {lessonFeedItems.length > 0 && (
          <span className="text-xs font-mono px-2 py-0.5 rounded border bg-sand-900/40 text-sand-400 border-sand-700/40">
            {lessonFeedItems.length}
          </span>
        )}
        <ChevronLeft size={14} strokeWidth={2} className={`text-ink-600 transition-transform duration-200 ${isOpen ? '-rotate-90' : ''}`} />
      </button>

      {isOpen && (
        <div className="p-4 space-y-3">

          {/* ── Existing feed items ───────────────────────────────── */}
          {lessonFeedItems.length > 0 && (
            <div className="space-y-1.5">
              {lessonFeedItems.map((item) => {
                const cfg        = FEED_ITEM_TYPE_CONFIG[item.type];
                const Icon       = FEED_ICONS[item.type] || BookOpen;
                const conceptName = concepts.find((c) => c.id === item.conceptId)?.titleAr;
                return (
                  <div
                    key={item.id}
                    data-sync-id={`feed:${item.id}`}
                    className="flex flex-wrap items-center gap-3 px-3 py-2 bg-ink-800/60 rounded-lg group border border-transparent hover:border-ink-700 transition-colors"
                  >
                    <Icon size={15} strokeWidth={1.9} className="text-ink-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-ink-300 line-clamp-1 font-arabic">{item.contentAr}</p>
                      {conceptName && (
                        <p className="text-[10px] text-ink-600 font-arabic">{conceptName}</p>
                      )}
                    </div>
                    {item.interactionType && (
                      <span className="text-[10px] text-sand-600 font-arabic shrink-0">
                        {INTERACTION_TYPE_CONFIG[item.interactionType]?.label}
                      </span>
                    )}
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="hover-reveal text-ink-600 hover:text-red-500 transition-all p-0.5 shrink-0"
                    >
                      <X size={13} strokeWidth={1.9} />
                    </button>
                    {unlinked(item) && (
                      <label className="w-full flex items-center gap-2 t-caption text-warn">
                        بلا مفهوم
                        <select value="" className={`${inputClass} flex-1 cursor-pointer`}
                          onChange={(e) => {
                            updateFeedItem(item.id, { conceptId: e.target.value });
                            if (subjectId) syncFeedItem(item.id, subjectId).catch(() => {});
                          }}>
                          <option value="" disabled>اختر المفهوم…</option>
                          {orderedConcepts.map((c) => <option key={c.id} value={c.id}>{c.titleAr}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {guide.on && (
            <CardDrafts lessonId={lessonId} drafts={drafts} onAdd={addCard} onEdit={editDraft} onRemove={removeDrafts} />
          )}

          {/* ── Quick-add form ────────────────────────────────────── */}
          {showForm ? (
            <div className="bg-ink-950 border border-ink-800 rounded-xl p-4 space-y-3">

              {/* Type selector */}
              <div className="flex gap-1.5 flex-wrap">
                {Object.entries(FEED_ITEM_TYPES).map(([key, value]) => {
                  const cfg = FEED_ITEM_TYPE_CONFIG[key];
                  const Icon = FEED_ICONS[key] || BookOpen;
                  return (
                    <button
                      key={key}
                      onClick={() => handleTypeChange(value)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border font-arabic transition-colors
                        ${form.type === value
                          ? 'bg-sand-900/50 text-sand-300 border-sand-700'
                          : 'bg-ink-800 text-ink-500 border-ink-700 hover:border-ink-600'
                        }`}
                    >
                      <Icon size={13} strokeWidth={1.9} />
                      <span>{cfg.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Concept picker — linked concepts appear first */}
              <div>
                <label className="block text-xs text-ink-600 mb-1 font-arabic">
                  المفهوم المرتبط
                  {linkedConcepts.length > 0 && (
                    <span className="text-ink-500 mr-1">(مفاهيم هذا الدرس أولاً)</span>
                  )}
                </label>
                <select
                  value={form.conceptId}
                  onChange={(e) => setForm({ ...form, conceptId: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="">بدون مفهوم محدد</option>
                  {linkedConcepts.length > 0 && (
                    <optgroup label="── مفاهيم هذا الدرس">
                      {linkedConcepts.map((c) => (
                        <option key={c.id} value={c.id}>{c.titleAr}</option>
                      ))}
                    </optgroup>
                  )}
                  {otherConcepts.length > 0 && (
                    <optgroup label="── مفاهيم أخرى">
                      {otherConcepts.map((c) => (
                        <option key={c.id} value={c.id}>{c.titleAr}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {guide.on && (
                <p className="t-caption text-fg-muted">
                  <span className={form.conceptId ? 'text-success' : 'text-warn'}>◆ {concepts.find((c) => c.id === form.conceptId)?.titleAr || 'بلا مفهوم'}</span>
                  {' · '}من درس «{lessons.find((l) => l.id === lessonId)?.title}»
                </p>
              )}

              {/* Main content */}
              <div className="group/field space-y-1">
                <div className="relative">
                  <textarea
                    value={form.contentAr}
                    onChange={(e) => setForm({ ...form, contentAr: e.target.value })}
                    className={`${inputClass} resize-none min-h-[72px] ${guide.on ? 'pb-7' : ''}`}
                    placeholder={
                      isInteractive(form.type)   ? 'السؤال...' :
                      isFlashCard(form.type)      ? 'الوجه الأمامي...' :
                      'المحتوى الذي سيظهر للطالب...'
                    }
                    autoFocus
                  />
                  {guide.on && <CardCounter text={form.contentAr} />}
                </div>
                {guide.on && <p className="hidden group-focus-within/field:block t-caption text-fg-muted">{guide.explain('feed.contentAr')}</p>}
              </div>

              {/* Flash card back face */}
              {isFlashCard(form.type) && (
                <textarea
                  value={form.back}
                  onChange={(e) => setForm({ ...form, back: e.target.value })}
                  className={`${inputClass} resize-none min-h-[56px]`}
                  placeholder="الوجه الخلفي (الإجابة)..."
                />
              )}

              {/* Mini quiz answer */}
              {isInteractive(form.type) && (
                <div className="space-y-2">
                  {/* Interaction type */}
                  <div className="flex gap-1.5">
                    {[['SWIPE_TF', 'صح/خطأ'], ['MCQ', 'اختيار']].map(([val, lbl]) => (
                      <button
                        key={val}
                        onClick={() => setForm({ ...form, interactionType: val, correctAnswer: '' })}
                        className={`flex-1 py-1.5 rounded-lg text-xs border font-arabic transition-colors
                          ${form.interactionType === val
                            ? 'bg-sand-900/50 text-sand-300 border-sand-700'
                            : 'bg-ink-800 text-ink-500 border-ink-700 hover:border-ink-600'
                          }`}
                      >
                        {val === 'SWIPE_TF' ? <ToggleRight size={13} strokeWidth={1.9} /> : <ListChecks size={13} strokeWidth={1.9} />}
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {form.interactionType === 'SWIPE_TF' && (
                    <div className="flex gap-2">
                      {[['true', 'صح'], ['false', 'خطأ']].map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => setForm({ ...form, correctAnswer: val })}
                          className={`flex-1 py-2 rounded-lg text-sm border font-arabic transition-colors
                            ${form.correctAnswer === val
                              ? (val === 'true'
                                  ? 'bg-emerald-900/40 text-emerald-400 border-emerald-700'
                                  : 'bg-red-900/40 text-red-400 border-red-700')
                              : 'bg-ink-800 text-ink-500 border-ink-700 hover:border-ink-600'
                            }`}
                        >
                          <span className="inline-flex items-center gap-1">
                            {val === 'true' ? <Check size={14} strokeWidth={2} /> : <X size={14} strokeWidth={2} />}
                            {lbl}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {form.interactionType === 'MCQ' && (
                    <input
                      type="text"
                      value={form.correctAnswer}
                      onChange={(e) => setForm({ ...form, correctAnswer: e.target.value })}
                      className={inputClass}
                      placeholder="الإجابة الصحيحة..."
                    />
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={handleAdd}
                  disabled={!canSubmit}
                  className="flex-1 py-2 bg-sand-600 text-ink-950 rounded-lg hover:bg-sand-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-semibold text-sm font-arabic"
                >
                  إضافة
                </button>
                <button
                  onClick={() => { setShowForm(false); resetForm(); }}
                  className="px-3 py-2 text-ink-500 hover:bg-ink-800 rounded-lg transition-colors text-sm font-arabic"
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowForm(true)}
                className="flex-1 py-2.5 border border-dashed border-ink-700 rounded-lg text-ink-500 hover:border-sand-700 hover:text-sand-400 hover:bg-sand-900/10 transition-colors text-sm font-arabic"
              >
                + إضافة بطاقة
              </button>
              <AssistantButton lessonId={lessonId} place="feed" />
              {onOpenGlobal && (
                <button
                  onClick={() => onOpenGlobal('feeds')}
                  className="px-3 py-2.5 text-xs text-ink-600 hover:text-sand-400 border border-ink-800 hover:border-ink-700 rounded-lg transition-colors font-arabic"
                  title="فتح صفحة التغذية"
                >
                  <span className="inline-flex items-center gap-1">عرض الكل <ExternalLink size={12} strokeWidth={1.9} /></span>
                </button>
              )}
            </div>
          )}

        </div>
      )}
    </div>
  );
}
