'use client';
import EditorPage from '@/components/editor/layout/EditorPage';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import { useLayout } from '@/hooks/useBreakpoint';
import { CONCEPT_TYPES, CONCEPT_TYPE_CONFIG } from '@/shared/constants';
import { SUBJECTS_BY_ID, TRACK_CONFIG } from '@/shared/curriculum';
import { Button, ConfirmButton, EmptyState, Field, IconButton, Input, Select, Textarea, cx } from '@/components/ui';
import Drawer from '@/components/ui/Drawer';
import StatusBadge from '@/components/editor/shared/StatusBadge';
import { useGuide } from '@/components/editor/guide/useGuide';
import { Lightbulb, Search, Send, X } from 'lucide-react';
import { NOUNS, arCount } from '@/lib/arCount';

// ─── ConceptsPage ─────────────────────────────────────────────────────────────
// UI pass U4 (canvas «Concepts · proposed»):
//   1. the list comes first; the type pills, stats strip and tag cloud fold
//      into two menus (النوع, الوسم) and one «تحتاج عملاً» toggle
//   2. each concept says where it is used — lessons, questions, feed cards —
//      and what is missing (no card, not in any lesson)
//   3. readable sizes; the type is a word, not a coloured icon and stripe
//   4. list + detail: the concept opens beside the list (a drawer on narrower
//      screens) instead of a modal
// Lesson and feed usage come with the concepts load (?usage=1); question
// counts from the questions already loaded. No extra request.

const emptyForm = () => ({
  titleAr: '', titleEn: '', type: 'DEFINITION',
  definition: '', shortDefinition: '', formula: '',
  tagIds: [], difficulty: 1,
});

const formOf = (c) => ({
  titleAr:         c.titleAr         || '',
  titleEn:         c.titleEn         || '',
  type:            c.type            || 'DEFINITION',
  definition:      c.definition      || '',
  shortDefinition: c.shortDefinition || '',
  formula:         c.formula         || '',
  tagIds:          c.tagIds          || [],
  difficulty:      c.difficulty      || 1,
});

const lessonsWord   = (n) => arCount(n, NOUNS.lesson);
const questionsWord = (n) => arCount(n, NOUNS.question);
const cardsWord     = (n) => arCount(n, NOUNS.card);

