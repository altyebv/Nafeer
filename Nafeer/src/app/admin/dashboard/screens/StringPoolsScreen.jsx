'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, Check, ChevronDown, Copy, CopyPlus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, Button, Card, ConfirmButton, EmptyState, Field, IconButton, Input, PageHeader, Segmented, Select, Textarea, cx } from '@/components/ui';
import { formatDate } from '@/lib/format';
import {
  NOTIF_PLACEHOLDERS, POOL_GROUPS, POOL_MOODS, POOL_NAMES, POOL_TAGS, POOLS,
  emptyEntry, entryFromFallback, serializePools, validatePools,
} from '@/shared/stringPools';
import { ScreenBody } from './AdminFrame';

// ─── String pools ─────────────────────────────────────────────────────────────
// The Basheer app's remote copy: greetings, encouragement, practice insights,
// reminder notifications. Loads the live Firestore doc (app_config/
// string_pools), edits it here, and publishes it whole. The app picks it up on
// its next launch — no content publish needed.
//
// Each entry: a fixed `id` (made when the line is created; the app counts taps
// per line by it), `text` (shown when the student's gender is unknown, or the
// entry has no form for it — so it should read for both), optional male /
// female forms, a weight (higher = drawn more often) and tags that limit when
// it is eligible. Notification entries add a title with the same three forms,
// and are written against a preview of the phone notification with the
// pool's placeholders filled in. Pool names, tags and placeholders are fixed
// by the app (src/shared/stringPools).

let seq = 0;
const withKeys = (pools) => Object.fromEntries(
  Object.entries(pools).map(([name, list]) => [name, list.map((e) => ({ ...e, key: ++seq }))]),
);
const fingerprint = (pools) => JSON.stringify(serializePools(pools));
const NO_PROBLEMS = { errors: [], warnings: [] };
const GENDER_FIELDS = ['text_male', 'text_female', 'title_male', 'title_female'];
const PREVIEW_GENDERS = [
  { id: 'male',   label: 'طالب' },
  { id: 'female', label: 'طالبة' },
];

