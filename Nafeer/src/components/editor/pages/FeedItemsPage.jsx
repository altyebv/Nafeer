'use client';
import EditorPage from '@/components/editor/layout/EditorPage';
import { useMemo, useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import { useLayout } from '@/hooks/useBreakpoint';
import { useSubjectFeedItems } from '@/hooks/useSubjectFeedItems';
import {
  FEED_ITEM_TYPES, FEED_ITEM_TYPE_CONFIG,
  INTERACTION_TYPES, INTERACTION_TYPE_CONFIG,
} from '@/shared/constants';
import { SUBJECTS_BY_ID, TRACK_CONFIG } from '@/shared/curriculum';
import { Button, ConfirmButton, EmptyState, Field, IconButton, Input, Segmented, Select, Textarea, cx } from '@/components/ui';
import Drawer from '@/components/ui/Drawer';
import StatusBadge from '@/components/editor/shared/StatusBadge';
import MediaPicker from '@/components/editor/media/MediaPicker';
import CardCounter from '@/components/editor/guide/CardCounter';
import { useGuide } from '@/components/editor/guide/useGuide';
import { ImageIcon, Send, Smartphone, X } from 'lucide-react';
import { NOUNS, arCount } from '@/lib/arCount';

// ─── FeedItemsPage ────────────────────────────────────────────────────────────
// UI pass U5 (canvas «Feed cards · proposed»):
//   1. counts in one line; the eight coloured type tiles become a filter
//   2. browse by lesson or by concept (was: grouped by concept only)
//   3. cards show both faces, as the student flips them
//   4. editing in a side panel (a drawer on narrower screens); the picture is
//      chosen from the media library instead of typing a file path
// Cards now load from the server (useSubjectFeedItems) — before this the page
// only knew the cards made in this browser.

const STATUSES = [
  { id: 'draft',    label: 'مسودة' },
  { id: 'review',   label: 'بانتظار المراجعة' },
  { id: 'approved', label: 'معتمد' },
];

const emptyForm = () => ({
  unitId: '', lessonId: '', conceptId: '', type: 'DEFINITION',
  contentAr: '', back: '', contentEn: '', imageUrl: '',
  interactionType: '', correctAnswer: '', options: '', explanation: '',
  questionId: '', priority: 1,
});

const formOf = (item) => Object.fromEntries(Object.entries(emptyForm()).map(([k, v]) => [k, item[k] ?? v]));

// The concept's type suggests the card's.
const typeForConcept = (c) => ({ FORMULA: 'FORMULA', DATE: 'DATE', FACT: 'FACT', LAW: 'RULE' }[c?.type] || 'DEFINITION');

// What the student sees after flipping or answering; null for one-face cards.
function backOf(item) {
  if (item.type === 'FLASH_CARD') return item.back || null;
  if (item.type === 'MINI_QUIZ') {
    if (item.interactionType === 'SWIPE_TF') return item.correctAnswer === 'true' ? 'صح' : item.correctAnswer === 'false' ? 'خطأ' : null;
    return item.correctAnswer || item.explanation || null;
  }
  return null;
}


export default function FeedItemsPage({ subjectId }) {
  const {
    subject, feedItems, concepts, questions, units, lessons,
    addFeedItem, updateFeedItem, deleteFeedItem,
  } = useDataStore(useShallow((s) => ({
    subject: s.subject, feedItems: s.feedItems, concepts: s.concepts, questions: s.questions,
    units: s.units, lessons: s.lessons,
    addFeedItem: s.addFeedItem, updateFeedItem: s.updateFeedItem, deleteFeedItem: s.deleteFeedItem,
  })));
  const { syncFeedItem, submitForReview, deleteFeedItem: atlasDeleteFeedItem } = useAtlasSync();
  useSubjectFeedItems(subjectId);
  const inline = useLayout().isDesktop;

  const [browse, setBrowse]             = useState('lesson');   // 'lesson' | 'concept'
  const [scope, setScope]               = useState('all');      // all | none | unit:id | lesson:id | concept:id
  const [openUnit, setOpenUnit]         = useState(null);
  const [filterType, setFilterType]     = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [openId, setOpenId]             = useState(null);       // null | 'new' | card id
  const [form, setForm]                 = useState(emptyForm);

  // ── Data ──────────────────────────────────────────────────────────────────
  const items = subjectId ? feedItems.filter((f) => f.subjectId === subjectId) : feedItems;
  const subjectConcepts = concepts.filter((c) => !subjectId || c.subjectId === subjectId);
  const conceptById = useMemo(() => Object.fromEntries(subjectConcepts.map((c) => [c.id, c])), [subjectConcepts]);
  const sortedUnits = useMemo(() => [...units].sort((a, b) => a.order - b.order), [units]);
  const lessonsOf = (unitId) => lessons.filter((l) => l.unitId === unitId && !l.parentLesson).sort((a, b) => a.order - b.order);
  const lessonById = useMemo(() => Object.fromEntries(lessons.map((l) => [l.id, l])), [lessons]);
  const unitOf = (f) => f.unitId || lessonById[f.lessonId]?.unitId || null;

  const count = (key) => items.reduce((acc, f) => { if (f[key]) acc[f[key]] = (acc[f[key]] || 0) + 1; return acc; }, {});
  const perLesson  = useMemo(() => count('lessonId'), [items]);   // eslint-disable-line react-hooks/exhaustive-deps
  const perConcept = useMemo(() => count('conceptId'), [items]);  // eslint-disable-line react-hooks/exhaustive-deps
  const perUnit = (unitId) => items.filter((f) => unitOf(f) === unitId).length;
  const noLesson = items.filter((f) => !f.lessonId).length;

  const conceptsWithout = subjectConcepts.filter((c) => !perConcept[c.id]);
  const mainLessons = lessons.filter((l) => !l.parentLesson);
  const lessonsWithout = mainLessons.filter((l) => !perLesson[l.id]);

  const inScope = (f) => scope === 'all' ? true
    : scope === 'none' ? !f.lessonId
    : scope.startsWith('unit:') ? unitOf(f) === scope.slice(5)
    : scope.startsWith('lesson:') ? f.lessonId === scope.slice(7)
    : f.conceptId === scope.slice(8);
  const filtered = items.filter((f) => inScope(f)
    && (!filterType || f.type === filterType)
    && (!filterStatus || (f.atlasStatus || 'draft') === filterStatus));
  const filtering = !!(filterType || filterStatus);

  const scopeLesson  = scope.startsWith('lesson:') ? lessonById[scope.slice(7)] : null;
  const scopeConcept = scope.startsWith('concept:') ? conceptById[scope.slice(8)] : null;
  const scopeTitle = scope === 'all' ? 'كل البطاقات' : scope === 'none' ? 'بلا درس'
    : scope.startsWith('unit:') ? sortedUnits.find((u) => u.id === scope.slice(5))?.title
    : scopeLesson?.title || scopeConcept?.titleAr || '';
  // Concepts this lesson uses that have no card yet (usage from the concepts load).
  const gapConcepts = scopeLesson
    ? subjectConcepts.filter((c) => c.usage?.lessonIds?.includes(scopeLesson.id) && !perConcept[c.id])
    : [];

  const catalog = subject ? SUBJECTS_BY_ID[subject.id] : null;
  const track = catalog ? TRACK_CONFIG[catalog.track] : null;

  // ── Editing ───────────────────────────────────────────────────────────────
  const open = openId && openId !== 'new' ? items.find((f) => f.id === openId) || null : null;
  const panelOpen = inline && !!openId;

  const openCard = (item) => { setForm(formOf(item)); setOpenId(item.id); };
  const openNew = (concept = scopeConcept) => {
    const f = emptyForm();
    if (scopeLesson) { f.lessonId = scopeLesson.id; f.unitId = scopeLesson.unitId; }
    if (concept) {
      f.conceptId = concept.id;
      f.type = typeForConcept(concept);
      f.contentAr = concept.shortDefinition || '';
      f.imageUrl = concept.imageUrl || '';
    }
    setForm(f);
    setOpenId('new');
  };

  const save = () => {
    if (!form.conceptId || !form.contentAr.trim()) return;
    const data = {
      ...form,
      unitId: form.unitId || null, lessonId: form.lessonId || null,
      back: form.back || null, contentEn: form.contentEn || null, imageUrl: form.imageUrl || null,
      interactionType: form.interactionType || null, options: form.options || null,
      correctAnswer: form.correctAnswer || null, explanation: form.explanation || null,
      questionId: form.questionId || null,
    };
    if (open) {
      updateFeedItem(open.id, data);
      if (subjectId) syncFeedItem(open.id, subjectId).catch(() => {});
    } else {
      const newId = `feed_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      // subjectId on the card: without it the page's own filter hid new cards.
      addFeedItem({ ...data, id: newId, subjectId: subjectId || undefined, atlasStatus: 'draft' });
      if (subjectId) syncFeedItem(newId, subjectId).catch(() => {});
      setOpenId(newId);
    }
  };

  const remove = () => {
    if (!open) return;
    deleteFeedItem(open.id);
    if (subjectId) atlasDeleteFeedItem(open.id);
    setOpenId(null);
  };

  const detail = openId && (
    <CardEditor
      key={openId}
      card={open}
      form={form}
      setForm={setForm}
      concepts={subjectConcepts}
      units={sortedUnits}
      lessonsOf={lessonsOf}
      lessonById={lessonById}
      questions={questions.filter((q) => !q.isCheckpoint && (!subjectId || q.subjectId === subjectId))}
      subjectId={subjectId}
      dirty={!open || JSON.stringify(formOf(open)) !== JSON.stringify(form)}
      onSave={save}
      onClose={() => setOpenId(null)}
      onDelete={remove}
      onSubmitForReview={subjectId && open && (!open.atlasStatus || open.atlasStatus === 'draft')
        ? () => submitForReview(open.id, 'feedItem').catch(() => {}) : null}
      inline={inline}
    />
  );

  // ── Browse column ─────────────────────────────────────────────────────────
  const scopeBtn = (id, label, n, { indent = false, warn = false } = {}) => (
    <button key={id} type="button" onClick={() => setScope(id)} aria-current={scope === id ? 'true' : undefined}
      className={cx('w-full flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-control text-start t-label transition-colors',
        indent && 'ps-6', scope === id ? 'bg-accent-wash text-fg-accent' : 'text-fg hover:bg-hover')}>
      <span className="truncate">{label}</span>
      <span className={cx('t-caption tabular-nums shrink-0', warn ? 'text-warn' : scope === id ? '' : 'text-fg-subtle')}>{n}</span>
    </button>
  );
  const switchBrowse = (b) => { setBrowse(b); setScope('all'); };

  return (
    <EditorPage width={panelOpen ? 'full' : 'wide'}>
      <header className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div className="flex flex-col gap-1">
          {subject && <span className="t-caption text-fg-subtle">{subject.nameAr}{track ? ` · ${track.label}` : ''}</span>}
          <h1 className="t-h1 text-fg-strong">بطاقات التغذية</h1>
          <span className="t-label text-fg-muted">
            {arCount(items.length, NOUNS.card, 'لا بطاقات بعد')}
            {conceptsWithout.length > 0 && <> · <span className="text-warn">{arCount(conceptsWithout.length, NOUNS.concept)} بلا بطاقة</span></>}
            {lessonsWithout.length > 0 && <> · <span className="text-warn">{arCount(lessonsWithout.length, NOUNS.lesson)} بلا بطاقة</span></>}
          </span>
        </div>
        <Button variant="primary" onClick={() => openNew()}>+ بطاقة</Button>
      </header>

      <div className="flex flex-col lg:flex-row lg:items-start gap-6">
        <nav aria-label="تصفح البطاقات" className="hidden lg:flex w-56 shrink-0 sticky top-24 flex-col gap-0.5 max-h-[calc(100dvh-8rem)] overflow-y-auto scrollbar-none">
          <Segmented label="تصفح حسب" value={browse} onChange={switchBrowse}
            items={[{ id: 'lesson', label: 'بالدرس' }, { id: 'concept', label: 'بالمفهوم' }]} className="mb-2" />
          {scopeBtn('all', 'كل البطاقات', items.length)}
          {browse === 'lesson' ? (
            <>
              {sortedUnits.map((u, i) => {
                const isOpen = openUnit === u.id || scope === `unit:${u.id}` || lessonsOf(u.id).some((l) => scope === `lesson:${l.id}`);
                return (
                  <div key={u.id} className="flex flex-col gap-0.5">
                    <button type="button" onClick={() => { setScope(`unit:${u.id}`); setOpenUnit(u.id); }} aria-expanded={isOpen}
                      aria-current={scope === `unit:${u.id}` ? 'true' : undefined}
                      className={cx('w-full flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-control text-start t-label transition-colors',
                        scope === `unit:${u.id}` ? 'bg-accent-wash text-fg-accent' : 'text-fg hover:bg-hover')}>
                      <span className="truncate">الوحدة {i + 1} · {u.title}</span>
                      <span className="t-caption tabular-nums text-fg-subtle shrink-0">{perUnit(u.id)}</span>
                    </button>
                    {isOpen && lessonsOf(u.id).map((l) => scopeBtn(`lesson:${l.id}`, l.title, perLesson[l.id] || 0, { indent: true, warn: !perLesson[l.id] }))}
                  </div>
                );
              })}
              {noLesson > 0 && scopeBtn('none', 'بلا درس', noLesson)}
            </>
          ) : subjectConcepts.map((c) => scopeBtn(`concept:${c.id}`, c.titleAr, perConcept[c.id] || 0, { warn: !perConcept[c.id] }))}
        </nav>

        <section aria-label="البطاقات" className="flex-1 min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="hidden lg:block t-title text-fg-strong me-auto">{scopeTitle}</h2>
            {/* Below lg the browse column folds into this menu. */}
            <div className="lg:hidden max-w-full">
            <Select aria-label="الدرس أو المفهوم" value={scope} onChange={(e) => setScope(e.target.value)} className="w-auto max-w-full">
              <option value="all">كل البطاقات</option>
              {sortedUnits.map((u, i) => (
                <optgroup key={u.id} label={`الوحدة ${i + 1} · ${u.title}`}>
                  <option value={`unit:${u.id}`}>كل الوحدة ({perUnit(u.id)})</option>
                  {lessonsOf(u.id).map((l) => <option key={l.id} value={`lesson:${l.id}`}>{l.title} ({perLesson[l.id] || 0})</option>)}
                </optgroup>
              ))}
              {subjectConcepts.length > 0 && (
                <optgroup label="المفاهيم">
                  {subjectConcepts.map((c) => <option key={c.id} value={`concept:${c.id}`}>{c.titleAr} ({perConcept[c.id] || 0})</option>)}
                </optgroup>
              )}
            </Select>
            </div>
            <Select aria-label="النوع" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="w-auto">
              <option value="">النوع: الكل</option>
              {Object.keys(FEED_ITEM_TYPES).map((k) => <option key={k} value={FEED_ITEM_TYPES[k]}>{FEED_ITEM_TYPE_CONFIG[k].label}</option>)}
            </Select>
            <Select aria-label="الحالة" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-auto">
              <option value="">الحالة: الكل</option>
              {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </div>

          {gapConcepts.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 rounded-control border border-warn-border bg-warn-surface t-label">
              <span className="text-fg">{gapConcepts.length === 1 ? 'مفهوم في هذا الدرس بلا بطاقة:' : `${gapConcepts.length} مفاهيم في هذا الدرس بلا بطاقة:`}</span>
              {gapConcepts.slice(0, 4).map((c) => (
                <button key={c.id} type="button" onClick={() => openNew(c)} className="text-fg-accent hover:underline">+ {c.titleAr}</button>
              ))}
            </div>
          )}
          {scopeConcept && !perConcept[scopeConcept.id] && (
            <div className="flex flex-wrap items-center gap-3 px-3 py-2.5 rounded-control border border-warn-border bg-warn-surface t-label">
              <span className="text-fg">لا بطاقة لهذا المفهوم بعد.</span>
              <button type="button" onClick={() => openNew(scopeConcept)} className="text-fg-accent hover:underline">+ بطاقة له</button>
            </div>
          )}

          {filtering && (
            <div className="flex items-center justify-between px-1 t-caption text-fg-subtle">
              <span>{filtered.length} من {items.length}</span>
              <button type="button" className="text-fg-accent hover:underline" onClick={() => { setFilterType(''); setFilterStatus(''); }}>مسح التصفية</button>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState icon={Smartphone}
              title={items.length === 0 ? 'لا توجد بطاقات بعد' : filtering ? 'لا نتائج مطابقة' : 'لا بطاقات هنا'}
              description={items.length === 0
                ? 'البطاقة مراجعة سريعة لمفهوم واحد، يقلّبها الطالب في تطبيق بشير.'
                : filtering ? 'قلّل التصفية أو اختر درساً آخر.' : 'أضف بطاقة لمفهوم من هذا الدرس.'}
              action={!filtering ? <Button variant="primary" onClick={() => openNew()}>+ بطاقة</Button> : null} />
          ) : (
            <>
              <p className="t-caption text-fg-subtle px-1">الوجه والظهر معاً، كما يقلّبها الطالب</p>
              <div role="list" className={cx('grid gap-3', panelOpen ? 'grid-cols-1' : 'sm:grid-cols-2')}>
                {filtered.map((f) => (
                  <FeedCard key={f.id} item={f} concept={conceptById[f.conceptId]} selected={openId === f.id} onOpen={() => openCard(f)} />
                ))}
              </div>
            </>
          )}
        </section>

        {inline && detail}
      </div>

      {!inline && openId && <Drawer onClose={() => setOpenId(null)} labelledBy="feed-card-title" size="lg">{detail}</Drawer>}
    </EditorPage>
  );
}

// ─── A card, both faces ───────────────────────────────────────────────────────
function FeedCard({ item, concept, selected, onOpen }) {
  const back = backOf(item);
  return (
    <button type="button" role="listitem" onClick={onOpen} aria-current={selected ? 'true' : undefined}
      className={cx('text-start flex flex-col gap-2 p-4 rounded-card border transition-colors',
        selected ? 'border-line-accent bg-accent-wash' : 'border-line bg-raised hover:border-line-strong')}>
      <span className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center h-6 px-2 rounded-chip border border-line-strong t-caption text-fg shrink-0">
          {FEED_ITEM_TYPE_CONFIG[item.type]?.label || item.type}
        </span>
        <span className="t-caption text-fg-subtle truncate">{concept?.titleAr || 'بلا مفهوم'}</span>
        {item.imageUrl && <ImageIcon size={14} className="text-fg-subtle shrink-0" aria-label="فيها صورة" />}
        <span className="ms-auto shrink-0"><StatusBadge status={item.atlasStatus || 'draft'} /></span>
      </span>
      <span className="t-ui font-semibold text-fg-strong line-clamp-3">{item.contentAr || 'بلا نص'}</span>
      {back && <span className="pt-2 border-t border-dashed border-line t-label text-fg-muted line-clamp-3">{back}</span>}
    </button>
  );
}

// A textarea with its length in the corner; Field's id and aria reach the textarea.
function CountedTextarea({ value, className, ...rest }) {
  return (
    <div className="relative">
      <Textarea rows={3} value={value} className={cx('pb-7', className)} {...rest} />
      <CardCounter text={value} />
    </div>
  );
}

// ─── Editor: beside the list ──────────────────────────────────────────────────
function CardEditor({
  card, form, setForm, concepts, units, lessonsOf, lessonById, questions, subjectId,
  dirty, onSave, onClose, onDelete, onSubmitForReview, inline,
}) {
  const [picking, setPicking] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const quiz = form.type === 'MINI_QUIZ';
  const flash = form.type === 'FLASH_CARD';
  const guide = useGuide();
  const concept = concepts.find((c) => c.id === form.conceptId);
  const lesson = lessonById[form.lessonId];
  const canSave = !!form.conceptId && !!form.contentAr.trim() && (!flash || !!form.back?.trim()) && dirty;

  return (
    <aside aria-labelledby="feed-card-title"
      className={cx('flex flex-col min-h-0', !inline && 'h-full',
        inline && 'w-[30rem] shrink-0 sticky top-24 h-[calc(100dvh-12rem)] rounded-card border border-line-strong bg-raised overflow-hidden')}>
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-line">
        <div className="flex flex-col gap-0.5">
          <h2 id="feed-card-title" className="t-title text-fg-strong">{card ? 'تعديل البطاقة' : 'بطاقة جديدة'}</h2>
          {card && (
            <span className="flex items-center gap-2 t-caption text-fg-subtle">
              <StatusBadge status={card.atlasStatus || 'draft'} />{dirty ? 'تعديلات لم تُحفظ' : 'محفوظ'}
            </span>
          )}
        </div>
        <IconButton icon={X} size="sm" label="إغلاق" onClick={onClose} />
      </div>

      <div className="flex flex-col gap-4 p-4 overflow-y-auto min-h-0 flex-1">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="t-label text-fg-muted mb-1.5">النوع</legend>
          <div role="radiogroup" aria-label="نوع البطاقة" className="flex flex-wrap gap-1.5">
            {Object.keys(FEED_ITEM_TYPES).map((k) => {
              const value = FEED_ITEM_TYPES[k];
              const on = form.type === value;
              return (
                <button key={k} type="button" role="radio" aria-checked={on}
                  onClick={() => setForm((f) => ({ ...f, type: value, interactionType: value === 'MINI_QUIZ' ? f.interactionType : '' }))}
                  className={cx('h-8 px-3 rounded-chip border t-label transition-colors',
                    on ? 'bg-accent-wash border-line-accent text-fg-accent' : 'border-line-strong text-fg hover:bg-hover')}>
                  {FEED_ITEM_TYPE_CONFIG[k].label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="الدرس" why={guide.explain('feed.lessonId')}>
            <Select value={form.lessonId} onChange={(e) => {
              const l = lessonById[e.target.value];
              setForm((f) => ({ ...f, lessonId: e.target.value, unitId: l?.unitId || '' }));
            }}>
              <option value="">بلا درس</option>
              {units.map((u, i) => (
                <optgroup key={u.id} label={`الوحدة ${i + 1} · ${u.title}`}>
                  {lessonsOf(u.id).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="المفهوم" required>
            <Select value={form.conceptId} onChange={set('conceptId')}>
              <option value="">اختر المفهوم…</option>
              {concepts.map((c) => <option key={c.id} value={c.id}>{c.titleAr}</option>)}
            </Select>
          </Field>
        </div>

        {guide.on && (
          <p className="t-caption text-fg-muted -mb-2">
            <span className={concept ? 'text-success' : 'text-warn'}>◆ {concept?.titleAr || 'بلا مفهوم'}</span>
            {' · '}{lesson ? `من درس «${lesson.title}»` : <span className="text-warn">بلا درس</span>}
          </p>
        )}
        <Field label={quiz ? 'السؤال' : 'الوجه'} required why={guide.explain('feed.contentAr')}>
          {guide.on ? (
            <CountedTextarea value={form.contentAr} onChange={set('contentAr')}
              placeholder={quiz ? 'اكتب السؤال كما يراه الطالب…' : flash ? 'ما يراه الطالب أولاً…' : 'ما يظهر للطالب على البطاقة…'} />
          ) : (
            <Textarea value={form.contentAr} onChange={set('contentAr')} rows={3}
              placeholder={quiz ? 'اكتب السؤال كما يراه الطالب…' : flash ? 'ما يراه الطالب أولاً…' : 'ما يظهر للطالب على البطاقة…'} />
          )}
        </Field>

        {flash && (
          <Field label="الظهر" required hint="يظهر حين يقلب الطالب البطاقة">
            <Textarea value={form.back} onChange={set('back')} rows={3} placeholder="الإجابة أو التعريف…" />
          </Field>
        )}

        {quiz && (
          <>
            <Field label="طريقة الإجابة">
              <Select value={form.interactionType} onChange={set('interactionType')}>
                <option value="">اختر…</option>
                {Object.keys(INTERACTION_TYPES).map((k) => <option key={k} value={INTERACTION_TYPES[k]}>{INTERACTION_TYPE_CONFIG[k].label}</option>)}
              </Select>
            </Field>
            {form.interactionType === 'SWIPE_TF' && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="t-label text-fg-muted mb-1.5">الإجابة الصحيحة</legend>
                <div role="radiogroup" className="flex gap-2">
                  {[['true', 'صح'], ['false', 'خطأ']].map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={form.correctAnswer === v}
                      onClick={() => setForm((f) => ({ ...f, correctAnswer: v }))}
                      className={cx('flex-1 h-10 rounded-control border t-label transition-colors',
                        form.correctAnswer === v ? 'bg-accent-wash border-line-accent text-fg-accent' : 'border-line-strong text-fg hover:bg-hover')}>
                      {l}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {form.interactionType === 'MCQ' && (
              <>
                <Field label="الخيارات" hint="كل سطر خيار">
                  <Textarea value={form.options} onChange={set('options')} rows={4} placeholder={'الخيار الأول\nالخيار الثاني\nالخيار الثالث'} />
                </Field>
                <Field label="الإجابة الصحيحة" hint="انسخ الخيار كما كتبته">
                  <Input value={form.correctAnswer} onChange={set('correctAnswer')} />
                </Field>
              </>
            )}
            <Field label="التفسير" hint="يظهر بعد الإجابة">
              <Textarea value={form.explanation} onChange={set('explanation')} rows={2} />
            </Field>
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="t-label text-fg-muted">صورة · اختيارية</span>
          {form.imageUrl ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={form.imageUrl} alt="" className="w-20 h-14 object-cover rounded-control border border-line" />
              <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>غيّرها</Button>
              <Button variant="ghost" size="sm" onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}>أزلها</Button>
            </div>
          ) : (
            <Button variant="secondary" icon={ImageIcon} onClick={() => setPicking(true)} className="w-fit">اختر من المكتبة</Button>
          )}
        </div>

        <details className="group rounded-control border border-line">
          <summary className="cursor-pointer px-3 py-2.5 t-label text-fg-muted select-none">تفاصيل أكثر</summary>
          <div className="flex flex-col gap-3 px-3 pb-3">
            <Field label="الأولوية" hint="الأعلى يظهر للطالب أولاً">
              <Select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) }))}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
            {questions.length > 0 && (
              <Field label="سؤال مرتبط من البنك">
                <Select value={form.questionId} onChange={set('questionId')}>
                  <option value="">لا يوجد</option>
                  {questions.map((q) => <option key={q.id} value={q.id}>{(q.textAr || '').slice(0, 70)}</option>)}
                </Select>
              </Field>
            )}
            <Field label="النص بالإنجليزية">
              <Input value={form.contentEn} onChange={set('contentEn')} dir="ltr" />
            </Field>
          </div>
        </details>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-line">
        <Button variant="primary" onClick={onSave} disabled={!canSave} className="flex-1 min-w-28">
          {card ? 'حفظ التعديلات' : 'إضافة البطاقة'}
        </Button>
        {onSubmitForReview && !dirty && <Button variant="secondary" icon={Send} onClick={onSubmitForReview}>أرسل للمراجعة</Button>}
        {card && (
          <ConfirmButton variant="ghost" title="حذف هذه البطاقة؟" description="تختفي من تغذية الطلاب." onConfirm={onDelete} align="end">
            حذف
          </ConfirmButton>
        )}
      </div>

      {picking && (
        <MediaPicker type="IMAGE" subjectId={subjectId}
          onSelect={(m) => { setForm((f) => ({ ...f, imageUrl: m.url })); setPicking(false); }}
          onClose={() => setPicking(false)} />
      )}
    </aside>
  );
}
