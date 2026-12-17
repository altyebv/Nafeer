'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, Search, TriangleAlert } from 'lucide-react';
import { Badge, Button, Dialog, Input, Segmented, Select, Tabs, Textarea, cx } from '@/components/ui';
import { useWidgetStore } from '@/store/widgetStore';
import { useSubjectStore } from '@/store/subjectStore';
import { useAtlasSync } from '@/hooks/useAtlasSync';
import WidgetStage from '@/components/widgets/WidgetStage';
import {
  KIND_LABEL, TASK_DONE_MAX, TASK_TEXT_MAX, TITLE_MAX, checkWidgetBlock, setParam, stillFor, stillUrl, widgetMeta,
} from '@/shared/widgets';
import { formatNumber } from '@/lib/format';

// ─── WidgetBlockEditor (docs/widgets.md §6, docs/together.md C5) ─────────────
// A WIDGET block, open in the lesson editor. Nafeer writes blocks, never
// code: the author picks a widget from the catalogue (or one written in
// Nafeer for this block's request, once accepted) and fills its params,
// challenge and task. The widget runs live in the side column's phone (or
// under the block on narrow screens), from its real files.
//
//   no widget, no request  → choose: pick one, or ask for a new one
//   a request being written → its form
//   a request posted       → where it is, from the lesson GET; once accepted, «اضبطها»
//   a widget               → title, the invite line, two tabs (settings, challenge), one check line

const REQUEST_DOES_MAX = 180;
const REQUEST_LEARNS_MAX = 160;

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الاتصال بالخادم');
  return json.data;
}

/** The value as the form shows it, or the default. */
const shown = (v) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

// The side column (and its phone) shows from xl (1280px), as LessonEditorPage's aside.
const XL = '(min-width: 1280px)';
const subscribeXl = (fn) => { const m = window.matchMedia(XL); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn); };
const useXl = () => useSyncExternalStore(subscribeXl, () => window.matchMedia(XL).matches, () => true);

function useDebounced(value, ms = 600) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export default function WidgetBlockEditor({ block, update, patchMeta, lessonId }) {
  const catalogue = useWidgetStore((s) => s.catalogue);
  const min = useWidgetStore((s) => s.min);
  const request = useWidgetStore((s) => s.requests[block.id]);
  const meta = widgetMeta(block.metadata);
  const needId = meta.request?.needId || request?.needId || null;
  const draft = useWidgetStore((s) => (needId ? s.drafts[needId] : undefined));
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const st = useWidgetStore.getState();
    st.loadCatalogue();
    st.loadMin();
  }, []);

  // A draft is read once it can be tried: sent for review or accepted, or named.
  const codeReady = ['delivered', 'accepted'].includes(request?.status) || request?.code?.status === 'added';
  const namesDraft = !!meta.widget && catalogue && !catalogue.widgets?.[meta.widget];
  useEffect(() => {
    if (needId && (codeReady || namesDraft)) useWidgetStore.getState().loadDraft(needId);
  }, [needId, codeReady, namesDraft]);

  const entry = meta.widget
    ? catalogue?.widgets?.[meta.widget] || (draft?.name === meta.widget ? draft.entry : null)
    : null;

  const pick = (name, e) => {
    patchMeta({ widget: name, title: e.title || 'تجربة', still: e.still || stillFor(name), params: {}, task: undefined });
    setPicking(false);
    setAsking(false);
  };

  let body;
  if (meta.widget) {
    body = (
      <WidgetSetup block={block} meta={meta} entry={entry} draft={draft} catalogue={catalogue}
        min={typeof min === 'number' ? min : null} update={update} patchMeta={patchMeta} onChange={() => setPicking(true)} />
    );
  } else if (needId) {
    body = <RequestStatus block={block} meta={meta} request={request} draft={draft} needId={needId}
      onSetUp={() => draft?.entry && pick(draft.name, draft.entry)} onPick={() => setPicking(true)}
      onForget={() => patchMeta({ request: undefined })} />;
  } else if (asking || meta.request) {
    body = <RequestForm block={block} meta={meta} lessonId={lessonId} update={update} patchMeta={patchMeta}
      onCancel={() => { setAsking(false); patchMeta({ request: undefined }); }} onPick={() => setPicking(true)} />;
  } else {
    body = (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button type="button" onClick={() => setPicking(true)}
          className="flex flex-col items-start gap-1 p-4 rounded-card border border-line-strong hover:border-line-accent hover:bg-hover text-start transition-colors">
          <span className="t-ui font-semibold text-fg-strong">اختر تجربة موجودة</span>
          <span className="t-caption text-fg-muted">
            {catalogue ? `${formatNumber(Object.keys(catalogue.widgets || {}).length)} تجربة في التطبيق. ` : ''}تضبط أرقامها وتحدّيها، بلا برمجة.
          </span>
        </button>
        <button type="button" onClick={() => setAsking(true)}
          className="flex flex-col items-start gap-1 p-4 rounded-card border border-line-strong hover:border-line-accent hover:bg-hover text-start transition-colors">
          <span className="t-ui font-semibold text-fg-strong">اطلب تجربة جديدة</span>
          <span className="t-caption text-fg-muted">تصف ما يفعله الطالب وما يتعلمه، ويكتبها مطوّر في نفير.</span>
        </button>
      </div>
    );
  }

  return (
    <>
      {body}
      <WidgetPicker open={picking} onClose={() => setPicking(false)} catalogue={catalogue}
        min={typeof min === 'number' ? min : null} current={meta.widget} onPick={pick} />
    </>
  );
}

