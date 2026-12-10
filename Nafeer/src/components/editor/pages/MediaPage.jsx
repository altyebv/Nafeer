'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMediaStore } from '@/store/mediaStore';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';
import { useLayout } from '@/hooks/useBreakpoint';
import { SUBJECTS_BY_ID, SUBJECTS_CATALOG, TRACK_CONFIG } from '@/shared/curriculum';
import EditorPage from '@/components/editor/layout/EditorPage';
import { lessonHref } from '@/components/editor/layout/nav';
import MediaRequests from '@/components/editor/media/MediaRequests';
import { formatBytes } from '@/lib/format';
import { NOUNS, arCount } from '@/lib/arCount';
import { Badge, Button, ConfirmButton, EmptyState, Field, IconButton, Input, Select, Textarea, cx } from '@/components/ui';
import Drawer from '@/components/ui/Drawer';
import { Check, Copy, Image as ImageIcon, Search, Upload, X } from 'lucide-react';

// ─── MediaPage ────────────────────────────────────────────────────────────────
// UI pass U6 (canvas «Media · proposed»):
//   1. contributors upload as a request; a lead accepts or rejects it
//      (MediaRequests, and the lead's /editor/lead/media)
//   2. bigger pictures, one line under each: a readable name and where it is used
//   3. unused pictures and missing alt text are flagged and filterable
//   4. a panel shows the picture with its alt text, editable by whoever may
//   5. one upload button; a file dropped anywhere on the page starts it
// The owner still uploads straight into the library.

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,image/svg+xml';

const nameOf = (m) => m.title || m.filename?.replace(/\.[a-z0-9]+$/i, '') || 'صورة';

// One line under a tile: what needs doing first, else where it is used.
function usageLine(m) {
  if (!m.alt?.trim()) return { text: 'بلا نص بديل', warn: true };
  const lessons = [...new Set((m.usage || []).map((u) => u.lessonId))];
  if (!m.usage) return { text: '' };
  if (!lessons.length) return { text: 'غير مستعملة', warn: true };
  if (lessons.length === 1) return { text: `في «${m.usage[0].title}»` };
  return { text: lessons.length === 2 ? 'في درسين' : `في ${lessons.length} دروس` };
}

const FILTERS = [
  { id: 'all',    label: 'الكل',          test: () => true },
  { id: 'unused', label: 'غير مستعملة',   test: (m) => m.usage && !m.usage.length },
  { id: 'noalt',  label: 'بلا نص بديل',   test: (m) => !m.alt?.trim() },
  { id: 'gif',    label: 'متحركة',        test: (m) => m.type === 'GIF' },
];

