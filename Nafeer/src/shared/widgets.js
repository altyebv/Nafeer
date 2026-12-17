// ─── Widgets: the block's rules, shared by the editor and the server ─────────
// docs/widgets.md is the contract: §3 the block, §4 which builds have a
// widget, §7 the rules a widget's files keep. Pure functions, no I/O: the
// editor runs them as the author types, and save, approval and publish run
// the same ones (lib/widgets.js), so what the editor says is what the server
// holds.
//
// A widget comes from one of two places:
//   - the catalogue (widget-kit/catalogue.json): in Basheer, synced here;
//   - a draft: a new widget a developer wrote in Nafeer for a request (C5),
//     not in any build until the owner adds it to Basheer. It is described
//     by its own widget.json, read with entryFromDraft().
// Both are "entries" of the same shape: { kind, title, params, values,
// goals, still, since, draft }.

export const WIDGET_NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const TASK_DONE_MAX = 200;
export const TASK_TEXT_MAX = 160;
export const TITLE_MAX = 60;
export const FILE_MAX = 100_000;
export const KINDS = ['tune', 'run', 'decide', 'handle'];
export const PARAM_TYPES = ['number', 'boolean', 'string', 'enum', 'list', 'object'];

export const KIND_LABEL = {
  tune: 'اضبط وشاهد',
  run: 'شغّل وشاهد',
  decide: 'خطوات يُحكم عليها',
  handle: 'حرّك على المشهد',
};

/** The app's address of a widget's still. */
export const stillFor = (name) => `file:///android_asset/widgets/${name}/still.svg`;

/** The still as Nafeer serves it (/assets/widgets/<name>/still.svg), or null. */
export function stillUrl(still) {
  const m = /^file:\/\/\/android_asset\/widgets\/([a-z0-9][a-z0-9-]{0,47})\/([a-z0-9._-]+\.svg)$/.exec(String(still || ''));
  return m ? `/assets/widgets/${m[1]}/${m[2]}` : null;
}

/** A block's metadata as an object (restored blocks may hold a JSON string). */
export function widgetMeta(metadata) {
  let m = metadata;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { m = null; } }
  return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
}

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Whether `v` is a value of the param's declared type. */
export function typeOk(spec, v) {
  switch (spec?.type) {
    case 'number':  return typeof v === 'number' && Number.isFinite(v);
    case 'boolean': return typeof v === 'boolean';
    case 'string':  return typeof v === 'string';
    case 'enum':    return (spec.options || []).includes(v);
    case 'list':    return Array.isArray(v);
    case 'object':  return isPlain(v);
    default:        return true;
  }
}

/** A declared param that `key` was probably meant to be, or null. */
export function suggestKey(key, params) {
  const names = Object.keys(params || {});
  const lower = String(key).toLowerCase();
  const same = names.find((n) => n.toLowerCase() === lower);
  if (same) return same;
  const near = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  };
  return names.find((n) => near(n.toLowerCase(), lower)) || null;
}

const RULE_KEYS = ['equals', 'atLeast', 'atMost'];

/** What is wrong with a challenge (`params.goal`), or null. */
export function goalIssue(goal, entry) {
  if (goal === undefined || goal === null || goal === false) return null;
  const goals = entry?.goals || {};
  if (goal === true) return goals.default ? null : 'لا تحدٍّ جاهز اسمه default في هذه التجربة';
  if (typeof goal === 'string') return goals[goal] ? null : `لا تحدٍّ جاهز اسمه «${goal}» في هذه التجربة`;
  if (!isPlain(goal) || typeof goal.is !== 'string') return 'التحدي غير مفهوم';
  if (!Object.prototype.hasOwnProperty.call(entry?.values || {}, goal.is)) {
    return `القيمة «${goal.is}» لا تبلّغ عنها التجربة، فلن يتحقق التحدي أبداً`;
  }
  const used = RULE_KEYS.filter((k) => goal[k] !== undefined);
  if (used.length > 1) return 'شرط واحد في القاعدة';
  if (used.length && !(typeof goal[used[0]] === 'number' && Number.isFinite(goal[used[0]]))) return 'رقم القاعدة غير صالح';
  if (goal.within !== undefined && !(typeof goal.within === 'number' && goal.within >= 0)) return 'الفارق غير صالح';
  return null;
}

