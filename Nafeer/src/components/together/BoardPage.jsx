'use client';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, BookOpen, Check, ClipboardList, Code2, ExternalLink, Eye, Hand, Image as ImageIcon, Send, Sparkles, Undo2, X } from 'lucide-react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { lessonHref } from '@/components/editor/layout/nav';
import LessonPreviewModal from '@/components/editor/lesson/LessonPreviewModal';
import { Badge, Button, Card, ConfirmButton, Dialog, EmptyState, Field, Input, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { fromServerBlock, fromServerSection } from '@/lib/editorSync';
import { formatRelative } from '@/lib/format';
import { SUBJECTS_CATALOG } from '@/shared/curriculum';
import LogWorkDialog from './LogWorkDialog';

// ─── «اللوحة» (docs/together.md C3) ───────────────────────────────────────────
// Small, specific asks between teams, and bridges between subjects. Read once
// when the page opens; every action answers with the board read again.

const STATUS = {
  open:      { label: 'مفتوح', tone: 'special' },
  taken:     { label: 'مأخوذ', tone: 'neutral' },
  delivered: { label: 'سُلّم', tone: 'info' },
};

async function call(body) {
  const res = await fetch('/api/board', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
  return json.data;
}

function NeedCard({ need, mySubject, onAct, onRead }) {
  const s = STATUS[need.status];
  const ownSubject = need.subjectId === mySubject;
  // A widget is written, tried and reviewed on its own page (C5).
  const widget = need.kind === 'widget';
  const workshop = `/editor/board/widget/${need.id}`;
  return (
    <li className="flex flex-col gap-2.5 p-4 rounded-card border border-line bg-surface">
      <span className="flex items-center gap-2 flex-wrap">
        <Badge size="sm" tone="accent">{need.label}</Badge>
        <span className="t-caption text-fg-muted">{need.subject}</span>
        {need.forMe && need.status === 'open' && <Badge size="sm" tone="special" icon={Sparkles}>يناسب مهاراتك</Badge>}
        <span className="flex-1" />
        <Badge size="sm" tone={s.tone}>{s.label}</Badge>
      </span>
      <p className="read t-body text-fg-strong whitespace-pre-line">{need.text}</p>
      {need.sketch && (
        <a href={need.sketch} target="_blank" rel="noreferrer" dir="ltr" className="t-caption text-fg-accent underline underline-offset-2 break-all inline-flex items-center gap-1">
          <ExternalLink size={12} aria-hidden="true" />{need.sketch}
        </a>
      )}
      <span className="t-caption text-fg-subtle">
        في درس «{need.lessonTitle}»{need.postedBy ? ` · طلبه ${need.mine ? 'أنت' : need.postedBy}` : ''} · {formatRelative(need.at)}
        {need.takenBy && need.status !== 'open' ? ` · ${need.taker ? 'معك' : `مع ${need.takenBy}`}` : ''}
      </span>

      {need.returnNote && need.status === 'taken' && (
        <p className="t-caption text-warn border-s-2 border-line-accent ps-2">أُعيد: {need.returnNote}</p>
      )}
      {need.status === 'delivered' && (
        <div className="flex flex-col gap-1.5 p-3 rounded-control bg-sunken">
          <span className="t-caption text-fg-muted">ما سلّمه {need.taker ? 'أنت' : need.takenBy}:</span>
          <p className="read t-body text-fg whitespace-pre-line">{need.delivery}</p>
          {need.link && (
            <a href={need.link} target="_blank" rel="noreferrer" dir="ltr" className="t-caption text-fg-accent underline underline-offset-2 break-all inline-flex items-center gap-1">
              <ExternalLink size={12} aria-hidden="true" />{need.link}
            </a>
          )}
        </div>
      )}

      <span className="flex items-center gap-2 flex-wrap">
        {ownSubject
          ? <Button as={Link} href={lessonHref(need.lessonId)} size="sm" variant="ghost" icon={Eye}>افتح الدرس</Button>
          : <Button size="sm" variant="ghost" icon={Eye} onClick={() => onRead(need)}>اقرأ الدرس</Button>}
        <span className="flex-1" />
        {need.can.close && (
          <ConfirmButton size="sm" variant="ghost" tone="danger" confirmLabel="أغلقه" align="start"
            title="إغلاق الطلب؟" description="يختفي من اللوحة. لا يُذكر أحد على الدرس."
            onConfirm={() => onAct({ action: 'close', id: need.id })}>أغلق</ConfirmButton>
        )}
        {need.taker && need.status === 'taken' && (
          <>
            <Button size="sm" variant="ghost" icon={Undo2} onClick={() => onAct({ action: 'release', id: need.id })}>أعده للوحة</Button>
            {widget
              ? <Button as={Link} href={workshop} size="sm" variant="primary" icon={Code2}>اكتب التجربة</Button>
              : <Button size="sm" variant="primary" icon={Send} onClick={() => onAct({ open: 'deliver', need })}>سلّم</Button>}
          </>
        )}
        {need.can.take && (
          <Button size="sm" variant="primary" icon={Hand} onClick={() => onAct({ action: 'take', id: need.id })}>آخذه</Button>
        )}
        {need.can.decide && widget && (
          <Button as={Link} href={workshop} size="sm" variant="primary" icon={Code2}>جرّبها وراجعها</Button>
        )}
        {need.can.decide && !widget && (
          <>
            <Button size="sm" variant="ghost" icon={Undo2} onClick={() => onAct({ open: 'return', need })}>أعده بملاحظة</Button>
            <Button size="sm" variant="primary" icon={Check} onClick={() => onAct({ action: 'decide', id: need.id, decision: 'accept' })}>
              اقبله واذكره في الدرس
            </Button>
          </>
        )}
      </span>
    </li>
  );
}

function ImageCard({ r, onAct }) {
  return (
    <li className="flex flex-col gap-2 p-4 rounded-card border border-line bg-surface">
      <span className="flex items-center gap-2">
        <Badge size="sm" tone="accent" icon={ImageIcon}>صورة</Badge>
        <span className="t-caption text-fg-muted">{r.subject}</span>
        {r.canTake && <Badge size="sm" tone="special" icon={Sparkles}>يناسب مهاراتك</Badge>}
      </span>
      <p className="read t-body text-fg-strong whitespace-pre-line">{r.note}</p>
      <span className="flex items-center gap-2 flex-wrap">
        <span className="t-caption text-fg-subtle flex-1">
          في درس «{r.lessonTitle}» · {formatRelative(r.at)}{r.canTake ? '' : ' · يأخذها من مهارته الرسم والتصميم'}
        </span>
        {r.canTake && (
          <Button size="sm" variant="primary" icon={Hand} onClick={() => onAct({ action: 'take-image', blockId: r.blockId })}>آخذها</Button>
        )}
      </span>
    </li>
  );
}

function WorkRow({ w, onDecide }) {
  const tone = { pending: 'neutral', confirmed: 'success', declined: 'warn' }[w.status];
  const label = { pending: 'ينتظر التأكيد', confirmed: 'مؤكَّد', declined: 'لم يؤكَّد' }[w.status];
  return (
    <li className="flex flex-col gap-1.5 p-3 rounded-control bg-sunken">
      <span className="flex items-center gap-2">
        <Badge size="sm" tone="accent">{w.label}</Badge>
        {onDecide && <span className="t-caption text-fg-muted">{w.who}</span>}
        <span className="flex-1" />
        {!onDecide && <Badge size="sm" tone={tone}>{label}</Badge>}
      </span>
      <p className="read t-body text-fg">{w.text}</p>
      {w.link && <a href={w.link} target="_blank" rel="noreferrer" dir="ltr" className="t-caption text-fg-accent underline underline-offset-2 break-all">{w.link}</a>}
      <span className="flex items-center gap-2 flex-wrap">
        <span className="t-caption text-fg-subtle flex-1">{formatRelative(w.at)}{w.by ? ` · ${w.by}` : ''}</span>
        {onDecide && (
          <>
            <Button size="sm" variant="ghost" icon={X} onClick={() => onDecide(w.id, 'declined')}>لا أؤكده</Button>
            <Button size="sm" variant="primary" icon={Check} onClick={() => onDecide(w.id, 'confirmed')}>أؤكده</Button>
          </>
        )}
      </span>
    </li>
  );
}

function BridgeRow({ b, onDecide }) {
  return (
    <li className="flex flex-col gap-1.5 p-3 rounded-control bg-sunken">
      <span className="flex items-center gap-2 flex-wrap t-label text-fg-strong">
        «{b.from.title}» <span className="t-caption text-fg-subtle">{b.from.subject}</span>
        <ArrowLeftRight size={14} className="text-fg-accent" aria-hidden="true" />
        «{b.to.title}» <span className="t-caption text-fg-subtle">{b.to.subject}</span>
      </span>
      <p className="read t-body text-fg">{b.note}</p>
      <span className="flex items-center gap-2 flex-wrap">
        <span className="t-caption text-fg-subtle flex-1">اقترحه {b.by} · {formatRelative(b.at)}</span>
        {onDecide && (
          <>
            <Button size="sm" variant="ghost" icon={X} onClick={() => onDecide(b.id, 'declined')}>لا يلتقيان</Button>
            <Button size="sm" variant="primary" icon={Check} onClick={() => onDecide(b.id, 'accepted')}>اقبل الجسر</Button>
          </>
        )}
      </span>
    </li>
  );
}

function DeliverDialog({ need, onClose, onDone }) {
  const image = need.kind === 'image';
  const [delivery, setDelivery] = useState('');
  const [link, setLink] = useState('');
  const [file, setFile] = useState(null);
  const [alt, setAlt] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // An image goes up first, to the need's subject (POST /api/media, needId);
  // the delivery then names it.
  const upload = async () => {
    const form = new FormData();
    form.append('file', file); form.append('alt', alt); form.append('title', need.lessonTitle); form.append('needId', need.id);
    const res = await fetch('/api/media', { method: 'POST', body: form });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر رفع الصورة');
    return json.data.contentId;
  };
  const send = async () => {
    setBusy(true); setError(null);
    try {
      const mediaId = image ? await upload() : undefined;
      await call({ action: 'deliver', id: need.id, delivery, link, mediaId });
      onDone();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const ready = delivery.trim().length >= 10 && (!image || (file && alt.trim()));
  return (
    <Dialog open onClose={onClose} title="سلّم ما أنجزته" description={`في درس «${need.lessonTitle}». يقبله قائد المادة أو صاحب الدرس، فيُذكر اسمك على الدرس.`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" icon={Send} loading={busy} disabled={!ready} onClick={send}>سلّم</Button>
      </>}>
      <div className="flex flex-col gap-4">
        {image && (
          <>
            <Field label="الصورة" hint="تصل إلى مكتبة المادة، ويضعها صاحب الدرس في مكانها.">
              <Input type="file" accept="image/*" className="pt-2" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </Field>
            <Field label="النص البديل" hint="ما في الصورة في سطر: يقرؤه قارئ الشاشة للطالب.">
              <Input value={alt} maxLength={500} onChange={(e) => setAlt(e.target.value)} />
            </Field>
          </>
        )}
        <Field label="ما سلّمته" hint={`${delivery.length} / 1000 — النص المصحّح، أو المثال، أو وصف ما فعلته.`} error={error}>
          <Textarea rows={5} maxLength={1000} value={delivery} onChange={(e) => setDelivery(e.target.value)} />
        </Field>
        {!image && (
          <Field label="رابط (اختياري)" hint="ملف أو مستند أو تغيير في مستودع بشير.">
            <Input dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

function ReturnDialog({ need, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const send = async () => {
    try { await call({ action: 'decide', id: need.id, decision: 'return', note }); onDone(); } catch (e) { setError(e.message); }
  };
  return (
    <Dialog open onClose={onClose} title="أعده بملاحظة" description={`يعود إلى ${need.takenBy} مع سطرك.`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" disabled={note.trim().length < 5} onClick={send}>أعده</Button>
      </>}>
      <Field label="ما الذي ينقص؟" hint={`${note.length} / 280`} error={error}>
        <Textarea rows={3} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Dialog>
  );
}

function ConceptPicker({ label, subject, onSubject, value, onChange, exclude }) {
  const [concepts, setConcepts] = useState(null);
  useEffect(() => {
    if (!subject) return;
    setConcepts(null);
    fetch(`/api/board?concepts=${encodeURIComponent(subject)}`).then((r) => r.json())
      .then((d) => setConcepts(d.ok ? d.data.concepts : [])).catch(() => setConcepts([]));
  }, [subject]);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="t-label text-fg mb-1">{label}</legend>
      <Select aria-label={`مادة ${label}`} value={subject} onChange={(e) => { onSubject(e.target.value); onChange(''); }}>
        <option value="">اختر مادة</option>
        {SUBJECTS_CATALOG.filter((s) => s.id !== exclude).map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
      </Select>
      {subject && (
        <Select aria-label={`مفهوم ${label}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={!concepts?.length}>
          <option value="">{concepts == null ? 'جارٍ التحميل…' : concepts.length ? 'اختر مفهوماً' : 'لا مفاهيم في هذه المادة بعد'}</option>
          {(concepts || []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </Select>
      )}
    </fieldset>
  );
}

function BridgeDialog({ mySubject, onClose, onDone }) {
  const [fromSubject, setFromSubject] = useState(mySubject || '');
  const [toSubject, setToSubject] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const send = async () => {
    try { await call({ action: 'bridge', from, to, note }); onDone(); } catch (e) { setError(e.message); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title="اقترح جسراً" description="مفهوم من مادة يلتقي بمفهوم من مادة أخرى. يقبله قائد المادة الثانية."
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" disabled={!from || !to || note.trim().length < 10} onClick={send}>اقترح</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ConceptPicker label="من" subject={fromSubject} onSubject={setFromSubject} value={from} onChange={setFrom} exclude={toSubject} />
          <ConceptPicker label="إلى" subject={toSubject} onSubject={setToSubject} value={to} onChange={setTo} exclude={fromSubject} />
        </div>
        <Field label="كيف يلتقيان؟" hint={`${note.length} / 280 — يقرؤه القائد قبل أن يقبل.`} error={error}>
          <Textarea rows={3} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="مثلاً: خطوط الطول في الجغرافيا هي الزوايا التي يدرسها الطالب في الرياضيات" />
        </Field>
      </div>
    </Dialog>
  );
}

// «اقرأ درساً»: a specialist picks any lesson to read (docs/together.md C4).
function PickLessonDialog({ onClose, onPick }) {
  const [subject, setSubject] = useState('');
  const [lessons, setLessons] = useState(null);
  const [lesson, setLesson] = useState('');
  useEffect(() => {
    if (!subject) return;
    setLessons(null); setLesson('');
    fetch(`/api/board?lessons=${encodeURIComponent(subject)}`).then((r) => r.json())
      .then((d) => setLessons(d.ok ? d.data.lessons : [])).catch(() => setLessons([]));
  }, [subject]);
  const chosen = (lessons || []).find((l) => l.id === lesson);
  return (
    <Dialog open onClose={onClose} title="اقرأ درساً" description="اطّلع على أي درس لترى أين تساعد. القراءة فقط."
      footer={<>
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button variant="primary" icon={Eye} disabled={!chosen} onClick={() => onPick({ lessonId: chosen.id, lessonTitle: chosen.title })}>اقرأ</Button>
      </>}>
      <div className="flex flex-col gap-3">
        <Select aria-label="المادة" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">اختر مادة</option>
          {SUBJECTS_CATALOG.map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
        </Select>
        {subject && (
          <Select aria-label="الدرس" value={lesson} onChange={(e) => setLesson(e.target.value)} disabled={!lessons?.length}>
            <option value="">{lessons == null ? 'جارٍ التحميل…' : lessons.length ? 'اختر درساً' : 'لا دروس في هذه المادة بعد'}</option>
            {(lessons || []).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </Select>
        )}
      </div>
    </Dialog>
  );
}

export function LessonReader({ need, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    fetch(`/api/board?lesson=${encodeURIComponent(need.lessonId)}`).then((r) => r.json())
      .then((d) => (d.ok ? setData(d.data) : setError(d.error))).catch(() => setError('تعذّر التحميل'));
  }, [need.lessonId]);
  if (error) {
    return <Dialog open onClose={onClose} title={need.lessonTitle}><p className="t-body text-danger">{error}</p></Dialog>;
  }
  if (!data) return null;
  const sections = data.sections.map(fromServerSection);
  const blocks = data.sections.flatMap((s) => (s.blocks || []).map(fromServerBlock));
  return <LessonPreviewModal lesson={data.lesson} sections={sections} blocks={blocks} questions={[]} onClose={onClose} />;
}

export default function BoardPage() {
  const me = useContext(ContributorContext);
  const mySubject = me?.subject || null;
  // A specialist reads any lesson (C4); the owner already does in the editor.
  const specialist = !!me && me.role !== 'admin' && !mySubject && !me.lead?.active;
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('open');
  const [kind, setKind] = useState('all');
  const [dialog, setDialog] = useState(null);
  const [reading, setReading] = useState(null);

  const load = useCallback(() => {
    fetch('/api/board').then((r) => r.json())
      .then((d) => (d.ok ? setBoard(d.data) : setError(d.error))).catch(() => setError('تعذّر التحميل'));
  }, []);
  useEffect(load, [load]);

  const act = async (body) => {
    if (body.open) { setDialog({ kind: body.open, need: body.need }); return; }
    setError(null);
    try {
      await call(body);
      load();
      // Taken: it now lives under «معي», with its next step («اكتب التجربة», «سلّمه»).
      if (body.action === 'take' || body.action === 'take-image') setTab('mine');
    } catch (e) { setError(e.message); }
  };
  const decideBridge = (id, decision) => act({ action: 'bridge-decide', id, decision });
  const decideWork = (id, decision) => act({ action: 'work-decide', id, decision });
  const done = () => { setDialog(null); load(); };

  const needs = board?.needs || [];
  const open = useMemo(() => needs.filter((n) => n.status === 'open' && (kind === 'all' || n.kind === kind)), [needs, kind]);
  const mine = useMemo(() => needs.filter((n) => n.taker || n.mine || n.can.decide), [needs]);
  const images = kind === 'all' ? board?.images || [] : [];
  const waiting = needs.filter((n) => n.can.decide).length;
  const pending = board?.bridges.pending || [];
  const work = board?.work || { mine: [], queue: [], canConfirm: false };

  return (
    <EditorPage width="content" className="flex flex-col gap-5 font-ui">
      <PageHeader title="اللوحة"
        description="طلبات صغيرة بين الفرق، وجسور بين المواد. خذ ما تقدر عليه، ويُذكر اسمك على الدرس."
        actions={<>
          {specialist && <Button size="sm" variant="ghost" icon={BookOpen} onClick={() => setDialog({ kind: 'read' })}>اقرأ درساً</Button>}
          <Button size="sm" icon={ArrowLeftRight} onClick={() => setDialog({ kind: 'bridge' })}>اقترح جسراً</Button>
        </>}>
        <Tabs label="اللوحة" value={tab} onChange={setTab} items={[
          { id: 'open', label: 'نحتاج', count: open.length + images.length },
          { id: 'mine', label: 'معي', count: (mine.length + work.queue.length) || null },
          { id: 'bridges', label: 'جسور', count: pending.length || null },
        ]} />
      </PageHeader>

      {error && <p role="alert" className="t-label text-danger">{error}</p>}
      {!board ? null : tab === 'open' ? (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="t-caption text-fg-subtle flex-1">{mySubject ? 'لطلب مساعدة: افتح الدرس، ثم «اطلب مساعدة» من قائمته.' : ''}</span>
            <div className="w-48">
              <Select aria-label="النوع" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="all">كل الأنواع</option>
                <option value="language">تدقيق لغوي</option>
                <option value="check">تدقيق علمي</option>
                <option value="example">مثال من بيئتنا</option>
                <option value="widget">تجربة تفاعلية</option>
                <option value="other">شيء آخر</option>
              </Select>
            </div>
          </div>
          {!open.length && !images.length ? (
            <EmptyState title="لا طلبات مفتوحة" description="حين يحتاج فريق شيئاً صغيراً من غيره، يظهر هنا." />
          ) : (
            <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {open.map((n) => <NeedCard key={n.id} need={n} mySubject={mySubject} onAct={act} onRead={setReading} />)}
              {images.map((r) => <ImageCard key={r.blockId} r={r} onAct={act} />)}
            </ul>
          )}
        </>
      ) : tab === 'mine' ? (
        <>
          {mine.length ? (
            <>
              {waiting > 0 && <p className="t-label text-fg-accent">{waiting === 1 ? 'تسليم واحد ينتظر قبولك' : `${waiting} تسليمات تنتظر قبولك`}</p>}
              <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {mine.map((n) => <NeedCard key={n.id} need={n} mySubject={mySubject} onAct={act} onRead={setReading} />)}
              </ul>
            </>
          ) : (
            <EmptyState title="لا شيء معك" description="ما تأخذه من اللوحة، وما تطلبه، وما ينتظر قبولك، يظهر هنا." />
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {work.canConfirm && work.queue.length > 0 && (
              <Card padding="lg" title="عمل ينتظر تأكيدك">
                <ul className="flex flex-col gap-2">{work.queue.map((w) => <WorkRow key={w.id} w={w} onDecide={decideWork} />)}</ul>
              </Card>
            )}
            <Card padding="lg" title="عملك خارج الدروس"
              actions={<Button size="sm" variant="ghost" icon={ClipboardList} onClick={() => setDialog({ kind: 'work' })}>سجّل عملاً</Button>}>
              {work.mine.length
                ? <ul className="flex flex-col gap-2">{work.mine.map((w) => <WorkRow key={w.id} w={w} />)}</ul>
                : <p className="t-body text-fg-muted">نشر الفكرة، تجربة التطبيق، أي عمل ساعد خارج الدروس: سجّله فيؤكده قائد، ويظهر في ملفك وشهادتك.</p>}
            </Card>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {pending.length > 0 && (
            <Card padding="lg" title="تنتظر قبولك">
              <ul className="flex flex-col gap-2">{pending.map((b) => <BridgeRow key={b.id} b={b} onDecide={decideBridge} />)}</ul>
            </Card>
          )}
          <Card padding="lg" title="جسور قائمة">
            {board.bridges.accepted.length
              ? <ul className="flex flex-col gap-2">{board.bridges.accepted.map((b) => <BridgeRow key={b.id} b={b} />)}</ul>
              : <p className="t-body text-fg-muted">لا جسور بعد. حين ترى مفهوماً في مادتك يلتقي بمفهوم في مادة أخرى، اقترحه.</p>}
          </Card>
        </div>
      )}

      {dialog?.kind === 'deliver' && <DeliverDialog need={dialog.need} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'return' && <ReturnDialog need={dialog.need} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'work' && <LogWorkDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'bridge' && <BridgeDialog mySubject={mySubject} onClose={() => setDialog(null)} onDone={() => { done(); setTab('bridges'); }} />}
      {dialog?.kind === 'read' && <PickLessonDialog onClose={() => setDialog(null)} onPick={(n) => { setDialog(null); setReading(n); }} />}
      {reading && <LessonReader need={reading} onClose={() => setReading(null)} />}
    </EditorPage>
  );
}
