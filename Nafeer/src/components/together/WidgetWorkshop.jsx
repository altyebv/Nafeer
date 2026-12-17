'use client';
import { useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, ExternalLink, Save, Send, TriangleAlert, Undo2 } from 'lucide-react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { lessonHref } from '@/components/editor/layout/nav';
import { Badge, Button, EmptyState, Field, Input, PageHeader, Segmented, Tabs, Textarea, cx } from '@/components/ui';
import WidgetStage from '@/components/widgets/WidgetStage';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { LessonReader } from './BoardPage';
import { useWidgetStore } from '@/store/widgetStore';
import { DRAFT_FILES, KIND_LABEL, WIDGET_NAME, checkWidgetFiles, entryFromDraft, roundChanges } from '@/shared/widgets';
import { draftTemplate } from '@/shared/widgetTemplate';
import { formatNumber, formatRelative } from '@/lib/format';

// ─── A widget written in Nafeer (docs/together.md C5) ─────────────────────────
// For a widget need on the board. Its developer writes the four files here,
// checks them and tries the widget from them, then sends it for review; the
// lead or the lesson's owner tries it, reads the code and accepts or returns
// it. Accepted, it waits for the owner, who bundles it into Basheer by hand.
// Read once when opened; saving and sending answer with nothing to re-read.

const STATUS = {
  open:      { label: 'على اللوحة', tone: 'neutral' },
  taken:     { label: 'تُكتب', tone: 'info' },
  delivered: { label: 'للمراجعة', tone: 'special' },
  accepted:  { label: 'قُبلت', tone: 'success' },
  closed:    { label: 'مغلق', tone: 'neutral' },
};
const CODE_STATUS = { draft: 'مسودة', submitted: 'أُرسلت', accepted: 'قُبلت — تنتظر بشير', added: 'في بشير' };

async function call(url, body) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الاتصال بالخادم');
  return json.data;
}

export default function WidgetWorkshop({ needId }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState('');
  const load = () => call(`/api/widgets?code=${encodeURIComponent(needId)}`).then(setData).catch((e) => setFailed(e.message));
  useEffect(() => { load(); /* once per visit */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needId]);

  if (failed) {
    return (
      <EditorPage width="content">
        <EmptyState title="لا تُفتح هذه التجربة" description={failed}
          action={<Button as={Link} href="/editor/board" size="sm">إلى اللوحة</Button>} />
      </EditorPage>
    );
  }
  if (!data) return <EditorPage width="wide"><p className="t-label text-fg-muted py-10">يُحمَّل…</p></EditorPage>;
  return <Workshop data={data} needId={needId} reload={load} />;
}

