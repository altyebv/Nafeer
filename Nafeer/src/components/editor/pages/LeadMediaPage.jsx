'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import EditorPage from '@/components/editor/layout/EditorPage';
import { lessonHref } from '@/components/editor/layout/nav';
import { Badge, Button, EmptyState, Tabs, TabPanel, Textarea, cx } from '@/components/ui';
import { formatBytes, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── The lead's upload requests (UI pass U6, canvas «Media · request review») ─
//   1. the queue holds requests for the lead's subject only, oldest first
//   2. a big preview with what the contributor wrote
//   3. accept puts the picture in the library as it is
//   4. reject needs a reason; quick reasons fill the box, and it reaches the sender
// One request when the page opens (/api/media/requests?view=queue); nothing polls.

const IDB = 'lead-media';

const QUICK_REASONS = [
  { label: 'مقصوصة',             text: 'الصورة مقصوصة؛ ارفعها كاملة.' },
  { label: 'غير واضحة',          text: 'الصورة غير واضحة؛ ارفعها بدقة أعلى.' },
  { label: 'موجودة في المكتبة',  text: 'الصورة موجودة في المكتبة؛ اخترها من هناك.' },
  { label: 'لا تناسب الدرس',     text: 'الصورة لا تناسب الدرس المذكور.' },
  { label: 'مصدرها غير مسموح',   text: 'مصدر الصورة لا يسمح باستعمالها؛ ارسمها أو اختر مصدراً مفتوحاً.' },
];

export default function LeadMediaPage({ subjectId = null, isAdmin = false }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('waiting');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    try {
      const qs = subjectId ? `&subjectId=${encodeURIComponent(subjectId)}` : '';
      const json = await fetch(`/api/media/requests?view=queue${qs}`).then((r) => r.json());
      if (!json.ok) throw new Error(json.error || 'تعذّر تحميل الطلبات');
      setData(json.data); setError(null);
    } catch (e) { setError(e.message); }
  }, [subjectId]);
  useEffect(() => { load(); }, [load]);

  const waiting = data?.waiting || [];
  const current = useMemo(
    () => waiting.find((r) => r.contentId === selected) || waiting.find((r) => !r.mine || isAdmin) || waiting[0] || null,
    [waiting, selected, isAdmin],
  );

  if (error && !data) {
    return (
      <EditorPage width="wide">
        <EmptyState title="تعذّر فتح طلبات الصور" description={error} action={<Button onClick={load}>أعد المحاولة</Button>} />
      </EditorPage>
    );
  }
  if (!data) return <EditorPage width="wide"><p className="t-body text-fg-subtle">جارٍ التحميل…</p></EditorPage>;

  const subject = SUBJECTS_BY_ID[data.subjectId]?.nameAr || data.subjectId;
  const oldest = waiting[0]?.submittedAt;

  return (
    <EditorPage width="wide" className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="t-caption text-fg-subtle">{subject} · {isAdmin ? 'المشرف' : 'القائد'}</span>
          <h1 className="t-h1 text-fg-strong">طلبات رفع الصور</h1>
          <span className="t-label text-fg-muted">
            {waiting.length ? <><span className="text-warn">{waiting.length} بانتظارك</span> · أقدمها {formatRelative(oldest)}</> : 'لا طلبات بانتظارك'}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={load}>تحديث</Button>
      </header>

      <Tabs idBase={IDB} label="طلبات رفع الصور" value={tab} onChange={setTab} className="border-b border-line"
        items={[{ id: 'waiting', label: 'بانتظارك', count: waiting.length }, { id: 'done', label: 'تمّت', count: data.doneTotal }]} />

      <TabPanel idBase={IDB} id="waiting" active={tab === 'waiting'}>
        {!waiting.length ? (
          <EmptyState title="لا شيء بانتظارك" description="حين يطلب أحد أعضاء الفريق رفع صورة يظهر طلبه هنا، فتقبله أو ترفضه بسبب." />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
            <nav aria-label="طلبات بانتظارك" className="flex flex-col gap-2">
              {waiting.map((r) => {
                const on = r.contentId === current?.contentId;
                return (
                  <button key={r.contentId} type="button" aria-pressed={on} onClick={() => setSelected(r.contentId)}
                    className={cx('flex items-center gap-3 p-2.5 rounded-card border text-start transition-colors',
                      on ? 'bg-accent-wash border-line-accent' : 'bg-raised border-line hover:border-line-strong')}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.url} alt="" className="w-14 h-11 object-cover rounded-control bg-sunken shrink-0" loading="lazy" />
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <strong className="t-label text-fg-strong truncate">{r.title || r.filename}</strong>
                      <span className="t-caption text-fg-subtle">{r.mine ? 'طلبك' : r.sender} · {formatRelative(r.submittedAt)}</span>
                    </span>
                  </button>
                );
              })}
            </nav>
            {current && <RequestReview key={current.contentId} req={current} isAdmin={isAdmin} onDone={() => { setSelected(null); load(); }} />}
          </div>
        )}
      </TabPanel>

      <TabPanel idBase={IDB} id="done" active={tab === 'done'}>
        {!data.done.length ? (
          <EmptyState title="لم تُقرَّر طلبات بعد" description="الطلبات المقبولة والمرفوضة تظهر هنا." />
        ) : (
          <ul className="flex flex-col rounded-card border border-line bg-raised overflow-hidden">
            {data.done.map((r, i) => (
              <li key={r.contentId} className={cx('flex gap-3 items-start px-4 py-3', i && 'border-t border-line')}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.url} alt="" className="w-14 h-11 object-cover rounded-control bg-sunken shrink-0" loading="lazy" />
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <strong className="t-label text-fg-strong">{r.title || r.filename}</strong>
                    <Badge size="sm" tone={r.status === 'approved' ? 'success' : 'danger'}>{r.status === 'approved' ? 'مقبول' : 'مرفوض'}</Badge>
                  </span>
                  <span className="t-caption text-fg-muted">
                    من {r.sender}{r.review ? ` · ${r.review.byName || 'القائد'} · ${formatRelative(r.review.at)}` : ''}
                  </span>
                  {r.status === 'rejected' && r.review?.reason && <p className="t-caption text-fg">{r.review.reason}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>
    </EditorPage>
  );
}

function RequestReview({ req, isAdmin, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const ownRequest = req.mine && !isAdmin;

  const decide = async (action) => {
    setBusy(action); setError(null);
    try {
      const json = await fetch(`/api/media/${req.contentId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      }).then((r) => r.json());
      if (!json.ok) throw new Error(json.error);
      onDone();
    } catch (e) { setError(e.message); setBusy(null); }
  };

  return (
    <article aria-labelledby="req-title" className="flex flex-col gap-4 p-4 sm:p-5 rounded-card border border-line-strong bg-raised">
      <div className="flex flex-col gap-0.5">
        <h2 id="req-title" className="t-title text-fg-strong">{req.title || req.filename}</h2>
        <span className="t-caption text-fg-subtle" dir="auto">
          {req.filename} · {formatBytes(req.size)} · <a href={req.url} target="_blank" rel="noopener noreferrer" className="text-fg-accent hover:underline">افتح بالحجم الكامل</a>
        </span>
      </div>

      <a href={req.url} target="_blank" rel="noopener noreferrer" className="block rounded-control overflow-hidden border border-line bg-sunken">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={req.url} alt={req.alt} className="w-full max-h-[26rem] object-contain" />
      </a>

      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2 t-label">
        <dt className="text-fg-muted">من</dt><dd className="text-fg">{req.mine ? 'أنت' : req.sender}</dd>
        <dt className="text-fg-muted">للدرس</dt>
        <dd>{req.lessonId ? <Link href={lessonHref(req.lessonId)} className="text-fg-accent hover:underline">{req.lessonTitle || req.lessonId}</Link> : <span className="text-fg-subtle">لم يحدد</span>}</dd>
        <dt className="text-fg-muted">النص البديل</dt><dd className="text-fg">{req.alt}</dd>
        {req.note && (<><dt className="text-fg-muted">كلمة {req.mine ? 'منك' : req.sender}</dt><dd className="text-fg">{req.note}</dd></>)}
      </dl>

      {ownRequest ? (
        <p className="t-label text-fg-muted px-3 py-2.5 rounded-control bg-sunken">طلبك أنت: يقرّره قائد آخر للمادة أو المشرف.</p>
      ) : (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="t-label text-fg-muted mb-1">سبب الرفض · يصل {req.sender ? `لـ${req.sender}` : 'لصاحب الطلب'} مع الطلب</legend>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((q) => (
                <button key={q.label} type="button" onClick={() => setReason(q.text)}
                  className="h-8 px-3 rounded-chip border border-line-strong t-caption text-fg hover:bg-hover">
                  {q.label}
                </button>
              ))}
            </div>
            <Textarea aria-label="سبب الرفض" value={reason} onChange={(e) => setReason(e.target.value)} rows={2}
              placeholder="ما الذي يجعلها لا تصلح، وكيف تُصلح؟" />
            <span className="t-caption text-fg-subtle">لا يُرسل الرفض دون سبب.</span>
          </fieldset>
          {error && <p role="alert" className="t-label text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => decide('accept')} disabled={!!busy}>{busy === 'accept' ? '…' : 'اقبلها'}</Button>
            <Button variant="secondary" onClick={() => decide('reject')} disabled={!!busy || reason.trim().length < 3}>
              {busy === 'reject' ? '…' : 'ارفض وأرسل السبب'}
            </Button>
          </div>
        </>
      )}
    </article>
  );
}