export function StringPoolsScreen() {
  const [live, setLive] = useState(null);       // the doc as loaded: { configured, pools, unknown, updatedAt, … }
  const [pools, setPools] = useState(null);     // the working copy
  const [active, setActive] = useState(POOL_NAMES[0]);
  const [gender, setGender] = useState('male'); // whose notification the previews show
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    setError(null); setResult(null);
    try {
      const res = await fetch('/api/admin/string-pools');
      if (res.status === 401) { window.location.href = '/admin/login'; return; }
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      setLive(json.data);
      setPools(json.data.configured ? withKeys(json.data.pools) : null);
    } catch (e) { setError(e.message || 'تعذّر التحميل'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const dirty = useMemo(
    () => !!pools && !!live?.pools && fingerprint(pools) !== fingerprint(live.pools),
    [pools, live],
  );
  const check = useMemo(() => (pools ? validatePools(pools) : null), [pools]);

  // Unsaved edits survive nothing — warn before the tab closes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const setPool = (name, fn) => setPools((p) => ({ ...p, [name]: fn(p[name]) }));

  const publish = async () => {
    setBusy(true); setResult(null);
    try {
      const res = await fetch('/api/admin/string-pools', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // The route reads pools as the doc holds them ({ strings: [...] }), not
        // the editor's lists.
        body: JSON.stringify({ pools: serializePools(pools), unknown: live.unknown, baseUpdatedAt: live.updatedAt }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر النشر');
      await load();
      setResult({ ok: true, text: 'نُشرت النصوص. تصل للطلاب عند فتح التطبيق.' });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };

  const status = live?.configured && (
    dirty
      ? <Badge tone="warn">تغييرات لم تُنشر</Badge>
      : live.updatedAt
        ? <span className="t-caption text-fg-subtle">نُشرت {formatDate(live.updatedAt, 'shortDateTime')}{live.updatedBy ? ` · ${live.updatedBy}` : ''}</span>
        : <Badge tone="neutral">لم تُنشر بعد</Badge>
  );

  const actions = pools && (
    <>
      <ConfirmButton
        variant="ghost" size="md" icon={RotateCcw} align="end" disabled={!dirty || busy}
        title="تجاهل التغييرات؟" description="يعود كل شيء إلى النسخة المنشورة."
        confirmLabel="تجاهل" onConfirm={() => setPools(withKeys(live.pools))}
      >
        تراجع
      </ConfirmButton>
      <ConfirmButton
        variant="primary" size="md" tone="confirm" align="end"
        disabled={!dirty || busy || check.errors > 0}
        title="نشر النصوص لطلاب بشير؟"
        description="تحلّ محل النصوص الحالية كلها، ويقرؤها التطبيق عند فتحه التالي."
        confirmLabel="انشر" onConfirm={publish}
      >
        {busy ? 'جارٍ النشر…' : 'انشر'}
      </ConfirmButton>
    </>
  );

  return (
    <ScreenBody>
      <PageHeader
        title="نصوص التطبيق"
        description="التحيات والتشجيع وقراءات التدريب وإشعارات التذكير التي يعرضها بشير. يُختار نص من كل مجموعة عشوائياً بحسب وزنه."
        status={status}
        actions={actions}
      />

      {error && (
        <Card><p role="alert" className="t-body text-danger">{error}</p><Button size="sm" className="mt-3" onClick={load}>أعد المحاولة</Button></Card>
      )}
      {!error && !live && <Card><p className="t-body text-fg-subtle">جارٍ التحميل…</p></Card>}
      {live && !live.configured && (
        <EmptyState title="Firebase غير مهيّأ في هذه البيئة" description="النصوص تُقرأ وتُنشر من Firebase، فلا يمكن تحريرها هنا." />
      )}

      {pools && (
        <div className="flex flex-col gap-4">
          {result && (
            <p role="status" className={cx('p-3 rounded-control t-caption', result.ok ? 'bg-success-surface text-success' : 'bg-danger-surface text-danger')}>
              {result.text}
            </p>
          )}
          {Object.keys(live.unknown || {}).length > 0 && (
            <p className="p-3 rounded-control bg-info-surface t-caption text-fg">
              في المستند مجموعات لا يعرفها التطبيق، تبقى كما هي عند النشر:{' '}
              <span dir="ltr" className="font-mono">{Object.keys(live.unknown).join(', ')}</span>
            </p>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
            <PoolList pools={pools} check={check} active={active} onSelect={setActive} />
            <PoolEditor
              key={active}
              pool={POOLS.find((p) => p.name === active)}
              entries={pools[active]}
              check={check}
              gender={gender}
              onGender={setGender}
              onChange={(fn) => setPool(active, fn)}
            />
          </div>
        </div>
      )}
    </ScreenBody>
  );
}

// ─── Pool list ────────────────────────────────────────────────────────────────
function PoolList({ pools, check, active, onSelect }) {
  const issues = (name, kind) => (pools[name] || []).reduce(
    (n, _, i) => n + (check.byEntry[`${name}:${i}`]?.[kind].length || 0),
    check.byPool[name]?.[kind].length || 0,
  );
  return (
    <Card padding="sm" as="nav" aria-label="المجموعات" className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
      <div className="flex flex-col gap-4">
        {POOL_GROUPS.map((g) => (
          <div key={g.label} className="flex flex-col gap-0.5">
            <h3 className="px-2 mb-1 t-caption font-semibold text-fg-subtle">{g.label}</h3>
            {g.pools.map((p) => {
              const count = pools[p.name].length;
              const errs = issues(p.name, 'errors');
              const warns = issues(p.name, 'warnings');
              return (
                <button key={p.name} type="button" onClick={() => onSelect(p.name)} aria-current={active === p.name ? 'true' : undefined}
                  className={cx('flex items-center gap-2 px-2 py-1.5 rounded-control text-start transition-colors',
                    active === p.name ? 'bg-accent-wash text-fg-accent' : 'text-fg hover:bg-hover')}>
                  <span className="flex-1 t-ui truncate">{p.label}</span>
                  {errs > 0 && <Badge tone="danger" size="sm">{errs}</Badge>}
                  {!errs && warns > 0 && <Badge tone="warn" size="sm">{warns}</Badge>}
                  <span className={cx('t-caption tabular-nums', count ? 'text-fg-muted' : 'text-fg-subtle')}>{count || 'افتراضي'}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </Card>
  );
}

// ─── Pool editor ──────────────────────────────────────────────────────────────
function PoolEditor({ pool, entries, check, gender, onGender, onChange }) {
  const update = (i, patch) => onChange((list) => list.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const remove = (i) => onChange((list) => list.filter((_, j) => j !== i));
  const move = (i, d) => onChange((list) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    return next;
  });
  const add = () => onChange((list) => [...list, { ...emptyEntry(new Set(list.map((e) => e.id))), key: ++seq }]);
  // The app's own lines, as editable entries; a line already in the pool
  // (same app_ ID) is not copied twice.
  const copyFallback = (lines) => onChange((list) => [
    ...list,
    ...lines.filter((f) => !list.some((e) => e.id === f.id)).map((f) => ({ ...entryFromFallback(f), key: ++seq })),
  ]);

  const total = entries.reduce((s, e) => s + (Number(e.weight) > 0 ? Number(e.weight) : 0), 0);

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <Card
        title={<span className="flex items-baseline gap-2 flex-wrap">{pool.label}<span dir="ltr" className="t-caption font-mono text-fg-subtle">{pool.name}</span></span>}
        actions={<Button size="sm" icon={Plus} onClick={add}>نص جديد</Button>}
      >
        {pool.notification ? (
          <NotificationIntro pool={pool} entries={entries} problems={check.byPool[pool.name] || NO_PROBLEMS}
            gender={gender} onGender={onGender} onCopy={copyFallback} />
        ) : (
          <div className="flex flex-col gap-2">
            <p className="t-caption text-fg-subtle">
              {entries.length ? 'ما يظهر إن لم يناسب أيٌّ من هذه النصوص سياق الطالب:' : 'المجموعة فارغة، فيعرض التطبيق نصه الافتراضي:'}
            </p>
            {pool.fallback.map((f, i) => (
              <div key={i} className="p-3 rounded-control bg-sunken flex flex-col gap-1">
                {f.when && <span className="t-caption text-fg-subtle">{f.when}</span>}
                <span className="t-body text-fg">{f.text}</span>
                {f.text_female && <span className="t-caption text-fg-muted">للطالبة: {f.text_female}</span>}
              </div>
            ))}
            {pool.supplied?.length > 0 && (
              <p className="t-caption text-fg-subtle">
                يملأ التطبيق في هذه المجموعة دائماً:{' '}
                {pool.supplied.map((id, i) => <span key={id}>{i > 0 && '، '}<Token id={id} /></span>)}
              </p>
            )}
            <Problems problems={check.byPool[pool.name] || NO_PROBLEMS} />
          </div>
        )}
      </Card>

      {entries.map((entry, i) => (
        <EntryCard
          key={entry.key}
          pool={pool}
          gender={gender}
          index={i}
          entry={entry}
          last={i === entries.length - 1}
          share={total > 0 && Number(entry.weight) > 0 ? Number(entry.weight) / total : 0}
          problems={check.byEntry[`${pool.name}:${i}`] || NO_PROBLEMS}
          onChange={(patch) => update(i, patch)}
          onMove={(d) => move(i, d)}
          onRemove={() => remove(i)}
        />
      ))}

      {entries.length > 0 && (
        <Button icon={Plus} onClick={add} className="self-start">نص جديد</Button>
      )}
    </div>
  );
}

// ─── Notification pool: when, placeholders, the app's own lines ───────────────
function NotificationIntro({ pool, entries, problems, gender, onGender, onCopy }) {
  const present = new Set(entries.map((e) => e.id));
  const missing = pool.fallback.filter((f) => !present.has(f.id));
  const lines = (
    <ul className="flex flex-col gap-2">
      {pool.fallback.map((f) => (
        <FallbackLine key={f.id} line={f} pool={pool} gender={gender} present={present.has(f.id)} onCopy={() => onCopy([f])} />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <dt className="t-label text-fg">متى يُرسل</dt>
          <dd className="t-body text-fg-muted">{pool.sentWhen}</dd>
        </div>
        <div className="flex flex-col gap-1.5">
          <dt className="t-label text-fg">المتغيرات</dt>
          <dd>
            <ul className="flex flex-col gap-1">
              {pool.placeholders.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 t-caption">
                  <Token id={p.id} />
                  <span className="text-fg">{p.label}</span>
                  {p.always && <Badge tone="accent" size="sm">موجود دائماً هنا</Badge>}
                  <span className="text-fg-subtle">{p.hint}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 t-caption text-fg-subtle">
              يملؤها التطبيق بكلمات عربية، فاكتب «فاضل <Token id="days_left" />» لا «فاضل <Token id="days_left" /> يوم».
              وأي متغير قد يغيب فيُتخطّى النص، فاجعل بعض النصوص بلا متغيرات.
              والإيموجي مرحّب به، ويُفضّل القديم منه (🔥 📖 ⏳ 👀 💪) لأن الهواتف القديمة تعرض الجديد مربعات فارغة.
              ويعرض الإشعار بجانب اسم التطبيق السلسلة (أو المادة في الدرس التالي)، فلا حاجة لتكرارها.
            </p>
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-3">
        <span className="t-label text-fg">المعاينة لـ</span>
        <Segmented size="sm" label="المعاينة لـ" items={PREVIEW_GENDERS} value={gender} onChange={onGender} />
        <span className="t-caption text-fg-subtle">والمتغيرات بقيم تجريبية.</span>
      </div>

      <Problems problems={problems} />

      {entries.length === 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="t-caption text-fg-subtle">المجموعة فارغة، فيرسل التطبيق نصوصه هذه. انسخها لتبدأ منها، ثم عدّلها أو أضف إليها:</p>
            <Button size="sm" icon={CopyPlus} onClick={() => onCopy(pool.fallback)}>انسخها كلها إلى المجموعة</Button>
          </div>
          {lines}
        </div>
      ) : (
        <details className="group flex flex-col gap-2">
          <summary className="flex items-center gap-1.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden t-caption text-fg-subtle hover:text-fg-muted">
            <ChevronDown size={14} aria-hidden="true" className="transition-transform group-open:rotate-180" />
            نصوص التطبيق الافتراضية ({pool.fallback.length}) — يرسلها ما دامت هذه المجموعة لم تصله.
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {missing.length > 0 && missing.length < pool.fallback.length && (
              <Button size="sm" variant="ghost" icon={CopyPlus} className="self-start" onClick={() => onCopy(missing)}>انسخ الباقي إلى المجموعة</Button>
            )}
            {missing.length === pool.fallback.length && (
              <Button size="sm" variant="ghost" icon={CopyPlus} className="self-start" onClick={() => onCopy(missing)}>انسخها كلها إلى المجموعة</Button>
            )}
            {lines}
          </div>
        </details>
      )}
    </div>
  );
}

function FallbackLine({ line, pool, gender, present, onCopy }) {
  const entry = useMemo(() => entryFromFallback(line), [line]);
  return (
    <li className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <NotificationPreview entry={entry} pool={pool} gender={gender} className="flex-1 min-w-0" />
      <div className="flex items-center gap-1 shrink-0 sm:flex-col sm:items-end">
        <EntryId id={line.id} />
        <Button size="sm" variant="ghost" icon={present ? Check : Plus} disabled={present} onClick={onCopy}>
          {present ? 'في المجموعة' : 'انسخ'}
        </Button>
      </div>
    </li>
  );
}

// ─── Notification preview ─────────────────────────────────────────────────────
// Roughly what Android shows: the app's name, then the title in bold and the
// body under it — the form for the chosen gender, falling back to the general
// one, with the pool's placeholders filled by sample values. A placeholder the
// pool does not have stays raw and marked, as the app would never send it.
// Beside the app's name, the app's own header: the subject for a next-lesson,
// review or practice reminder, otherwise the live streak. Emoji render as typed.
function NotificationPreview({ entry, pool, gender, className }) {
  const header = ['notif_next_lesson', 'notif_review', 'notif_practice'].includes(pool.name)
    ? NOTIF_PLACEHOLDERS.subject.sample
    : `🔥 ${NOTIF_PLACEHOLDERS.streak.sample}`;
  const pick = (base) => (entry[`${base}_${gender}`] || '').trim() || (entry[base] || '').trim();
  const fill = (s) => s.split(/(\{\w+\})/).map((part, i) => {
    const m = part.match(/^\{(\w+)\}$/);
    if (!m) return part;
    const p = pool.placeholders.find((x) => x.id === m[1]);
    if (!p) return <mark key={i} className="px-0.5 rounded-chip bg-danger-surface text-danger">{part}</mark>;
    return (gender === 'female' && p.sample_female) || p.sample;
  });
  const title = pick('title');
  const text = pick('text');

  return (
    <div dir="rtl" role="group" aria-label="معاينة الإشعار"
      className={cx('p-3 rounded-card bg-raised border border-line shadow-lift flex flex-col gap-1', className)}>
      <div className="flex items-center gap-1.5 t-caption text-fg-subtle">
        <span className="w-5 h-5 rounded-full bg-accent text-fg-on-accent grid place-items-center shrink-0" aria-hidden="true">
          <BookOpen size={12} strokeWidth={2} />
        </span>
        <span className="text-fg-muted">بشير</span>
        <span aria-hidden="true">·</span>
        <span>{header}</span>
        <span aria-hidden="true">·</span>
        <span>الآن</span>
        <ChevronDown size={14} aria-hidden="true" className="ms-auto" />
      </div>
      {title && <p className="t-ui font-semibold text-fg-strong">{fill(title)}</p>}
      {text
        ? <p className="t-label font-normal text-fg-muted">{fill(text)}</p>
        : <p className="t-label font-normal text-fg-subtle">النص فارغ</p>}
    </div>
  );
}

// ─── Small pieces ─────────────────────────────────────────────────────────────
function Token({ id }) {
  return <span dir="ltr" className="font-mono text-fg-accent">{`{${id}}`}</span>;
}

/** A line's fixed ID, copied on click (for reading the app's tap counts). */
function EntryId({ id }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => navigator.clipboard?.writeText(id).then(() => setCopied(true), () => {});
  return (
    <button type="button" onClick={copy} title="انسخ معرّف النص" aria-label={`انسخ المعرّف ${id}`}
      className="inline-flex items-center gap-1 h-6 px-1.5 rounded-chip t-caption text-fg-subtle hover:bg-hover hover:text-fg-muted transition-colors">
      {copied ? <Check size={12} aria-hidden="true" className="text-success" /> : <Copy size={12} aria-hidden="true" />}
      <span dir="ltr" className="font-mono">{id}</span>
      <span role="status" className="sr-only">{copied ? 'نُسخ' : ''}</span>
    </button>
  );
}

function Problems({ problems }) {
  if (!problems.errors.length && !problems.warnings.length) return null;
  return (
    <ul className="flex flex-col gap-1">
      {problems.errors.map((m) => <li key={m} role="alert" className="t-caption text-danger">{m}</li>)}
      {problems.warnings.map((m) => <li key={m} className="t-caption text-warn">{m}</li>)}
    </ul>
  );
}

// ─── Entry ────────────────────────────────────────────────────────────────────
function EntryCard({ pool, gender, index, entry, last, share, problems, onChange, onMove, onRemove }) {
  const [gendered, setGendered] = useState(GENDER_FIELDS.some((f) => entry[f]));
  const toggleTag = (id) => onChange({ tags: entry.tags.includes(id) ? entry.tags.filter((t) => t !== id) : [...entry.tags, id] });
  const unknownTags = entry.tags.filter((t) => !POOL_TAGS.some((p) => p.id === t));

  return (
    <Card padding="sm" className={cx(problems.errors.length > 0 && 'border-danger-border')}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="t-label text-fg-muted tabular-nums">#{index + 1}</span>
          <EntryId id={entry.id} />
          <span className="t-caption text-fg-subtle tabular-nums">
            {share > 0 ? `يُختار نحو ${Math.round(share * 100)}% من المرات حين تتساوى الشروط` : ''}
          </span>
          <span className="flex-1" />
          <IconButton size="sm" icon={ArrowUp} label="انقل لأعلى" disabled={index === 0} onClick={() => onMove(-1)} />
          <IconButton size="sm" icon={ArrowDown} label="انقل لأسفل" disabled={last} onClick={() => onMove(1)} />
          <ConfirmButton variant="ghost" size="sm" icon={Trash2} align="end" label={`احذف النص ${index + 1}`}
            title="حذف هذا النص؟" description="يُحذف من التطبيق عند النشر." onConfirm={onRemove} />
        </div>

        {pool.notification ? (
          <NotificationFields pool={pool} gender={gender} entry={entry} gendered={gendered}
            onGendered={() => setGendered(true)} onChange={onChange} />
        ) : (
          <>
            <Field label="النص العام" hint="يظهر حين لا يُعرف جنس الطالب، أو لا توجد صيغة له — فاكتبه بصيغة تصلح للجميع ما أمكن." required>
              <Textarea dir="rtl" rows={2} value={entry.text} onChange={(e) => onChange({ text: e.target.value })} />
            </Field>

            {gendered ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="للطالب" hint="اختياري — يُستعمل النص العام إن تُرك فارغاً.">
                  <Textarea dir="rtl" rows={2} value={entry.text_male} onChange={(e) => onChange({ text_male: e.target.value })} />
                </Field>
                <Field label="للطالبة" hint="مثل: ابدئي، عايزة.">
                  <Textarea dir="rtl" rows={2} value={entry.text_female} onChange={(e) => onChange({ text_female: e.target.value })} />
                </Field>
              </div>
            ) : (
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setGendered(true)}>أضف صيغة للطالب والطالبة</Button>
            )}
          </>
        )}

        <div className="flex flex-wrap items-end gap-4">
          <Field label="الوزن" hint="1 عادي، 2 ضعف الاحتمال" className="w-32">
            <Input type="number" dir="ltr" min="0.1" step="0.1" value={entry.weight}
              onChange={(e) => onChange({ weight: e.target.value === '' ? '' : Number(e.target.value) })} />
          </Field>
          <fieldset className="flex flex-col gap-1.5 min-w-0">
            <legend className="t-label text-fg mb-1.5">متى يظهر</legend>
            <div className="flex flex-wrap gap-1.5">
              {POOL_TAGS.map((t) => {
                const on = entry.tags.includes(t.id);
                return (
                  <button key={t.id} type="button" aria-pressed={on} title={t.hint} onClick={() => toggleTag(t.id)}
                    className={cx('h-8 px-3 rounded-chip border t-label transition-colors touch-target',
                      on ? 'bg-accent-wash text-fg-accent border-line-accent' : 'text-fg-muted border-line-strong hover:bg-hover')}>
                    {t.label}
                  </button>
                );
              })}
              {unknownTags.map((t) => (
                <button key={t} type="button" onClick={() => toggleTag(t)} title="لا يعرفه التطبيق — اضغط لإزالته"
                  className="h-8 px-3 rounded-chip border t-label bg-danger-surface text-danger border-danger-border">
                  <span dir="ltr" className="font-mono">{t}</span> ×
                </button>
              ))}
            </div>
            <p className="t-caption text-fg-subtle">{entry.tags.length ? 'يظهر حين ينطبق أيٌّ من المختار.' : 'بلا وسوم: يظهر في كل وقت.'}</p>
          </fieldset>
        </div>

        <Problems problems={problems} />
      </div>
    </Card>
  );
}

// ─── Notification entry: title + body in three forms, chips, preview ──────────
function NotificationFields({ pool, gender, entry, gendered, onGendered, onChange }) {
  // The field a placeholder chip writes into: the last one focused (its caret
  // survives the blur), else the end of the general body.
  const els = useRef({});
  const target = useRef(null);
  const bind = (field) => ({
    ref: (el) => { els.current[field] = el; },
    dir: 'rtl',
    value: entry[field],
    onChange: (e) => onChange({ [field]: e.target.value }),
    onFocus: () => { target.current = field; },
  });
  const insert = (token) => {
    const field = target.current && els.current[target.current] ? target.current : 'text';
    const el = els.current[field];
    const value = entry[field] || '';
    const focused = target.current === field && el;
    const start = focused ? el.selectionStart : value.length;
    const end = focused ? el.selectionEnd : value.length;
    onChange({ [field]: value.slice(0, start) + token + value.slice(end) });
    target.current = field;
    const caret = start + token.length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret, caret); });
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_18rem] items-start">
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="t-caption text-fg-subtle">أدرج متغيراً حيث المؤشر:</span>
          {pool.placeholders.map((p) => (
            <button key={p.id} type="button" title={p.hint} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{${p.id}}`)}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-chip border border-line-strong t-caption text-fg-muted hover:bg-hover transition-colors touch-target">
              {p.label}
              <Token id={p.id} />
            </button>
          ))}
        </div>

        <Field label="العنوان" hint="السطر العريض في الإشعار. اختياري: إن تُرك فارغاً ظهر النص وحده.">
          <Input {...bind('title')} />
        </Field>
        <Field label="النص العام" hint="يظهر حين لا يُعرف جنس الطالب، أو لا توجد صيغة له — فاكتبه بصيغة تصلح للجميع ما أمكن." required>
          <Textarea rows={2} {...bind('text')} />
        </Field>

        {gendered ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-3">
              <Field label="العنوان للطالب" hint="اختياري — يُستعمل العام إن تُرك فارغاً.">
                <Input {...bind('title_male')} />
              </Field>
              <Field label="النص للطالب">
                <Textarea rows={2} {...bind('text_male')} />
              </Field>
            </div>
            <div className="flex flex-col gap-3">
              <Field label="العنوان للطالبة" hint="مثل: إلحقي، عارفة.">
                <Input {...bind('title_female')} />
              </Field>
              <Field label="النص للطالبة">
                <Textarea rows={2} {...bind('text_female')} />
              </Field>
            </div>
          </div>
        ) : (
          <Button variant="ghost" size="sm" className="self-start" onClick={onGendered}>أضف صيغة للطالب والطالبة</Button>
        )}

        <MoodField pool={pool} mood={entry.mood} onChange={(mood) => onChange({ mood })} />
      </div>

      <div className="flex flex-col gap-1.5 xl:sticky xl:top-4">
        <span className="t-caption text-fg-subtle">{gender === 'female' ? 'كما تراه طالبة' : 'كما يراه طالب'}</span>
        <NotificationPreview entry={entry} pool={pool} gender={gender} />
      </div>
    </div>
  );
}

// ─── Mood: the comrade's face beside the line ─────────────────────────────────
// Blank = the pool's own face. A key the app does not know (written outside
// this editor) stays listed so it is not lost unseen; its warning says so.
function MoodField({ pool, mood, onChange }) {
  const label = (id) => POOL_MOODS.find((m) => m.id === id)?.label || id;
  const unknown = mood && !POOL_MOODS.some((m) => m.id === mood);
  return (
    <Field label="وجه الرفيق" hint="الصورة بجانب الإشعار: أحمد للطالب، شيماء للطالبة." className="sm:max-w-xs">
      <Select value={mood || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{`وجه المجموعة (${label(pool.defaultMood)})`}</option>
        {POOL_MOODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        {unknown && <option value={mood}>{mood}</option>}
      </Select>
    </Field>
  );
}