function Workshop({ data, needId, reload }) {
  const { need, can } = data;
  const catalogue = useWidgetStore((s) => s.catalogue);
  useEffect(() => { useWidgetStore.getState().loadCatalogue(); }, []);

  const start = useMemo(() => {
    if (data.code) return { name: data.code.name, files: data.code.files };
    const name = 'widget-' + needId.slice(-6);
    return { name, files: draftTemplate(name, need.lessonTitle ? `تجربة: ${need.lessonTitle}`.slice(0, 40) : 'تجربة') };
  }, [data.code, needId, need.lessonTitle]);

  const [name, setName] = useState(start.name);
  const [files, setFiles] = useState(start.files);
  const [file, setFile] = useState('js');
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [savedAt, setSavedAt] = useState(data.code?.savedAt || null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [delivery, setDelivery] = useState('');
  const [dark, setDark] = useState(false);
  const me = useContext(ContributorContext);
  // Outside the lesson's subject the editor refuses it: read it here instead.
  const readsOnly = !!me && me.role !== 'admin' && me.subject !== need.subjectId;
  const [reading, setReading] = useState(false);
  const [again, setAgain] = useState(0);
  const [tried, setTried] = useState({ js: files.js, html: files.html });
  const [heard, setHeard] = useState({ ready: false, reached: false, error: '' });

  const dirty = JSON.stringify({ name, files }) !== saved;
  const issues = useMemo(() => checkWidgetFiles(name, files, {
    catalogue: new Set(Object.keys(catalogue?.widgets || {})), taken: new Set(data.taken || []),
  }), [name, files, catalogue, data.taken]);
  const errors = issues.filter((i) => i.level === 'error');
  const entry = entryFromDraft(name, files.json);
  const example = entry?.example && typeof entry.example === 'object' ? entry.example : {};

  const save = async () => {
    setBusy('save'); setError('');
    try {
      await call('/api/widgets', { action: 'save', need: needId, name: name.trim(), files });
      setSaved(JSON.stringify({ name, files }));
      setSavedAt(new Date().toISOString());
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const send = async () => {
    setBusy('send'); setError('');
    try {
      if (dirty) await call('/api/widgets', { action: 'save', need: needId, name: name.trim(), files });
      await call('/api/board', { action: 'deliver', id: needId, delivery });
      reload();
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const decide = async (decision) => {
    setBusy(decision); setError('');
    try {
      await call('/api/board', { action: 'decide', id: needId, decision, note });
      reload();
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const tryNow = () => { setTried({ js: files.js, html: files.html }); setHeard({ ready: false, reached: false, error: '' }); setAgain((n) => n + 1); };
  const onHost = (c, args) => setHeard((h) => ({
    ready: h.ready || c === 'ready', reached: h.reached || c === 'reached', error: c === 'error' ? String(args[0] || '') : h.error,
  }));

  const s = STATUS[need.status] || STATUS.open;
  const fileIssues = (key) => issues.filter((i) => i.file === DRAFT_FILES.find((d) => d.key === key)?.file);
  const readOnly = !can.edit;
  const changes = can.decide ? roundChanges(data.code?.previous, files) : [];

  return (
    <EditorPage width="wide" className="flex flex-col gap-5 font-ui">
      <PageHeader
        breadcrumb={[{ label: 'اللوحة', href: '/editor/board' }, { label: 'تجربة جديدة' }]}
        title={entry?.title || 'تجربة جديدة'}
        description={`في درس «${need.lessonTitle}» · طلبها ${need.postedBy}${need.takenBy ? ` · يكتبها ${need.takenBy}` : ''}`}
        status={<span className="flex items-center gap-2">
          <Badge tone={s.tone}>{s.label}</Badge>
          {data.code && <Badge size="sm" dot={false}>{CODE_STATUS[data.code.status]}{data.code.rounds > 1 ? ` · الجولة ${formatNumber(data.code.rounds)}` : ''}</Badge>}
        </span>}
        actions={readsOnly
          ? <Button size="sm" variant="ghost" onClick={() => setReading(true)}>اقرأ الدرس</Button>
          : <Button as={Link} href={lessonHref(need.lessonId)} size="sm" variant="ghost">افتح الدرس</Button>}
      />

      <section className="flex flex-col gap-1.5 p-4 rounded-card bg-sunken border border-line">
        <span className="t-caption text-fg-muted">الطلب</span>
        <p className="read t-body text-fg-strong whitespace-pre-line">{need.text}</p>
        {need.sketch && (
          <a href={need.sketch} target="_blank" rel="noreferrer" dir="ltr" className="t-caption text-fg-accent underline underline-offset-2 break-all inline-flex items-center gap-1">
            <ExternalLink size={12} aria-hidden="true" />{need.sketch}
          </a>
        )}
        {need.returnNote && need.status === 'taken' && <p className="t-label font-normal text-warn">أُعيدت بملاحظة: {need.returnNote}</p>}
        {need.status === 'delivered' && need.delivery && <p className="t-label font-normal text-fg">ما كتبه المطوّر: {need.delivery}</p>}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_24rem] gap-6 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="اسم التجربة" hint="حروف إنجليزية صغيرة وأرقام وشرطة؛ يصير اسم مجلدها في بشير" className="w-full sm:w-72">
              <Input dir="ltr" value={name} readOnly={readOnly} onChange={(e) => setName(e.target.value.toLowerCase())}
                aria-invalid={!WIDGET_NAME.test(name) || undefined} className="font-mono" />
            </Field>
            {entry?.kind && <Badge tone="info" dot={false}>{KIND_LABEL[entry.kind]}</Badge>}
            <span className="flex-1" />
            {can.edit && (
              <span className="t-caption text-fg-subtle">{dirty ? 'تغييرات لم تُحفظ' : savedAt ? `حُفظت ${formatRelative(savedAt)}` : 'لم تُحفظ بعد'}</span>
            )}
          </div>

          <div className="border-b border-line">
            <Tabs idBase="widget-files" label="ملفات التجربة" value={file} onChange={setFile}
              items={DRAFT_FILES.map((d) => ({ id: d.key, label: d.file, count: fileIssues(d.key).filter((i) => i.level === 'error').length || null }))} />
          </div>
          <Textarea dir="ltr" spellCheck={false} rows={24} readOnly={readOnly}
            value={files[file]} aria-label={DRAFT_FILES.find((d) => d.key === file)?.file}
            onChange={(e) => setFiles((f) => ({ ...f, [file]: e.target.value }))}
            className="font-mono t-caption leading-relaxed whitespace-pre" />

          <ul aria-label="الفحص" className="flex flex-col gap-1.5">
            {issues.length === 0 && (
              <li className="flex items-center gap-2 t-label font-normal text-success"><Check size={16} aria-hidden="true" />الملفات سليمة: لا شبكة، ولا ألوان مكتوبة، والإعدادات مفهومة.</li>
            )}
            {issues.map((i, n) => (
              <li key={n} className={cx('flex items-start gap-2 t-label font-normal', i.level === 'error' ? 'text-danger' : 'text-warn')}>
                {i.level === 'error' ? <CircleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" /> : <TriangleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />}
                <span>
                  {i.file && <button type="button" className="font-mono underline underline-offset-2 me-1" dir="ltr"
                    onClick={() => setFile(DRAFT_FILES.find((d) => d.file === i.file)?.key || file)}>{i.file}{i.line ? `:${i.line}` : ''}</button>}
                  {i.text}
                </span>
              </li>
            ))}
          </ul>

          {error && <p role="alert" className="t-label font-normal text-danger">{error}</p>}

          {can.edit && (
            <div className="flex flex-col gap-3 p-4 rounded-card border border-line">
              <Field label="رسالة مع الإرسال" hint={`${formatNumber(delivery.length)} / 1000 — ماذا تفعل التجربة، وما يحتاج المراجع أن يجرّبه.`}>
                <Textarea rows={3} maxLength={1000} value={delivery} onChange={(e) => setDelivery(e.target.value)} />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="secondary" icon={Save} loading={busy === 'save'} disabled={!dirty} onClick={save}>احفظ</Button>
                <Button variant="primary" icon={Send} loading={busy === 'send'}
                  disabled={errors.length > 0 || delivery.trim().length < 10 || !heard.ready} onClick={send}>أرسلها للمراجعة</Button>
              </div>
              {!heard.ready && <p className="t-caption text-fg-subtle text-end">جرّبها أولاً: تُرسل حين تقول التجربة ready().</p>}
            </div>
          )}

          {can.decide && (
            <div className="flex flex-col gap-3 p-4 rounded-card border border-line-accent bg-accent-wash">
              <p className="t-label text-fg-strong">مراجعتك</p>
              <p className="t-caption text-fg-muted">جرّبها بجانبك في السمتين، واقرأ ملفاتها. تقبلها فيُذكر {need.takenBy} «برمج» على الدرس، وتنتظر أن يضيفها المؤسس إلى بشير؛ أو تعيدها بملاحظة.</p>
              {changes.length > 0 && (
                <p className="t-caption text-fg">
                  تغيّر منذ أعدتها:{' '}
                  {changes.map((c, n) => (
                    <span key={c.key}>
                      {n > 0 && '، '}
                      <button type="button" className="font-mono underline underline-offset-2" dir="ltr" onClick={() => setFile(c.key)}>{c.file}</button>
                      {' '}<span dir="ltr">(+{formatNumber(c.added)} −{formatNumber(c.removed)})</span>
                    </span>
                  ))}
                </p>
              )}
              {data.code?.previous && changes.length === 0 && <p className="t-caption text-warn">لم يتغيّر شيء في الملفات منذ أعدتها.</p>}
              <Field label="ملاحظة إن أعدتها">
                <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="secondary" icon={Undo2} loading={busy === 'return'} disabled={note.trim().length < 5} onClick={() => decide('return')}>أعدها بملاحظة</Button>
                <Button variant="primary" icon={Check} loading={busy === 'accept'} disabled={errors.length > 0} onClick={() => decide('accept')}>اقبلها</Button>
              </div>
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-3 xl:sticky xl:top-6" aria-label="تجربتها">
          <div className="flex items-center justify-between gap-2">
            <Segmented size="sm" label="السمة" value={dark ? 'dark' : 'light'} onChange={(v) => setDark(v === 'dark')}
              items={[{ id: 'light', label: 'فاتح' }, { id: 'dark', label: 'داكن' }]} />
            <Button size="sm" variant={tried.js !== files.js || tried.html !== files.html ? 'primary' : 'secondary'} onClick={tryNow}>
              {tried.js !== files.js || tried.html !== files.html ? 'جرّب التعديل' : 'من البداية'}
            </Button>
          </div>
          <WidgetStage source={{ name: name || 'draft', draft: true, html: tried.html, js: tried.js }}
            params={example} dark={dark} reloadKey={again} onHost={onHost} title={entry?.title || 'تجربة'} />
          <p className="t-caption text-fg-subtle">
            تعمل كما في التطبيق: في إطار معزول بلا شبكة، بالطقم المشترك من بشير. تُجرَّب بإعدادات «example» في widget.json.
            {heard.reached ? ' وصلت إلى التحدي.' : ''}
          </p>
        </aside>
      </div>
      {reading && <LessonReader need={{ lessonId: need.lessonId, lessonTitle: need.lessonTitle }} onClose={() => setReading(false)} />}
    </EditorPage>
  );
}