export default function ConceptsPage({ subjectId }) {
  const { subject, concepts, tags, lessons, questions, addConcept, updateConcept, deleteConcept, addTag } = useDataStore(
    useShallow((s) => ({
      subject: s.subject, concepts: s.concepts, tags: s.tags, lessons: s.lessons, questions: s.questions,
      addConcept: s.addConcept, updateConcept: s.updateConcept, deleteConcept: s.deleteConcept, addTag: s.addTag,
    })),
  );
  const { syncConcept, syncTag, submitForReview, deleteConcept: atlasDeleteConcept } = useAtlasSync();
  const inline = useLayout().isDesktop;

  // null = nothing open; 'new' = a new concept; otherwise a concept id.
  const [openId, setOpenId]         = useState(null);
  const [form, setForm]             = useState(emptyForm);
  const [filterType, setFilterType] = useState('');
  const [filterTag, setFilterTag]   = useState('');
  const [needsWork, setNeedsWork]   = useState(false);
  const [search, setSearch]         = useState('');

  const subjectConcepts = concepts.filter((c) => !subjectId || c.subjectId === subjectId);
  const lessonTitle = useMemo(() => Object.fromEntries(lessons.map((l) => [l.id, l.title])), [lessons]);
  const questionCount = useMemo(() => questions.reduce((acc, q) => {
    if (q.isCheckpoint) return acc;
    for (const id of q.conceptIds || []) acc[id] = (acc[id] || 0) + 1;
    return acc;
  }, {}), [questions]);

  // usage is null when the concepts came from an older cache — say nothing then.
  const gapsOf = (c) => c.usage ? { noCard: !c.usage.feed, unused: !c.usage.lessonIds.length } : { noCard: false, unused: false };
  const needsWorkOf = (c) => { const g = gapsOf(c); return g.noCard || g.unused; };
  const noCardCount = subjectConcepts.filter((c) => gapsOf(c).noCard).length;
  const unusedCount = subjectConcepts.filter((c) => gapsOf(c).unused).length;
  const workCount   = subjectConcepts.filter(needsWorkOf).length;

  const term = search.trim().toLowerCase();
  const filtered = subjectConcepts.filter((c) =>
    (!filterType || c.type === filterType)
    && (!filterTag || c.tagIds?.includes(filterTag))
    && (!needsWork || needsWorkOf(c))
    && (!term || c.titleAr?.toLowerCase().includes(term) || c.titleEn?.toLowerCase().includes(term)));
  const filtering = !!(filterType || filterTag || needsWork || term);

  const catalog = subject ? SUBJECTS_BY_ID[subject.id] : null;
  const track = catalog ? TRACK_CONFIG[catalog.track] : null;
  const open = openId === 'new' ? null : subjectConcepts.find((c) => c.id === openId) || null;
  const usedTypes = Object.keys(CONCEPT_TYPES).filter((k) => subjectConcepts.some((c) => c.type === k));

  const openConcept = (c) => { setForm(formOf(c)); setOpenId(c.id); };
  const openNew = () => { setForm(emptyForm()); setOpenId('new'); };
  const close = () => setOpenId(null);

  const save = () => {
    if (!form.titleAr.trim()) return;
    if (open) {
      updateConcept(open.id, form);
      if (subjectId) syncConcept(open.id, subjectId).catch(() => {});
    } else {
      const newId = `concept_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
      addConcept({ ...form, id: newId, subjectId: subjectId || undefined, usage: { lessonIds: [], feed: 0 } });
      if (subjectId) syncConcept(newId, subjectId).catch(() => {});
      setOpenId(newId);
    }
  };

  const remove = () => {
    if (!open) return;
    deleteConcept(open.id);
    if (subjectId) atlasDeleteConcept(open.id);
    close();
  };

  const addNewTag = (name) => {
    const newId = `tag_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    addTag({ nameAr: name, id: newId });
    if (subjectId) syncTag(newId, subjectId).catch(() => {});
    setForm((f) => ({ ...f, tagIds: [...f.tagIds, newId] }));
  };

  const detail = openId && (
    <ConceptDetail
      key={openId}
      concept={open}
      form={form}
      setForm={setForm}
      tags={tags}
      lessonTitle={lessonTitle}
      questions={open ? questionCount[open.id] || 0 : 0}
      dirty={!open || JSON.stringify(formOf(open)) !== JSON.stringify(form)}
      onSave={save}
      onClose={close}
      onDelete={remove}
      onAddTag={addNewTag}
      onSubmitForReview={subjectId && open && (!open.atlasStatus || open.atlasStatus === 'draft')
        ? () => submitForReview(open.id, 'concept').catch(() => {}) : null}
      inline={inline}
    />
  );

  return (
    <EditorPage width={inline && openId ? 'wide' : 'content'}>
      <header className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div className="flex flex-col gap-1">
          {subject && <span className="t-caption text-fg-subtle">{subject.nameAr}{track ? ` · ${track.label}` : ''}</span>}
          <h1 className="t-h1 text-fg-strong">المفاهيم</h1>
          <span className="t-label text-fg-muted">
            {arCount(subjectConcepts.length, NOUNS.concept, 'لا مفاهيم بعد')}
            {noCardCount > 0 && <> · <span className="text-warn">{noCardCount} بلا بطاقة تغذية</span></>}
            {unusedCount > 0 && <> · <span className="text-warn">{unusedCount} غير مستعملة في أي درس</span></>}
          </span>
        </div>
        <Button variant="primary" onClick={openNew}>+ مفهوم جديد</Button>
      </header>

      <div className="flex flex-col lg:flex-row lg:items-start gap-6">
        <section aria-label="قائمة المفاهيم" className="flex-1 min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex-1 min-w-52">
              <span className="sr-only">ابحث في المفاهيم</span>
              <Search size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-fg-subtle" aria-hidden="true" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث في المفاهيم…" className="ps-9" />
            </label>
            <Select aria-label="النوع" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="w-auto">
              <option value="">النوع: الكل</option>
              {usedTypes.map((k) => <option key={k} value={k}>{CONCEPT_TYPE_CONFIG[k]?.label}</option>)}
            </Select>
            {tags.length > 0 && (
              <Select aria-label="الوسم" value={filterTag} onChange={(e) => setFilterTag(e.target.value)} className="w-auto">
                <option value="">الوسم: الكل</option>
                {tags.map((t) => <option key={t.id} value={t.id}>{t.nameAr}</option>)}
              </Select>
            )}
            {workCount > 0 && (
              <button type="button" aria-pressed={needsWork} onClick={() => setNeedsWork((v) => !v)}
                className={cx('inline-flex items-center gap-1.5 h-10 px-3 rounded-control border t-label transition-colors',
                  needsWork ? 'bg-accent-wash border-line-accent text-fg-accent' : 'border-line-strong text-fg hover:bg-hover')}>
                تحتاج عملاً <span className="t-caption tabular-nums text-warn">{workCount}</span>
              </button>
            )}
          </div>

          {filtering && (
            <div className="flex items-center justify-between px-1 t-caption text-fg-subtle">
              <span>{filtered.length} من {subjectConcepts.length}</span>
              <button type="button" className="text-fg-accent hover:underline"
                onClick={() => { setFilterType(''); setFilterTag(''); setNeedsWork(false); setSearch(''); }}>مسح التصفية</button>
            </div>
          )}

          {filtered.length === 0 ? (
            <EmptyState icon={Lightbulb}
              title={subjectConcepts.length === 0 ? 'لا توجد مفاهيم بعد' : 'لا نتائج مطابقة'}
              description={subjectConcepts.length === 0 ? 'المفهوم يربط الدرس بأسئلته وبطاقات التغذية. ابدأ بأول مفهوم في الوحدة الأولى.' : 'جرّب كلمة أخرى أو قلّل التصفية.'}
              action={subjectConcepts.length === 0 ? <Button variant="primary" onClick={openNew}>أضف أول مفهوم</Button> : null} />
          ) : (
            <div role="list" className="rounded-card border border-line bg-raised overflow-hidden">
              {filtered.map((c, i) => {
                const g = gapsOf(c);
                const nLessons = c.usage?.lessonIds.length || 0;
                const nQuestions = questionCount[c.id] || 0;
                return (
                  <button key={c.id} type="button" role="listitem" onClick={() => openConcept(c)}
                    aria-current={openId === c.id ? 'true' : undefined}
                    className={cx('w-full text-start flex flex-col gap-1 px-4 py-3 transition-colors', i > 0 && 'border-t border-line',
                      openId === c.id ? 'bg-accent-wash' : 'hover:bg-hover')}>
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="t-ui font-semibold text-fg-strong truncate">{c.titleAr || 'بلا عنوان'}</span>
                      <span className="inline-flex items-center h-6 px-2 rounded-chip border border-line-strong t-caption text-fg shrink-0">
                        {CONCEPT_TYPE_CONFIG[c.type]?.label || c.type}
                      </span>
                      {c.atlasStatus && c.atlasStatus !== 'draft' && <span className="ms-auto shrink-0"><StatusBadge status={c.atlasStatus} /></span>}
                    </span>
                    <span className="t-caption text-fg-muted">
                      {!c.usage ? questionsWord(nQuestions) : <>
                        {g.unused ? <span className="text-warn">غير مستعمل في أي درس</span> : lessonsWord(nLessons)}
                        {' · '}{nQuestions ? questionsWord(nQuestions) : 'بلا أسئلة'}
                        {' · '}{g.noCard ? <span className="text-warn">بلا بطاقة</span> : cardsWord(c.usage.feed)}
                      </>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {inline && detail}
      </div>

      {!inline && openId && (
        <Drawer onClose={close} labelledBy="concept-detail-title" size="lg">{detail}</Drawer>
      )}
    </EditorPage>
  );
}

// ─── Detail: read and edit beside the list ────────────────────────────────────
function ConceptDetail({
  concept, form, setForm, tags, lessonTitle, questions, dirty,
  onSave, onClose, onDelete, onAddTag, onSubmitForReview, inline,
}) {
  const [newTag, setNewTag] = useState('');
  const guide = useGuide();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleTag = (id) => setForm((f) => ({ ...f, tagIds: f.tagIds.includes(id) ? f.tagIds.filter((t) => t !== id) : [...f.tagIds, id] }));
  const usage = concept?.usage;
  const lessonNames = (usage?.lessonIds || []).map((id) => [id, lessonTitle[id]]).filter(([, t]) => t);

  const levelField = (
    <Field label="المستوى">
      <Select value={form.difficulty} onChange={(e) => setForm((f) => ({ ...f, difficulty: Number(e.target.value) }))}>
        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>مستوى {n}</option>)}
      </Select>
    </Field>
  );
  const shortField = (
    <Field label="تعريف مختصر" hint={guide.on ? 'يُملأ به وجه البطاقة الجديدة' : 'جملة واحدة · تظهر في بطاقات التغذية'}>
      <Input value={form.shortDefinition} onChange={set('shortDefinition')} placeholder="جملة واحدة تلخّص المفهوم…" />
    </Field>
  );
  const tagsField = (
    <fieldset className="flex flex-col gap-2">
      <legend className="t-label text-fg-muted mb-1.5">الوسوم</legend>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => {
            const on = form.tagIds.includes(t.id);
            return (
              <button key={t.id} type="button" aria-pressed={on} onClick={() => toggleTag(t.id)}
                className={cx('h-7 px-2.5 rounded-chip border t-caption transition-colors',
                  on ? 'bg-accent-wash border-line-accent text-fg-accent' : 'border-line-strong text-fg-muted hover:bg-hover')}>
                {t.nameAr}
              </button>
            );
          })}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newTag.trim()) { onAddTag(newTag.trim()); setNewTag(''); } }}>
        <Input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="وسم جديد…" aria-label="وسم جديد" className="flex-1" />
        <Button type="submit" variant="secondary" disabled={!newTag.trim()}>+ وسم</Button>
      </form>
    </fieldset>
  );

  return (
    <aside aria-labelledby="concept-detail-title"
      className={cx('flex flex-col min-h-0', !inline && 'h-full', inline && 'lg:w-[32rem] shrink-0 sticky top-24 h-[calc(100dvh-12rem)] rounded-card border border-line-strong bg-raised overflow-hidden')}>
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-line">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h2 id="concept-detail-title" className="t-title text-fg-strong truncate">{concept ? (form.titleAr || 'بلا عنوان') : 'مفهوم جديد'}</h2>
          {concept && (
            <span className="flex items-center gap-2 t-caption text-fg-subtle">
              <StatusBadge status={concept.atlasStatus || 'draft'} />
              {dirty ? 'تعديلات لم تُحفظ' : 'محفوظ'}
            </span>
          )}
        </div>
        <IconButton icon={X} size="sm" label="إغلاق" onClick={onClose} />
      </div>

      <div className="flex flex-col gap-4 p-4 overflow-y-auto min-h-0 flex-1">
        {concept && (
          <ul aria-label="أين يُستعمل" className="flex flex-col sm:flex-row gap-2">
            <UseTile label={!usage ? 'الدروس' : usage.lessonIds.length ? lessonsWord(usage.lessonIds.length) : 'بلا دروس'} warn={usage && !usage.lessonIds.length}>
              {!usage ? 'يظهر بعد إعادة التحميل'
                : !usage.lessonIds.length ? 'لا يذكره أي درس'
                : <>تذكره {lessonNames.slice(0, 1).map(([id, t]) => <Link key={id} href={`/editor/lessons/${id}`} className="text-fg-accent hover:underline">{t}</Link>)}
                    {lessonNames.length > 1 && `، +${lessonNames.length - 1}`}</>}
            </UseTile>
            <UseTile label={questionsWord(questions)} warn={!questions}>
              <Link href="/editor/quizbank" className="text-fg-accent hover:underline">{questions ? 'افتح البنك' : 'أضف سؤالاً'}</Link>
            </UseTile>
            <UseTile label={usage ? (usage.feed ? cardsWord(usage.feed) : 'بلا بطاقة') : 'بطاقات التغذية'} warn={usage && !usage.feed}>
              <Link href="/editor/feeds" className="text-fg-accent hover:underline">{usage?.feed ? 'افتح البطاقات' : '+ بطاقة'}</Link>
            </UseTile>
          </ul>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="العنوان" required why={guide.explain('concept.titleAr')}>
            <Input value={form.titleAr} onChange={set('titleAr')} placeholder="مثال: الصورة الجوية" autoFocus={!concept} />
          </Field>
          <Field label="بالإنجليزية">
            <Input value={form.titleEn} onChange={set('titleEn')} placeholder="Aerial photograph" dir="ltr" />
          </Field>
          <Field label="النوع">
            <Select value={form.type} onChange={set('type')}>
              {Object.keys(CONCEPT_TYPES).map((k) => <option key={k} value={k}>{CONCEPT_TYPE_CONFIG[k].label}</option>)}
            </Select>
          </Field>
          {!guide.on && levelField}
        </div>

        <Field label="التعريف الكامل">
          <Textarea value={form.definition} onChange={set('definition')} rows={4} placeholder="التعريف أو الشرح كما يقرؤه الطالب…" />
        </Field>
        {!guide.on && shortField}
        {(form.type === 'FORMULA' || form.type === 'LAW') && (
          <Field label="الصيغة">
            <Input value={form.formula} onChange={set('formula')} placeholder="F = ma" dir="ltr" className="font-mono" />
          </Field>
        )}

        {!guide.on ? tagsField : (
          <details className="rounded-control border border-line">
            <summary className="cursor-pointer select-none px-3 py-2.5 t-label text-fg-muted">متقدم · لا يستعمله بشير حالياً</summary>
            <div className="flex flex-col gap-3 px-3 pb-3">
              {levelField}
              {shortField}
              {tagsField}
            </div>
          </details>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-line mt-auto">
        <Button variant="primary" onClick={onSave} disabled={!form.titleAr.trim() || !dirty} className="flex-1 min-w-28">
          {concept ? 'حفظ التعديلات' : 'إضافة المفهوم'}
        </Button>
        {onSubmitForReview && !dirty && <Button variant="secondary" icon={Send} onClick={onSubmitForReview}>أرسل للمراجعة</Button>}
        {concept && (
          <ConfirmButton variant="ghost" title="حذف هذا المفهوم؟" description="يُفصل عن الدروس والأسئلة التي تذكره." onConfirm={onDelete} align="end">
            حذف
          </ConfirmButton>
        )}
      </div>
    </aside>
  );
}

function UseTile({ label, warn, children }) {
  return (
    <li className="flex-1 flex flex-col gap-0.5 px-3 py-2.5 rounded-control bg-sunken">
      <span className={cx('t-label', warn ? 'text-warn' : 'text-fg-strong')}>{label}</span>
      <span className="t-caption text-fg-muted">{children}</span>
    </li>
  );
}
