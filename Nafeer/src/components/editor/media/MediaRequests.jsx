'use client';
import { useEffect, useMemo, useState } from 'react';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import EditorPage from '@/components/editor/layout/EditorPage';
import { Badge, Button, ConfirmButton, EmptyState, Field, Input, Select, Textarea, cx } from '@/components/ui';
import { formatBytes, formatRelative } from '@/lib/format';
import { MAX_UPLOAD_BYTES, UPLOAD_LIMIT_LABEL } from '@/lib/uploadLimits';
import { ArrowRight, Upload } from 'lucide-react';

// ─── MediaRequests (UI pass U6, canvas «Media · upload request») ─────────────
//   1. the request holds the file itself, not a description of it
//   2. alt text and the lesson are asked up front, so the lead can judge it
//   3. my requests: waiting, accepted, rejected with the lead's reason
//   4. a rejected request is fixed and sent again (same record, new file or not)

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,image/svg+xml';

const STATUS = {
  pending:  { label: 'بانتظار القائد', tone: 'warn' },
  rejected: { label: 'مرفوض',          tone: 'danger' },
  approved: { label: 'مقبول',          tone: 'success' },
};

const emptyForm = () => ({ title: '', alt: '', lessonContentId: '', note: '' });

export default function MediaRequests({ initialFile = null, mine, onBack, onChanged }) {
  const { units, lessons } = useDataStore(useShallow((s) => ({ units: s.units, lessons: s.lessons })));
  const sortedUnits = useMemo(() => [...units].sort((a, b) => a.order - b.order), [units]);
  const lessonsOf = (unitId) => lessons.filter((l) => l.unitId === unitId && !l.parentLesson).sort((a, b) => a.order - b.order);

  const [editing, setEditing] = useState(null);   // the request being fixed, or null for a new one
  const [file, setFile]       = useState(initialFile);
  const [preview, setPreview] = useState(null);
  const [form, setForm]       = useState(emptyForm);
  const [sending, setSending] = useState(false);
  const [error, setError]     = useState(null);
  const [sent, setSent]       = useState(null);

  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const pick = (f) => {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) { setError(`الملف أكبر من ${UPLOAD_LIMIT_LABEL}`); return; }
    setError(null); setSent(null); setFile(f);
    if (!form.title && !editing) setForm((x) => ({ ...x, title: f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ') }));
  };
  const reset = () => { setEditing(null); setFile(null); setForm(emptyForm()); setError(null); };
  const fix = (r) => {
    setEditing(r); setFile(null); setSent(null); setError(null);
    setForm({ title: r.title, alt: r.alt, lessonContentId: r.lessonId || '', note: r.note });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasImage = !!file || !!editing;
  const canSend = hasImage && form.alt.trim().length > 0 && !sending;

  const submit = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true); setError(null);
    try {
      let res;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        Object.entries(form).forEach(([k, v]) => fd.append(k, v));
        res = await fetch(editing ? `/api/media/${editing.contentId}` : '/api/media', { method: editing ? 'PUT' : 'POST', body: fd });
      } else {
        res = await fetch(`/api/media/${editing.contentId}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'edit', ...form, resend: true }),
        });
      }
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'تعذّر الإرسال');
      setSent(form.title || 'الصورة');
      reset();
      onChanged?.();
    } catch (err) { setError(err.message); }
    setSending(false);
  };

  const withdraw = async (r) => {
    const json = await fetch(`/api/media/${r.contentId}`, { method: 'DELETE' }).then((x) => x.json()).catch(() => ({}));
    if (json.ok) { if (editing?.contentId === r.contentId) reset(); onChanged?.(); }
    else setError(json.error || 'تعذّر سحب الطلب');
  };

  const shown = editing && !file ? editing.url : preview;

  return (
    <EditorPage width="wide" className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <nav aria-label="مسار الصفحة" className="flex items-center gap-1.5 t-label text-fg-muted">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-fg-accent hover:underline">
            <ArrowRight size={14} aria-hidden="true" />الوسائط
          </button>
          <span aria-hidden="true">›</span><span>طلبات الرفع</span>
        </nav>
        <h1 className="t-h1 text-fg-strong">طلبات رفع الصور</h1>
        <p className="t-label text-fg-muted">تُرفع الصورة للمكتبة بعد أن يقبلها قائد المادة.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <form onSubmit={submit} aria-labelledby="req-form-title" className="flex flex-col gap-4 p-4 sm:p-5 rounded-card border border-line-strong bg-raised">
          <h2 id="req-form-title" className="t-title text-fg-strong">{editing ? `عدّل «${editing.title || 'الطلب'}» وأعد إرساله` : 'طلب جديد'}</h2>

          {shown ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shown} alt="" className="w-28 h-20 object-cover rounded-control border border-line bg-sunken" />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="t-label text-fg-strong truncate" dir="auto">{file ? file.name : editing.filename}</span>
                <span className="t-caption text-fg-subtle">{formatBytes(file ? file.size : editing.size)}</span>
                <Button as="label" size="sm" variant="ghost" className="w-fit">
                  غيّر الملف
                  <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
                </Button>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-2 p-8 rounded-control border-2 border-dashed border-line-strong text-fg-muted cursor-pointer hover:bg-hover"
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}>
              <Upload size={26} aria-hidden="true" />
              <span className="t-label">اختر صورة أو اسحبها إلى هنا</span>
              <span className="t-caption text-fg-subtle">JPEG · PNG · GIF · WebP · SVG — حتى {UPLOAD_LIMIT_LABEL}</span>
              <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          )}

          <Field label="اسم الصورة">
            <Input value={form.title} onChange={set('title')} placeholder="مثال: مقطع عرضي للنيل" />
          </Field>
          <Field label="النص البديل" required hint="يقرؤه قارئ الشاشة للطالب: صف ما في الصورة">
            <Textarea value={form.alt} onChange={set('alt')} rows={3} placeholder="رسم لمقطع عرضي في مجرى النيل يوضح الضفتين والسهل الفيضي." />
          </Field>
          <Field label="لأي درس؟">
            <Select value={form.lessonContentId} onChange={set('lessonContentId')}>
              <option value="">لم أحدد درساً</option>
              {sortedUnits.map((u, i) => (
                <optgroup key={u.id} label={`الوحدة ${i + 1} · ${u.title}`}>
                  {lessonsOf(u.id).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="كلمة للقائد" hint="اختيارية: من أين الصورة، ولماذا تحتاجها">
            <Textarea value={form.note} onChange={set('note')} rows={2} placeholder="رسمتها من شكل الكتاب صفحة 42." />
          </Field>

          {error && <p role="alert" className="t-label text-danger">{error}</p>}
          {sent && <p role="status" className="t-label text-success">أُرسل «{sent}» للقائد. تجده في طلباتك.</p>}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={!canSend}>{sending ? 'جارٍ الإرسال…' : 'أرسل للقائد'}</Button>
            {(file || editing) && <Button type="button" variant="ghost" onClick={reset}>إلغاء</Button>}
          </div>
        </form>

        <section aria-labelledby="mine-title" className="flex flex-col gap-3">
          <h2 id="mine-title" className="t-title text-fg-strong">طلباتي{mine?.length ? <span className="t-label text-fg-muted ms-2">{mine.length}</span> : null}</h2>
          {mine === null ? (
            <p className="t-body text-fg-subtle">جارٍ التحميل…</p>
          ) : !mine.length ? (
            <EmptyState title="لا طلبات بعد" description="حين ترسل صورة تظهر هنا حتى يقرّرها القائد." />
          ) : (
            <ul className="flex flex-col gap-2">
              {mine.map((r) => {
                const st = STATUS[r.status] || STATUS.pending;
                return (
                  <li key={r.contentId} className={cx('flex gap-3 p-3 rounded-card border bg-raised',
                    editing?.contentId === r.contentId ? 'border-line-accent' : 'border-line')}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.url} alt="" className="w-20 h-16 object-cover rounded-control border border-line bg-sunken shrink-0" loading="lazy" />
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <strong className="t-ui text-fg-strong">{r.title || r.filename}</strong>
                        <Badge size="sm" tone={st.tone}>{st.label}</Badge>
                      </span>
                      <span className="t-caption text-fg-muted">
                        {r.lessonTitle ? `للدرس «${r.lessonTitle}»` : 'بلا درس محدد'}
                        {' · '}{r.status === 'pending' ? `أُرسل ${formatRelative(r.submittedAt)}` : r.review ? `ردّ ${formatRelative(r.review.at)}` : ''}
                      </span>
                      {r.status === 'rejected' && r.review && (
                        <div className="mt-1 flex flex-col gap-1 px-3 py-2 rounded-control bg-danger-surface border border-danger-border">
                          <span className="t-caption text-fg-muted">{r.review.byName || 'القائد'}</span>
                          <p className="t-label text-fg">{r.review.reason}</p>
                        </div>
                      )}
                      {r.status === 'approved' && (
                        <span className="t-caption text-success">في المكتبة الآن{r.review?.byName ? ` · قبلها ${r.review.byName}` : ''}</span>
                      )}
                      <div className="flex flex-wrap gap-2 mt-1">
                        {r.status === 'rejected' && <Button size="sm" variant="secondary" onClick={() => fix(r)}>عدّل وأعد الإرسال</Button>}
                        {r.status === 'pending' && <Button size="sm" variant="ghost" onClick={() => fix(r)}>عدّل</Button>}
                        {r.status !== 'approved' && (
                          <ConfirmButton size="sm" variant="ghost" title="سحب هذا الطلب؟" description="تُحذف الصورة ولا تصل للقائد." onConfirm={() => withdraw(r)}>
                            اسحب الطلب
                          </ConfirmButton>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </EditorPage>
  );
}