// ─── The picker ───────────────────────────────────────────────────────────────

function WidgetPicker({ open, onClose, catalogue, min, current, onPick }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [chosen, setChosen] = useState(current || null);
  useEffect(() => { if (open) setChosen(current || null); }, [open, current]);

  const list = useMemo(() => Object.entries(catalogue?.widgets || {})
    .map(([name, e]) => ({ name, ...e }))
    .filter((w) => kind === 'all' || (kind === 'none' ? !w.kind : w.kind === kind))
    .filter((w) => { const q = query.trim(); return !q || `${w.title} ${w.name}`.includes(q); })
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'ar')), [catalogue, kind, query]);
  const sel = chosen ? catalogue?.widgets?.[chosen] : null;
  const late = (w) => min !== null && Number(w.since) > min;

  return (
    <Dialog open={open} onClose={onClose} size="xl" title="اختيار التجربة"
      description="التجارب الموجودة في التطبيق. تختار واحدة وتضبط أرقامها وتحدّيها."
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button variant="primary" disabled={!sel} onClick={() => sel && onPick(chosen, sel)}>
            {sel ? `اختر «${sel.title}»` : 'اختر تجربة'}
          </Button>
        </>
      )}>
      {!catalogue ? <p className="t-label text-fg-muted">يُحمَّل الفهرس…</p> : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex-1 min-w-[12rem] max-w-xs">
              <span className="sr-only">ابحث</span>
              <Search size={14} className="absolute top-1/2 -translate-y-1/2 start-3 text-fg-subtle" aria-hidden="true" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث: عدسة، دائرة، بانيت…" className="ps-8" />
            </label>
            <Segmented size="sm" label="نوع التجربة" value={kind} onChange={setKind}
              items={[{ id: 'all', label: 'الكل' }, ...Object.entries(KIND_LABEL).map(([id, label]) => ({ id, label }))]} />
            <span className="flex-1" />
            <span className="t-caption text-fg-subtle">
              {min === null ? 'الإصدار الأدنى للتطبيق غير معروف هنا' : `الإصدار الأدنى للتطبيق اليوم: ${min}`}
            </span>
          </div>
          <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[60vh] overflow-y-auto p-0.5">
            {list.map((w) => (
              <li key={w.name}>
                <button type="button" aria-pressed={chosen === w.name} onClick={() => setChosen(w.name)}
                  onDoubleClick={() => onPick(w.name, w)}
                  className={cx('w-full flex flex-col gap-1.5 p-2 rounded-card border text-start transition-colors',
                    chosen === w.name ? 'border-accent-hover bg-accent-wash' : 'border-line hover:border-line-strong')}>
                  {stillUrl(w.still)
                    ? <img src={stillUrl(w.still)} alt="" loading="lazy" className="w-full aspect-video object-cover rounded-control bg-page" />
                    : <span className="w-full aspect-video rounded-control bg-sunken" />}
                  <span className="t-label text-fg-strong">{w.title}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {w.kind ? <Badge size="sm" tone="info" dot={false}>{KIND_LABEL[w.kind]}</Badge> : <Badge size="sm">قبل الطقم</Badge>}
                    <span dir="ltr" className="font-mono t-caption text-fg-subtle">{w.name}</span>
                  </span>
                  {late(w)
                    ? <Badge size="sm" tone="warn">في الإصدار {w.since} — الأدنى {min}</Badge>
                    : <span className="t-caption text-fg-subtle">{pickerNote(w)}</span>}
                </button>
              </li>
            ))}
          </ul>
          {sel && late(sel) && (
            <p className="flex items-start gap-2 p-3 rounded-control bg-warn-surface border border-warn-border text-warn t-label font-normal">
              <TriangleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              «{sel.title}» تصل الطلاب مع الإصدار {sel.since}. تستطيع اختيارها وكتابة الدرس حولها الآن، لكن العنصر لا يُنشر حتى يصير الإصدار الأدنى {sel.since}.
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}

function pickerNote(w) {
  if (!w.params) return 'بلا نموذج إعدادات';
  const n = Object.keys(w.params).length;
  const g = Object.keys(w.goals || {}).length;
  if (w.kind === 'decide') return 'تُحسب مراجعةً لمفهوم';
  return `${formatNumber(n)} إعدادات${g ? ` · ${g === 1 ? 'تحدٍّ جاهز' : `${formatNumber(g)} تحدّيات جاهزة`}` : ''}`;
}

// ─── The setup: title, line, settings, challenge, check, stage ───────────────

function WidgetSetup({ block, meta, entry, draft, catalogue, min, update, patchMeta, onChange }) {
  const [tab, setTab] = useState('settings');
  const wide = useXl();
  const params = meta.params && typeof meta.params === 'object' ? meta.params : {};
  const issues = entry || catalogue ? checkWidgetBlock(block, entry, { minVersionCode: min }) : [];
  const first = issues[0];
  const changed = Object.keys(params).filter((k) => k !== 'goal').length;
  const total = entry?.params ? Object.keys(entry.params).length : 0;
  const goalLabel = params.goal === undefined ? null : typeof params.goal === 'string' ? params.goal : params.goal === true ? 'default' : params.goal?.is;

  // The live widget: from its files, a little after the author stops typing.
  const stageParams = useDebounced(params);
  const source = useMemo(() => {
    if (!meta.widget || !entry) return null;
    if (entry.draft) return draft?.files ? { name: meta.widget, draft: true, html: draft.files.html, js: draft.files.js } : null;
    return { name: meta.widget };
  }, [meta.widget, entry, draft]);

  useEffect(() => {
    const st = useWidgetStore.getState();
    if (wide && source) st.setStage({ blockId: block.id, source, params: stageParams, title: meta.title || entry?.title || 'تجربة' });
    else st.clearStage(block.id);
  }, [wide, source, stageParams, block.id, meta.title, entry?.title]);
  useEffect(() => () => useWidgetStore.getState().clearStage(block.id), [block.id]);

  const setP = (key, value) => patchMeta({ params: setParam(params, key, value, entry?.params?.[key]) });
  // A draft's still is not served yet: its own SVG, drawn as an image (no script runs in one).
  const still = entry?.draft
    ? (draft?.files?.svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(draft.files.svg)}` : null)
    : stillUrl(meta.still || entry?.still);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {still ? <img src={still} alt="" className="w-16 h-9 object-cover rounded-chip bg-page border border-line" /> : null}
        <label className="flex-1 min-w-[10rem] max-w-xs">
          <span className="sr-only">العنوان</span>
          <Input value={meta.title ?? ''} maxLength={TITLE_MAX} placeholder={entry?.title || 'تجربة'}
            onChange={(e) => patchMeta({ title: e.target.value })} />
        </label>
        <span dir="ltr" className="font-mono t-caption text-fg-subtle">{meta.widget}</span>
        {entry?.draft && <Badge size="sm" tone="special" dot={false}>كُتبت في نفير</Badge>}
        <span className="flex-1" />
        <Button size="sm" variant="secondary" onClick={onChange}>بدّل التجربة</Button>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="t-label text-fg">سطر الدعوة <span className="t-caption text-fg-subtle">يراه الطالب فوق التجربة</span></span>
        <Input value={block.content || ''} maxLength={200} placeholder="جرّب ترمي الكورة والريشة مع بعض…"
          onChange={(e) => update({ content: e.target.value })} />
      </label>

      {!entry ? (
        <p className="t-label text-fg-muted">{catalogue ? `التجربة «${meta.widget}» ليست في الفهرس.` : 'يُحمَّل الفهرس…'}</p>
      ) : (
        <>
          <div className="border-b border-line">
            <Tabs idBase={`widget-${block.id}`} label="إعداد التجربة" value={tab} onChange={setTab}
              items={[
                { id: 'settings', label: entry.params ? `الإعدادات · ${changed} من ${total} مغيّر` : 'الإعدادات' },
                { id: 'challenge', label: goalLabel ? `التحدي · ${goalLabel}` : 'التحدي' },
              ]} />
          </div>

          {tab === 'settings' ? (
            entry.params ? (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-x-4 gap-y-4">
                  {Object.entries(entry.params).filter(([k]) => k !== 'goal').map(([key, spec]) => (
                    <ParamField key={key} name={key} spec={spec} value={params[key]} onChange={(v) => setP(key, v)} />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Button size="sm" variant="ghost" disabled={!changed}
                    onClick={() => patchMeta({ params: params.goal === undefined ? {} : { goal: params.goal } })}>
                    أرجع الكل للأصل
                  </Button>
                  <span className="t-caption text-fg-subtle">يُحفظ ما غيّرته فقط؛ الباقي على أصله في التطبيق</span>
                </div>
              </div>
            ) : (
              <p className="t-label text-fg-muted">بلا نموذج إعدادات: إعدادات «{entry.title}» مكتوبة في صفحتها.</p>
            )
          ) : (
            <ChallengeEditor entry={entry} meta={meta} params={params} patchMeta={patchMeta} />
          )}
        </>
      )}

      <div className={cx('flex items-start gap-2 pt-3 border-t border-line t-label font-normal',
        !first ? 'text-success' : first.level === 'error' ? 'text-danger' : 'text-warn')} role="status">
        {!first ? <Check size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          : first.level === 'error' ? <CircleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            : <TriangleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />}
        <span className="flex-1">
          {!first ? `جاهزة: ${entry?.draft ? 'كُتبت في نفير' : `في الفهرس ومن الإصدار ${entry?.since}`}، والإعدادات والتحدي سليمة`
            : first.text}
          {issues.length > 1 && <span className="text-fg-subtle"> · و{formatNumber(issues.length - 1)} غيرها</span>}
        </span>
      </div>
      {issues.length > 1 && (
        <ul className="flex flex-col gap-1 -mt-2 t-caption">
          {issues.slice(1).map((i, n) => <li key={n} className={i.level === 'error' ? 'text-danger' : 'text-warn'}>{i.text}</li>)}
        </ul>
      )}

      {!wide && source && <InlineStage source={source} params={stageParams} title={meta.title || entry?.title} />}
    </div>
  );
}

/** Narrow screens: the widget under the block, folded until asked for. */
function InlineStage({ source, params, title }) {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [again, setAgain] = useState(0);
  if (!open) return <Button size="sm" variant="secondary" onClick={() => setOpen(true)} className="self-start">جرّبها هنا</Button>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Segmented size="sm" label="السمة" value={dark ? 'dark' : 'light'} onChange={(v) => setDark(v === 'dark')}
          items={[{ id: 'light', label: 'فاتح' }, { id: 'dark', label: 'داكن' }]} />
        <Button size="sm" variant="secondary" onClick={() => setAgain((n) => n + 1)}>من البداية</Button>
      </div>
      <WidgetStage source={source} params={params} dark={dark} reloadKey={again} title={title} />
    </div>
  );
}

// ─── One param ────────────────────────────────────────────────────────────────

function isScalarList(spec) {
  const d = spec.default;
  return !Array.isArray(d) || d.every((x) => typeof x === 'string' || typeof x === 'number');
}
function isStringObject(spec) {
  const d = spec.default;
  return d && typeof d === 'object' && !Array.isArray(d) && Object.values(d).every((x) => typeof x === 'string');
}

function ParamField({ name, spec, value, onChange }) {
  const unset = value === undefined;
  const def = spec.default;
  const label = (
    <span className="flex flex-wrap items-baseline gap-1.5 t-label text-fg">
      <span dir="ltr" className="font-mono t-caption text-fg-muted">{name}</span>
      {spec.unit && <span className="t-caption text-fg-subtle">{spec.unit}</span>}
      {!unset && <span className="t-caption text-fg-accent">مغيّر</span>}
    </span>
  );
  const help = spec.about ? <span dir="ltr" className="t-caption text-fg-subtle text-end">{spec.about}</span> : null;
  const yesNo = (v) => (v ? 'نعم' : 'لا');

  let control;
  if (spec.type === 'boolean') {
    const v = unset ? !!def : value;
    control = (
      <Segmented size="sm" label={name} value={v ? 'yes' : 'no'} onChange={(id) => onChange(id === 'yes')}
        items={[true, false].map((b) => ({ id: b ? 'yes' : 'no', label: `${yesNo(b)}${b === !!def ? ' · الأصل' : ''}` }))} />
    );
  } else if (spec.type === 'enum') {
    const v = unset ? def : value;
    const opts = spec.options || [];
    control = opts.length <= 4 ? (
      <Segmented size="sm" label={name} value={v} onChange={onChange}
        items={opts.map((o) => ({ id: o, label: `${o}${o === def ? ' · الأصل' : ''}` }))} />
    ) : (
      <Select value={v ?? ''} onChange={(e) => onChange(e.target.value)} aria-label={name}>
        {opts.map((o) => <option key={o} value={o}>{o}{o === def ? ' (الأصل)' : ''}</option>)}
      </Select>
    );
  } else if (spec.type === 'number') {
    control = (
      <Input type="number" dir="ltr" inputMode="decimal" aria-label={name} value={unset ? '' : value}
        placeholder={def === undefined ? '' : `${def} — الأصل`}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    );
  } else if (spec.type === 'string') {
    control = (
      <Input aria-label={name} value={unset ? '' : value} placeholder={def === undefined ? '' : `${def} — الأصل`}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
    );
  } else if (spec.type === 'list' && isScalarList(spec)) {
    const numeric = Array.isArray(def) && def.length > 0 && def.every((x) => typeof x === 'number');
    control = (
      <Input dir="ltr" aria-label={name} value={unset ? '' : (value || []).join(', ')}
        placeholder={Array.isArray(def) ? `${def.join(', ')} — الأصل` : 'قيم تفصلها فواصل'}
        onChange={(e) => {
          const parts = e.target.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
          onChange(e.target.value.trim() === '' ? undefined : numeric ? parts.map(Number) : parts);
        }} />
    );
  } else if (spec.type === 'object' && isStringObject(spec)) {
    const v = unset ? def : value;
    control = (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
        {Object.keys(def).map((k) => (
          <label key={k} className="contents">
            <span dir="ltr" className="font-mono t-caption text-fg-muted">{k}</span>
            <Input value={v?.[k] ?? ''} onChange={(e) => onChange({ ...(v || {}), [k]: e.target.value })} />
          </label>
        ))}
      </div>
    );
  } else {
    control = <JsonField name={name} spec={spec} value={value} onChange={onChange} />;
  }

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {label}
      {control}
      {help}
    </div>
  );
}

/** A list of objects, or anything else: JSON, checked as it is typed. */
function JsonField({ name, spec, value, onChange }) {
  const [text, setText] = useState(shown(value));
  const [bad, setBad] = useState('');
  useEffect(() => { setText(shown(value)); }, [value]);
  return (
    <>
      <Textarea dir="ltr" rows={3} aria-label={name} value={text} className="font-mono t-caption"
        placeholder={spec.default === undefined ? '' : JSON.stringify(spec.default)}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) { setBad(''); onChange(undefined); return; }
          try { onChange(JSON.parse(e.target.value)); setBad(''); } catch { setBad('JSON غير صالح بعد'); }
        }} />
      {bad && <span className="t-caption text-warn">{bad}</span>}
    </>
  );
}

// ─── The challenge ────────────────────────────────────────────────────────────

const RULES = [
  { id: 'equals', label: 'يساوي تقريباً' },
  { id: 'atLeast', label: 'على الأقل' },
  { id: 'atMost', label: 'على الأكثر' },
  { id: 'true', label: 'صحيحة' },
];

function ChallengeEditor({ entry, meta, params, patchMeta }) {
  const goal = params.goal;
  const goals = Object.keys(entry.goals || {});
  const values = Object.entries(entry.values || {});
  const mode = goal === undefined || goal === null || goal === false ? 'none'
    : typeof goal === 'string' || goal === true ? 'preset' : 'rule';
  const task = meta.task && typeof meta.task === 'object' ? meta.task : {};
  const setGoal = (g) => {
    const next = { ...params };
    if (g === undefined) delete next.goal; else next.goal = g;
    patchMeta({ params: next });
  };
  const setTask = (patch) => {
    const t = { ...task, ...patch };
    Object.keys(t).forEach((k) => { if (!t[k]) delete t[k]; });
    patchMeta({ task: Object.keys(t).length ? t : undefined });
  };
  const rule = mode === 'rule' ? goal : null;
  const ruleKind = rule ? (RULES.find((r) => r.id !== 'true' && rule[r.id] !== undefined)?.id || 'true') : 'equals';
  const setRule = (patch) => {
    const base = { is: rule?.is || values[0]?.[0] };
    const kind = patch.kind ?? ruleKind;
    const num = patch.num ?? (rule ? rule[ruleKind] : undefined);
    const g = { ...base, ...(patch.is && { is: patch.is }) };
    if (kind !== 'true') g[kind] = typeof num === 'number' && Number.isFinite(num) ? num : 0;
    if (kind === 'equals') g.within = patch.within ?? rule?.within ?? 0.01;
    setGoal(g);
  };

  const option = (id, title, sub, disabled = false) => (
    <button type="button" role="radio" aria-checked={mode === id} disabled={disabled}
      onClick={() => {
        if (id === 'none') setGoal(undefined);
        else if (id === 'preset') setGoal(goals[0]);
        else setRule({});
      }}
      className={cx('flex flex-col items-start gap-0.5 p-3 rounded-control border text-start transition-colors disabled:opacity-50',
        mode === id ? 'border-accent-hover bg-accent-wash' : 'border-line hover:border-line-strong')}>
      <span className="t-label text-fg-strong">{title}</span>
      <span className="t-caption text-fg-muted">{sub}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="التحدي" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {option('none', 'بلا تحدٍّ', 'يجرّب الطالب بحرية')}
        {option('preset', 'تحدٍّ جاهز', goals.length ? goals.join('، ') : 'لا تحدّيات جاهزة', !goals.length)}
        {option('rule', 'قاعدة على قيمة', values.length ? 'قيمة تبلّغ عنها التجربة' : 'لا قيم تبلّغ عنها', !values.length)}
      </div>

      {mode === 'preset' && (
        <div className="flex flex-col gap-1.5">
          <Segmented size="sm" label="التحدي الجاهز" value={goal === true ? 'default' : goal} onChange={setGoal}
            items={goals.map((g) => ({ id: g, label: g }))} />
          {entry.goals?.[goal === true ? 'default' : goal] && (
            <span dir="ltr" className="t-caption text-fg-subtle text-end">
              {entry.values?.[entry.goals[goal === true ? 'default' : goal].is] || ''}
            </span>
          )}
        </div>
      )}

      {mode === 'rule' && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 min-w-[12rem]">
            <span className="t-caption text-fg-muted">القيمة</span>
            <Select value={rule.is} onChange={(e) => setRule({ is: e.target.value })}>
              {values.map(([k, about]) => <option key={k} value={k}>{k} — {about}</option>)}
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="t-caption text-fg-muted">الشرط</span>
            <Select value={ruleKind} onChange={(e) => setRule({ kind: e.target.value })}>
              {RULES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </label>
          {ruleKind !== 'true' && (
            <label className="flex flex-col gap-1 w-28">
              <span className="t-caption text-fg-muted">الرقم</span>
              <Input type="number" dir="ltr" value={rule[ruleKind] ?? ''} onChange={(e) => setRule({ num: Number(e.target.value) })} />
            </label>
          )}
          {ruleKind === 'equals' && (
            <label className="flex flex-col gap-1 w-28">
              <span className="t-caption text-fg-muted">بفارق ٪</span>
              <Input type="number" dir="ltr" min={0} step="0.5" value={Math.round((rule.within ?? 0.01) * 1000) / 10}
                onChange={(e) => setRule({ within: Math.max(0, Number(e.target.value) || 0) / 100 })} />
            </label>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="t-label text-fg">ما يحاوله الطالب {mode !== 'none' && <span className="text-danger" aria-hidden="true">*</span>}</span>
          <Input value={task.text || ''} maxLength={TASK_TEXT_MAX} placeholder="خلّي الكورة والريشة يوصلوا الأرض مع بعض"
            onChange={(e) => setTask({ text: e.target.value })} />
          <span className="t-caption text-fg-subtle">يظهر تحت التجربة</span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="t-label text-fg">حين يصل</span>
          <Textarea rows={3} value={task.done || ''} placeholder="جملتان أو ثلاث تشرح لماذا"
            onChange={(e) => setTask({ done: e.target.value })} />
          <span className="flex justify-between gap-2 t-caption">
            <span className="text-fg-subtle">فوق المشهد، والتطبيق لا يقصّه</span>
            <span dir="ltr" className={(task.done || '').length > TASK_DONE_MAX ? 'text-warn' : 'text-fg-subtle'}>
              {formatNumber((task.done || '').length)} / {TASK_DONE_MAX}
            </span>
          </span>
        </label>
      </div>

      {entry.kind === 'decide' && (
        <p className="t-caption text-fg-muted">خطوات يُحكم عليها: اربط العنصر بمفهوم من رأس العنصر («ربط بمفهوم…»)، فتُحسب أول إجابة في كل خطوة مراجعة له.</p>
      )}
    </div>
  );
}

// ─── Asking for a new widget ──────────────────────────────────────────────────

function RequestForm({ block, meta, lessonId, update, patchMeta, onCancel, onPick }) {
  const r = meta.request || {};
  const [does, setDoes] = useState(r.does || '');
  const [learns, setLearns] = useState(r.learns || '');
  const [sketch, setSketch] = useState(r.sketch || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { syncAll } = useAtlasSync();
  const subjectId = useSubjectStore((s) => s.subject?.id);
  // Kept in the block as it is typed, so a reload loses nothing.
  useEffect(() => {
    const t = setTimeout(() => patchMeta({ request: { does, learns, sketch } }), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [does, learns, sketch]);

  const send = async () => {
    setBusy(true); setError('');
    try {
      const text = `يفعل الطالب: ${does.trim()}\nيتعلم: ${learns.trim()}`;
      const d = await post('/api/board', { action: 'need', kind: 'widget', lessonId, blockId: block.id, text, sketch: sketch.trim() });
      patchMeta({ request: { does: does.trim(), learns: learns.trim(), sketch: sketch.trim(), needId: d.id } });
      useWidgetStore.getState().setRequest(block.id, { needId: d.id, blockId: block.id, status: 'open', takenBy: null, returnNote: '', code: null });
      // The request names this block: save it now, not after the autosave
      // pause, so it exists on the server even if the phone closes the tab.
      if (subjectId) syncAll(lessonId, subjectId, { auto: true }).catch(() => {});
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const ready = does.trim().length >= 10 && learns.trim().length >= 5;

  return (
    <div className="flex flex-col gap-3">
      <p className="t-label text-fg-strong">طلب تجربة جديدة</p>
      <label className="flex flex-col gap-1.5">
        <span className="t-label text-fg">ماذا يفعل الطالب؟</span>
        <Textarea rows={2} maxLength={REQUEST_DOES_MAX} value={does} onChange={(e) => setDoes(e.target.value)}
          placeholder="يحرّك شريطاً يغيّر مقياس الرسم، فتتغير المسافة على الخريطة والمسافة الحقيقية معاً." />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="t-label text-fg">ماذا يتعلم؟</span>
        <Textarea rows={2} maxLength={REQUEST_LEARNS_MAX} value={learns} onChange={(e) => setLearns(e.target.value)}
          placeholder="أن المقياس نسبة: كلما صغر المقياس كبرت المسافة الحقيقية." />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="t-label text-fg">رسم أو رابط <span className="t-caption text-fg-subtle">اختياري</span></span>
        <Input dir="ltr" type="url" value={sketch} onChange={(e) => setSketch(e.target.value)} placeholder="https://…" />
        <span className="t-caption text-fg-subtle">رابط لصورة رسمتها أو لتجربة تشبهها.</span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="t-label text-fg">سطر الدعوة <span className="t-caption text-fg-subtle">يراه الطالب فوق التجربة</span></span>
        <Input value={block.content || ''} maxLength={200} onChange={(e) => update({ content: e.target.value })} placeholder="غيّر المقياس وشوف المسافة الحقيقية." />
      </label>
      {error && <p role="alert" className="t-caption text-danger">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>إلغاء الطلب</Button>
        <Button size="sm" variant="secondary" onClick={onPick}>اختر تجربة موجودة بدلاً منه</Button>
        <Button size="sm" variant="primary" loading={busy} disabled={!ready} onClick={send}>أرسله للوحة</Button>
      </div>
      <p className="t-caption text-fg-subtle">الدرس يُكتب حوله كما تريد، لكنه لا يُعتمد ما دام العنصر لا يسمّي تجربة.</p>
    </div>
  );
}

function RequestStatus({ meta, request, draft, needId, onSetUp, onPick, onForget }) {
  const [trying, setTrying] = useState(false);
  const r = meta.request || {};
  const status = request?.status || 'closed';
  const name = request?.code?.name || draft?.name;
  const line = {
    open: 'على اللوحة، لم يأخذها أحد بعد.',
    taken: `يكتبها ${request?.takenBy || 'مطوّر'} في نفير.`,
    delivered: `أرسلها ${request?.takenBy || 'المطوّر'} للمراجعة${name ? `: ${name}` : ''}.`,
    accepted: `قُبلت${name ? ` (${name})` : ''}. تقدر تضبطها الآن.`,
    closed: 'أُغلق الطلب.',
  }[status];
  const tone = { open: 'neutral', taken: 'info', delivered: 'success', accepted: 'accent', closed: 'neutral' }[status];
  const label = { open: 'على اللوحة', taken: 'تُكتب', delivered: 'للمراجعة', accepted: 'قُبلت', closed: 'مغلق' }[status];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="t-label text-fg-strong">طلبتَ تجربة جديدة</span>
        <Badge size="sm" tone={tone}>{label}</Badge>
      </div>
      {(r.does || r.learns) && (
        <p className="t-label font-normal text-fg-muted leading-relaxed">{r.does}{r.learns ? ` — يتعلم: ${r.learns}` : ''}</p>
      )}
      <p className="t-label font-normal text-fg">{line}</p>
      {status === 'taken' && request?.returnNote && <p className="t-caption text-warn">أُعيدت بملاحظة: {request.returnNote}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {status === 'open' && <Button as={Link} size="sm" variant="secondary" href="/editor/board">افتحها في اللوحة</Button>}
        {status === 'delivered' && (
          <>
            <Button size="sm" variant="secondary" onClick={() => setTrying((v) => !v)} disabled={!draft?.files}>{trying ? 'أخفِ التجربة' : 'جرّبها هنا'}</Button>
            <Button as={Link} size="sm" variant="primary" href={`/editor/board/widget/${needId}`}>راجعها واقبلها</Button>
          </>
        )}
        {status === 'accepted' && <Button size="sm" variant="primary" onClick={onSetUp} disabled={!draft?.entry}>اضبطها</Button>}
        {status === 'closed' && (
          <>
            <Button size="sm" variant="secondary" onClick={onPick}>اختر تجربة موجودة</Button>
            <Button size="sm" variant="ghost" onClick={onForget}>اطلب من جديد</Button>
          </>
        )}
      </div>
      {trying && draft?.files && (
        <WidgetStage source={{ name: draft.name, draft: true, html: draft.files.html, js: draft.files.js }} title={draft.entry?.title} />
      )}
    </div>
  );
}