export default function MediaPage({ subjectId, contributor, canCurate = false }) {
  const isAdmin = contributor?.role === 'admin';
  const { media, mediaLoading, mediaError, setMedia, setMediaLoading, setMediaError, addMediaItem, removeMediaItem } = useMediaStore();
  const subject = useDataStore(useShallow((s) => s.subject));
  const inline = useLayout().isDesktop;

  const [view, setView]                   = useState('library');   // 'library' | 'requests'
  const [filter, setFilter]               = useState('all');
  const [search, setSearch]               = useState('');
  const [adminSubject, setAdminSubject]   = useState(subjectId || 'all');
  const [openId, setOpenId]               = useState(null);
  const [mine, setMine]                   = useState(null);        // my requests (contributors)
  const [droppedFile, setDroppedFile]     = useState(null);
  const [dragging, setDragging]           = useState(false);
  const [uploading, setUploading]         = useState(false);
  const [uploadError, setUploadError]     = useState(null);
  const fileRef = useRef(null);

  // ── Loading: the library with usage, and (contributors) their requests ────
  const fetchMedia = useCallback(async () => {
    setMediaLoading(true);
    try {
      const params = new URLSearchParams({ usage: '1' });
      if (isAdmin && adminSubject !== 'all') params.set('subjectId', adminSubject);
      const json = await fetch(`/api/media?${params}`).then((r) => r.json());
      if (!json.ok) throw new Error(json.error || 'فشل تحميل الوسائط');
      setMedia(json.data);
    } catch (e) { setMediaError(e.message); }
  }, [isAdmin, adminSubject]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchMine = useCallback(async () => {
    if (isAdmin) return;
    try {
      const json = await fetch('/api/media/requests').then((r) => r.json());
      if (json.ok) setMine(json.data.mine);
    } catch { /* the header just shows no count */ }
  }, [isAdmin]);

  useEffect(() => { fetchMedia(); }, [fetchMedia]);
  useEffect(() => { fetchMine(); }, [fetchMine]);

  // ── Upload: the owner straight in, a contributor through a request ────────
  const startUpload = (files) => {
    const file = files?.[0];
    if (!file) return;
    if (isAdmin) { uploadDirect(files); return; }
    setDroppedFile(file);
    setView('requests');
  };

  const uploadDirect = async (files) => {
    setUploading(true); setUploadError(null);
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('subjectId', adminSubject === 'all' ? (subjectId || 'common') : adminSubject);
      try {
        const json = await fetch('/api/media', { method: 'POST', body: fd }).then((r) => r.json());
        if (!json.ok) throw new Error(json.error);
        addMediaItem({ ...json.data, usage: [] });
      } catch (e) { setUploadError(`فشل رفع «${file.name}»: ${e.message}`); }
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const updateItem = (item) => setMedia(media.map((m) => (m.contentId === item.contentId ? { ...m, ...item } : m)));

  // ── Derived ───────────────────────────────────────────────────────────────
  const term = search.trim().toLowerCase();
  const active = FILTERS.find((f) => f.id === filter) || FILTERS[0];
  const filtered = media.filter((m) => active.test(m)
    && (!term || `${m.title || ''} ${m.filename} ${m.alt || ''}`.toLowerCase().includes(term)));
  const usedCount = media.filter((m) => m.usage?.length).length;
  const noAltCount = media.filter((m) => !m.alt?.trim()).length;
  const pendingMine = (mine || []).filter((r) => r.status === 'pending');
  const open = media.find((m) => m.contentId === openId) || null;
  const catalog = subjectId ? SUBJECTS_BY_ID[subjectId] : null;
  const track = catalog ? TRACK_CONFIG[catalog.track] : null;

  if (view === 'requests') {
    return (
      <MediaRequests
        subjectId={subjectId}
        initialFile={droppedFile}
        mine={mine}
        onBack={() => { setView('library'); setDroppedFile(null); }}
        onChanged={() => { fetchMine(); fetchMedia(); }}
      />
    );
  }

  const panel = open && (
    <MediaDetail key={open.contentId} item={open} inline={inline} isAdmin={isAdmin}
      canEdit={canCurate || open.uploadedBy === contributor?.id}
      onClose={() => setOpenId(null)} onUpdated={updateItem}
      onDeleted={() => { removeMediaItem(open.contentId); setOpenId(null); }} />
  );

  return (
    <EditorPage width={inline && open ? 'full' : 'wide'}>
      <div
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); setDragging(false); startUpload(e.dataTransfer.files); }}
        className={cx('relative flex flex-col gap-5 min-h-[60vh] rounded-card', dragging && 'outline-2 outline-dashed outline-line-accent outline-offset-8')}
      >
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="t-caption text-fg-subtle">
              {isAdmin ? 'كل المواد' : `${subject?.nameAr || catalog?.nameAr || ''}${track ? ` · ${track.label}` : ''}`}
            </span>
            <h1 className="t-h1 text-fg-strong">الوسائط</h1>
            <span className="t-label text-fg-muted">
              {arCount(media.length, NOUNS.image, 'لا صور بعد')}{media.length ? ` · ${usedCount ? `${usedCount} مستعملة في دروس` : 'لا شيء مستعمل في الدروس'}` : ''}
              {noAltCount > 0 && <> · <span className="text-warn">{noAltCount} بلا نص بديل</span></>}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <Select aria-label="المادة" value={adminSubject} onChange={(e) => setAdminSubject(e.target.value)} className="w-auto">
                <option value="all">كل المواد</option>
                <option value="common">مشترك</option>
                {SUBJECTS_CATALOG.map((s) => <option key={s.id} value={s.id}>{s.nameAr}</option>)}
              </Select>
            )}
            {!isAdmin && (
              <Button variant="secondary" onClick={() => setView('requests')}>
                طلباتي{pendingMine.length > 0 && <Badge size="sm" tone="warn" className="ms-1.5">{pendingMine.length} بانتظار</Badge>}
              </Button>
            )}
            <Button variant="primary" icon={Upload} as="label" disabled={uploading}>
              {uploading ? 'جارٍ الرفع…' : isAdmin ? 'ارفع صوراً' : 'اطلب رفع صورة'}
              <input ref={fileRef} type="file" accept={ACCEPT} multiple={isAdmin} className="sr-only"
                onChange={(e) => { startUpload(e.target.files); e.target.value = ''; }} />
            </Button>
          </div>
        </header>

        {!isAdmin && (
          <p className="t-caption text-fg-subtle -mt-2">تُرفع الصورة للمكتبة بعد أن يقبلها قائد المادة. اسحب صورة إلى أي مكان في الصفحة لتبدأ طلباً.</p>
        )}
        {uploadError && <p role="alert" className="t-label text-danger">{uploadError}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-56">
            <span className="sr-only">ابحث في الصور</span>
            <Search size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-fg-subtle" aria-hidden="true" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالاسم أو النص البديل…" className="ps-9" />
          </label>
          <div role="radiogroup" aria-label="تصفية الصور" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const n = media.filter(f.test).length;
              if (f.id !== 'all' && !n) return null;
              return (
                <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
                  className={cx('inline-flex items-center gap-1.5 h-9 px-3 rounded-chip border t-label transition-colors',
                    filter === f.id ? 'bg-accent-wash border-line-accent text-fg-accent' : 'border-line-strong text-fg hover:bg-hover')}>
                  {f.label}<span className="t-caption tabular-nums opacity-75">{n}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start gap-6">
          <section aria-label="الصور" className="flex-1 min-w-0">
            {mediaError ? (
              <EmptyState title="تعذّر تحميل الصور" description={mediaError} action={<Button onClick={fetchMedia}>أعد المحاولة</Button>} />
            ) : mediaLoading && !media.length ? (
              <p className="t-body text-fg-subtle">جارٍ التحميل…</p>
            ) : filtered.length === 0 && !pendingMine.length ? (
              <EmptyState icon={ImageIcon}
                title={media.length ? 'لا نتائج مطابقة' : 'لا صور في المكتبة بعد'}
                description={media.length ? 'جرّب كلمة أخرى أو تصفية أخرى.'
                  : isAdmin ? 'ارفع أول صورة، أو اسحبها إلى هنا.' : 'اطلب رفع أول صورة: يقبلها قائد المادة فتظهر هنا للجميع.'} />
            ) : (
              <ul className={cx('grid gap-4 grid-cols-2 sm:grid-cols-3', open && inline ? 'xl:grid-cols-3' : 'lg:grid-cols-4')}>
                {filter === 'all' && !term && pendingMine.map((r) => (
                  <li key={r.contentId}>
                    <button type="button" onClick={() => setView('requests')} className="w-full text-start flex flex-col gap-1.5 group">
                      <span className="relative block aspect-[4/3] rounded-card overflow-hidden border border-dashed border-warn-border bg-sunken">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.url} alt="" className="w-full h-full object-cover opacity-60" loading="lazy" />
                        <span className="absolute top-2 start-2"><Badge size="sm" tone="warn">طلبك · بانتظار القائد</Badge></span>
                      </span>
                      <span className="t-label text-fg-strong truncate">{r.title || nameOf(r)}</span>
                    </button>
                  </li>
                ))}
                {filtered.map((m) => {
                  const line = usageLine(m);
                  return (
                    <li key={m.contentId}>
                      <button type="button" onClick={() => setOpenId(m.contentId)} aria-current={openId === m.contentId ? 'true' : undefined}
                        className="w-full text-start flex flex-col gap-1.5 group">
                        <span className={cx('block aspect-[4/3] rounded-card overflow-hidden border bg-sunken transition-colors',
                          openId === m.contentId ? 'border-line-accent ring-2 ring-line-accent' : 'border-line group-hover:border-line-strong')}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={m.url} alt={m.alt || ''} className="w-full h-full object-cover" loading="lazy" />
                        </span>
                        <span className="t-label text-fg-strong truncate">{nameOf(m)}</span>
                        <span className={cx('t-caption truncate -mt-1', line.warn ? 'text-warn' : 'text-fg-muted')}>
                          {line.text}{m.type === 'GIF' ? `${line.text ? ' · ' : ''}متحركة` : ''}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {inline && panel}
        </div>
      </div>

      {!inline && open && <Drawer onClose={() => setOpenId(null)} labelledBy="media-detail-title" size="lg">{panel}</Drawer>}
    </EditorPage>
  );
}

// ─── The picture, its alt text and where it is used ──────────────────────────
function MediaDetail({ item, inline, isAdmin, canEdit, onClose, onUpdated, onDeleted }) {
  const [title, setTitle] = useState(item.title || '');
  const [alt, setAlt] = useState(item.alt || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const dirty = title !== (item.title || '') || alt !== (item.alt || '');
  const lessons = useMemo(() => item.usage || [], [item.usage]);

  const save = async () => {
    setSaving(true); setError(null);
    try {
      const json = await fetch(`/api/media/${item.contentId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'edit', title, alt }),
      }).then((r) => r.json());
      if (!json.ok) throw new Error(json.error);
      onUpdated({ contentId: item.contentId, title: json.data.title, alt: json.data.alt });
    } catch (e) { setError(e.message); }
    setSaving(false);
  };

  const remove = async () => {
    const json = await fetch(`/api/media/${item.contentId}`, { method: 'DELETE' }).then((r) => r.json()).catch(() => ({}));
    if (json.ok) onDeleted(); else setError(json.error || 'تعذّر الحذف');
  };

  const copy = () => navigator.clipboard.writeText(item.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });

  return (
    <aside aria-labelledby="media-detail-title"
      className={cx('flex flex-col min-h-0', !inline && 'h-full',
        inline && 'w-[28rem] shrink-0 sticky top-24 max-h-[calc(100dvh-8rem)] rounded-card border border-line-strong bg-raised overflow-hidden')}>
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-line">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h2 id="media-detail-title" className="t-title text-fg-strong truncate">{nameOf(item)}</h2>
          <span className="t-caption text-fg-subtle truncate" dir="auto">{item.filename} · {formatBytes(item.size)}{item.type === 'GIF' ? ' · متحركة' : ''}</span>
        </div>
        <IconButton icon={X} size="sm" label="إغلاق" onClick={onClose} />
      </div>

      <div className="flex flex-col gap-4 p-4 overflow-y-auto min-h-0">
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="block rounded-control overflow-hidden border border-line bg-sunken">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.url} alt={item.alt || ''} className="w-full max-h-72 object-contain" />
        </a>

        {canEdit ? (
          <>
            <Field label="الاسم" hint="اسم مقروء يظهر تحت الصورة">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={nameOf(item)} />
            </Field>
            <Field label="النص البديل" hint="يقرؤه قارئ الشاشة للطالب">
              <Textarea value={alt} onChange={(e) => setAlt(e.target.value)} rows={3} placeholder="صف ما في الصورة كما يحتاجه الطالب…" />
            </Field>
            {error && <p role="alert" className="t-label text-danger">{error}</p>}
            {dirty && <Button variant="primary" onClick={save} disabled={saving} className="w-fit">{saving ? 'جارٍ الحفظ…' : 'احفظ'}</Button>}
          </>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="t-label text-fg-muted">النص البديل · يقرؤه قارئ الشاشة للطالب</span>
            <p className={cx('t-body', item.alt ? 'text-fg' : 'text-warn')}>{item.alt || 'لا نص بديل بعد. يضيفه قائد المادة.'}</p>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="t-label text-fg-muted">مستعملة في</span>
          {!item.usage ? <span className="t-caption text-fg-subtle">—</span>
            : !lessons.length ? <span className="t-label text-warn">لا يعرضها أي درس بعد</span>
            : (
              <ul className="flex flex-col gap-1">
                {lessons.map((u) => (
                  <li key={`${u.lessonId}-${u.section}`} className="t-label">
                    <Link href={lessonHref(u.lessonId)} className="text-fg-accent hover:underline">{u.title}</Link>
                    <span className="text-fg-subtle"> ← القسم {u.section}</span>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-line mt-auto">
        <Button variant="secondary" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'نُسخ' : 'نسخ الرابط'}</Button>
        {isAdmin && !lessons.length && (
          <ConfirmButton variant="ghost" title="حذف هذه الصورة؟" description="تُحذف من المكتبة والتخزين، ولا رجعة فيها." onConfirm={remove} align="end">
            حذف
          </ConfirmButton>
        )}
      </div>
    </aside>
  );
}