/**
 * Everything the block's checks find, errors first:
 *   [{ level: 'error'|'warn', code, text }]
 * An error keeps the lesson from approval and the block from publish; a
 * warning is shown and held to at publish only where it names a build.
 *
 * entry: the widget's catalogue entry or a draft's (or null when unknown).
 * minVersionCode: the manifest's, or null when not known here.
 */
export function checkWidgetBlock(block, entry, { minVersionCode = null } = {}) {
  const out = [];
  const err = (code, text) => out.push({ level: 'error', code, text });
  const warn = (code, text) => out.push({ level: 'warn', code, text });
  const meta = widgetMeta(block?.metadata);

  if (!meta.widget) {
    err('none', meta.request ? 'طُلبت تجربة جديدة، والعنصر لا يسمّي تجربة بعد' : 'اختر تجربة أو اطلب واحدة');
    return out;
  }
  if (!WIDGET_NAME.test(meta.widget)) { err('name', `«${meta.widget}» ليس اسم تجربة يقبله التطبيق`); return out; }
  if (!entry) { err('unknown', `التجربة «${meta.widget}» ليست في الفهرس`); return out; }

  if (!String(block?.content ?? '').trim()) err('line', 'اكتب سطر الدعوة الذي يراه الطالب فوق التجربة');
  if (meta.title !== undefined && String(meta.title).length > TITLE_MAX) err('title', `العنوان أطول من ${TITLE_MAX} حرفاً`);

  const params = meta.params ?? {};
  if (!isPlain(params)) err('params', 'الإعدادات غير مفهومة');
  else if (entry.params) {
    for (const [key, value] of Object.entries(params)) {
      if (key === 'goal') continue;
      const spec = entry.params[key];
      if (!spec) {
        const near = suggestKey(key, entry.params);
        err('key', `«${key}» ليس من إعدادات التجربة${near ? ` — هل تقصد «${near}»؟` : ''} التطبيق يتجاهله بصمت.`);
      } else if (!typeOk(spec, value)) {
        err('type', spec.type === 'enum'
          ? `«${key}» واحد من: ${(spec.options || []).join('، ')}`
          : `قيمة «${key}» ليست من نوعه (${spec.type})`);
      }
    }
  }

  const goal = isPlain(params) ? params.goal : undefined;
  const gi = goalIssue(goal, entry);
  if (gi) err('goal', gi);
  const task = isPlain(meta.task) ? meta.task : {};
  const hasGoal = goal !== undefined && goal !== null && goal !== false;
  if (hasGoal && !String(task.text ?? '').trim()) err('task', 'للتحدي: اكتب ما يحاوله الطالب');
  if (String(task.text ?? '').length > TASK_TEXT_MAX) err('taskLong', `«ما يحاوله الطالب» أطول من ${TASK_TEXT_MAX} حرفاً`);
  if (String(task.done ?? '').length > TASK_DONE_MAX) {
    warn('done', `«حين يصل» أطول من ${TASK_DONE_MAX} حرف: يغطي المشهد، والتطبيق لا يقصّه`);
  }

  if (entry.kind === 'decide' && !block?.conceptRef) {
    warn('concept', 'اربط العنصر بمفهوم: أول إجابة في كل خطوة تُحسب مراجعة له');
  }
  if (entry.draft) warn('draft', 'لم تصل التطبيق بعد: لا تُنشر حتى تُضاف لبشير وتصل الفهرس');
  else if (minVersionCode !== null && Number(entry.since) > Number(minVersionCode)) {
    warn('build', `في الإصدار ${entry.since}، والإصدار الأدنى اليوم ${minVersionCode}: لا تُنشر حتى يُرفع`);
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

/**
 * Why publish holds the block back, or null when it may go (§4): it names a
 * widget in the catalogue whose build is at or below minVersionCode. An
 * absent minVersionCode is 0: any old build may open the lesson.
 */
export function widgetHoldBack(block, catalogue, minVersionCode) {
  const meta = widgetMeta(block?.metadata);
  if (!meta.widget) return 'لا يسمّي تجربة';
  const entry = catalogue?.widgets?.[meta.widget];
  if (!entry) return `التجربة «${meta.widget}» ليست في الفهرس`;
  const min = Number(minVersionCode) || 0;
  if (Number(entry.since) > min) return `«${meta.widget}» في الإصدار ${entry.since}، والإصدار الأدنى ${min}`;
  return null;
}

/** A draft's entry, read from its widget.json; null when that does not parse. */
export function entryFromDraft(name, json) {
  let w;
  try { w = typeof json === 'string' ? JSON.parse(json) : json; } catch { return null; }
  if (!isPlain(w)) return null;
  return {
    kit: true, draft: true, kind: KINDS.includes(w.kind) ? w.kind : null,
    title: typeof w.title === 'string' ? w.title : name,
    params: isPlain(w.params) ? w.params : {},
    values: isPlain(w.values) ? w.values : {},
    goals: isPlain(w.goals) ? w.goals : {},
    example: isPlain(w.example) ? w.example : null,
    still: stillFor(name), since: null,
  };
}

/** Params set back to what the form edits: only keys the author changed. */
export function setParam(params, key, value, spec) {
  const next = { ...(isPlain(params) ? params : {}) };
  const same = spec && JSON.stringify(spec.default) === JSON.stringify(value);
  if (value === undefined || value === '' || same) delete next[key];
  else next[key] = value;
  return next;
}

// ─── A draft's files (§7: what Basheer's sync and WidgetTest refuse) ─────────

export const DRAFT_FILES = [
  { key: 'js', file: 'widget.js' },
  { key: 'json', file: 'widget.json' },
  { key: 'html', file: 'index.html' },
  { key: 'svg', file: 'still.svg' },
];

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * What Basheer would refuse in a draft, and a little more:
 *   [{ level, file, line?, text }]
 * names: { catalogue: Set of synced names, taken: Set of other drafts' names }.
 */
export function checkWidgetFiles(name, files, { catalogue = new Set(), taken = new Set() } = {}) {
  const out = [];
  const err = (file, text, line) => out.push({ level: 'error', file, line: line ?? null, text });
  const warn = (file, text, line) => out.push({ level: 'warn', file, line: line ?? null, text });
  const f = files || {};

  if (!WIDGET_NAME.test(String(name || ''))) err(null, 'الاسم: حروف إنجليزية صغيرة وأرقام وشرطة، يبدأ بحرف أو رقم');
  else if (catalogue.has(name)) err(null, `«${name}» تجربة في التطبيق: اختر اسماً جديداً`);
  else if (taken.has(name)) err(null, `«${name}» اسم تجربة أخرى تُكتب في نفير`);

  for (const { key, file } of DRAFT_FILES) {
    const t = typeof f[key] === 'string' ? f[key] : '';
    if (!t.trim()) err(file, 'الملف فارغ');
    else if (t.length > FILE_MAX) err(file, `أكبر من ${FILE_MAX / 1000} كيلوبايت`);
  }

  const html = String(f.html || '');
  const net = /(src|href)\s*=\s*["']\s*(https?:)?\/\//i.exec(html);
  if (net) err('index.html', 'يحمّل من الشبكة، والتطبيق لا يتصل بها', lineOf(html, net.index));
  if (html.trim() && !/<script\s+src=["']widget\.js["']\s*>\s*<\/script>/i.test(html)) err('index.html', 'يحمّل widget.js بسطر <script src="widget.js"></script>');
  if (html.trim() && !/\.\.\/shared\/kit\.js/.test(html)) warn('index.html', 'لا يحمّل الطقم (../shared/kit.js)');

  const js = String(f.js || '');
  if (js.trim() && !/basheer\.widget\s*\(/.test(js)) err('widget.js', 'يبدأ بـ basheer.widget(function (k, params) { … })');
  const hex = /#[0-9a-fA-F]{3,8}\b/.exec(js);
  if (hex) err('widget.js', `لون مكتوب ${hex[0]}: الألوان من أدوار الطقم فقط (var(--ink) …)`, lineOf(js, hex.index));
  const call = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts)\b/.exec(js);
  if (call) err('widget.js', `${call[1]}: التطبيق لا يتصل بالشبكة`, lineOf(js, call.index));
  if (/^\s*(import|export)\s/m.test(js)) err('widget.js', 'نص عادي، لا وحدة (import/export)');

  const json = String(f.json || '');
  if (json.trim()) {
    let w = null;
    try { w = JSON.parse(json); } catch (e) { err('widget.json', `لا يُقرأ: ${e.message}`); }
    if (w) {
      if (!isPlain(w)) err('widget.json', 'كائن JSON');
      else {
        if (!KINDS.includes(w.kind)) err('widget.json', `kind واحد من: ${KINDS.join('، ')}`);
        if (typeof w.title !== 'string' || !w.title.trim()) err('widget.json', 'title: عنوان التجربة');
        if (w.params !== undefined && !isPlain(w.params)) err('widget.json', 'params كائن');
        for (const [k, spec] of Object.entries(isPlain(w.params) ? w.params : {})) {
          if (!PARAM_TYPES.includes(spec?.type)) err('widget.json', `params.${k}: type واحد من ${PARAM_TYPES.join('، ')}`);
          else if (spec.type === 'enum' && !(Array.isArray(spec.options) && spec.options.length)) err('widget.json', `params.${k}: options`);
          else if (spec.default !== undefined && !typeOk(spec, spec.default)) err('widget.json', `params.${k}: default ليس من نوعه`);
        }
        for (const [g, rule] of Object.entries(isPlain(w.goals) ? w.goals : {})) {
          if (!isPlain(rule) || !Object.prototype.hasOwnProperty.call(isPlain(w.values) ? w.values : {}, rule.is)) {
            err('widget.json', `goals.${g}: is يسمّي قيمة من values`);
          }
        }
      }
    }
  }

  const svg = String(f.svg || '');
  if (svg.trim()) {
    if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg)) err('still.svg', 'يبدأ بـ <svg');
    if (/<script|\son\w+\s*=/i.test(svg)) err('still.svg', 'صورة فقط: بلا سكربت');
    if (/(href|src)\s*=\s*["']\s*(https?:)?\/\//i.test(svg)) err('still.svg', 'يحمّل من الشبكة');
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

/**
 * What changed in each draft file since the round the reviewer returned:
 * lines added and removed, counted as multisets (order ignored, which is
 * enough to say where to look). Files that did not change are left out.
 */
export function roundChanges(previous, files) {
  if (!previous || !files) return [];
  const count = (text) => {
    const m = new Map();
    for (const l of String(text || '').split('\n')) { const k = l.trim(); if (k) m.set(k, (m.get(k) || 0) + 1); }
    return m;
  };
  const out = [];
  for (const { key, file } of DRAFT_FILES) {
    if ((previous[key] || '') === (files[key] || '')) continue;
    const a = count(previous[key]), b = count(files[key]);
    let added = 0, removed = 0;
    for (const [k, n] of b) added += Math.max(0, n - (a.get(k) || 0));
    for (const [k, n] of a) removed += Math.max(0, n - (b.get(k) || 0));
    out.push({ key, file, added, removed });
  }
  return out;
}

/** Where a requested widget is, for the collapsed block (the editor's lesson read fills the store). */
export function requestLine(r) {
  const who = r?.takenBy || 'المطوّر';
  switch (r?.status) {
    case 'open':      return 'على اللوحة، لم يأخذها أحد بعد.';
    case 'taken':     return r.returnNote ? `أُعيدت إلى ${who} بملاحظة، ويعدّلها.` : `يكتبها ${who} في نفير.`;
    case 'delivered': return `سلّمها ${who}، وتنتظر المراجعة.`;
    case 'accepted':  return 'قُبلت. افتح العنصر واضبطها.';
    default:          return 'تُكتب في نفير، ولا تظهر للطلاب حتى تُختار.';
  }
}
