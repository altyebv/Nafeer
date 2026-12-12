'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components/ui';

// ─── WidgetStage: a widget running inside Nafeer (docs/widgets.md §5) ────────
// The widget runs in /widget-sandbox.html, framed with sandbox="allow-scripts"
// and nothing else: an opaque origin that cannot reach this page, its storage
// or the API, which matters because a draft is a volunteer's code. The page
// says it is ready; we post it the widget's index.html (and widget.js, for a
// draft not served anywhere) with the params; it answers with what the app
// would hear (BasheerHost: ready, progress, reached, step, summary, and any
// error), which `onHost` and the log show.
//
//   source  { name }                       a catalogue widget, served from /assets/widgets/<name>/
//           { name, html, js, draft: true } a draft, its files posted as they are
//
// Any change of source, params or theme is a new frame: a widget starts once.

const pageCache = new Map();
async function catalogueHtml(name) {
  if (!pageCache.has(name)) {
    pageCache.set(name, fetch(`/assets/widgets/${encodeURIComponent(name)}/index.html`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .catch((e) => { pageCache.delete(name); throw e; }));
  }
  return pageCache.get(name);
}

const LOG_LABEL = 'ما يسمعه التطبيق';
const CALL_LABEL = { ready: 'ready()', progress: 'progress', reached: 'reached()', step: 'step', summary: 'summary', error: 'خطأ' };

export function hostLine(call, args = []) {
  if (call === 'progress') return `progress(${args[0]}, ${args[1]})`;
  if (call === 'step') return `step(${JSON.stringify(args[0])}, ${args[1] ? 'true' : 'false'})`;
  if (call === 'summary') return `summary(${args[0]})`;
  if (call === 'error') return `${args[0]}${args[1] ? ` · سطر ${args[1]}` : ''}`;
  return CALL_LABEL[call] || call;
}

export default function WidgetStage({
  source, params = {}, dark = false, reloadKey = 0, onHost, showLog = true, title = 'معاينة التجربة',
  frameClassName = 'h-[38rem]',
}) {
  const ref = useRef(null);
  const sent = useRef(false);
  const [log, setLog] = useState([]);
  const [failed, setFailed] = useState('');

  // One string that changes when anything the widget starts with changes.
  const key = useMemo(() => JSON.stringify([
    source?.name, source?.draft ? [source.html, source.js] : null, params, dark, reloadKey,
  ]), [source, params, dark, reloadKey]);

  useEffect(() => {
    sent.current = false;
    setLog([]);
    setFailed('');
    if (!source?.name) return undefined;
    let alive = true;
    const frame = () => ref.current?.contentWindow;

    const send = async () => {
      if (sent.current || !frame()) return;
      sent.current = true;
      try {
        const payload = source.draft
          ? { html: source.html || '', js: source.js || '', base: '/assets/widgets/_draft/' }
          : { html: await catalogueHtml(source.name), base: `/assets/widgets/${source.name}/` };
        if (alive) frame()?.postMessage({ type: 'load', ...payload, params, dark }, '*');
      } catch {
        if (alive) setFailed('تعذّر تحميل التجربة');
      }
    };
    const onMessage = (e) => {
      if (!alive || e.source !== frame()) return;
      const m = e.data;
      if (m?.type === 'sandbox-ready') send();
      else if (m?.type === 'host' && typeof m.call === 'string') {
        const args = Array.isArray(m.args) ? m.args.slice(0, 2) : [];
        // summary arrives once a second while the student plays: keep the log short.
        if (m.call !== 'summary') setLog((l) => [...l.slice(-7), { call: m.call, text: hostLine(m.call, args) }]);
        onHost?.(m.call, args);
      }
    };
    window.addEventListener('message', onMessage);
    return () => { alive = false; window.removeEventListener('message', onMessage); };
    // `key` stands for source, params and dark.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!source?.name) return null;
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="mx-auto w-full max-w-[24rem] rounded-[1.75rem] border-[6px] border-line-strong bg-sunken overflow-hidden">
        <iframe
          key={key}
          ref={ref}
          src="/widget-sandbox.html"
          sandbox="allow-scripts"
          title={title}
          className={cx('block w-full border-0 bg-page', frameClassName)}
        />
      </div>
      {failed && <p role="alert" className="t-caption text-danger">{failed}</p>}
      {showLog && (
        <div
          dir="ltr"
          aria-label={LOG_LABEL}
          className="rounded-control border border-line bg-sunken px-3 py-2 font-mono t-caption text-fg-muted min-h-[2.5rem]">
          {log.length === 0
            ? <span className="text-fg-subtle">…</span>
            : log.map((l, i) => (
              <div key={i} className={l.call === 'reached' ? 'text-success' : l.call === 'error' ? 'text-danger' : undefined}>{l.text}</div>
            ))}
        </div>
      )}
    </div>
  );
}
