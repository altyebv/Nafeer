'use client';
import { useEffect, useState } from 'react';
import { MessageSquarePlus, Moon, RotateCcw, Sun } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import WidgetStage from '@/components/widgets/WidgetStage';
import { useWidgetStore } from '@/store/widgetStore';
import { KIND_LABEL, checkWidgetBlock, widgetMeta } from '@/shared/widgets';
import { widgetBlocks } from '@/lib/walk';

// ─── «التجارب»: the lesson's widgets in the review walk (docs/together.md C5) ─
// The phone screens show a widget as its still; here the reviewer tries each
// one as the student will, with the settings and the challenge the author
// gave it, and the same checks the approval runs. One widget runs at a time.

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

function WidgetCard({ w, onNote, running, onRun }) {
  const catalogue = useWidgetStore((s) => s.catalogue);
  const min = useWidgetStore((s) => s.min);
  const meta = widgetMeta(w.block.metadata);
  const needId = meta.request?.needId || null;
  const inCatalogue = !!(meta.widget && catalogue?.widgets?.[meta.widget]);
  const draft = useWidgetStore((s) => (needId ? s.drafts[needId] : undefined));
  const [dark, setDark] = useState(false);
  const [again, setAgain] = useState(0);

  // A widget written in Nafeer is read from its code, once, when it is tried.
  useEffect(() => {
    if (running && needId && catalogue && !inCatalogue) useWidgetStore.getState().loadDraft(needId);
  }, [running, needId, catalogue, inCatalogue]);

  const entry = inCatalogue ? catalogue.widgets[meta.widget]
    : meta.widget && draft?.name === meta.widget ? draft.entry : null;
  const issues = catalogue && (inCatalogue || draft !== undefined || !needId)
    ? checkWidgetBlock(w.block, entry, { minVersionCode: typeof min === 'number' ? min : null }) : [];
  const source = inCatalogue ? { name: meta.widget }
    : meta.widget && draft?.files && draft.name === meta.widget ? { name: meta.widget, draft: true, html: draft.files.html, js: draft.files.js } : null;
  const params = Object.entries(meta.params || {});
  const task = meta.task;

  return (
    <Card padding="sm">
      <div className="flex flex-col gap-3">
        <span className="flex flex-wrap items-center justify-between gap-2 t-caption text-fg-subtle">
          <span>{w.anchor.label} · {w.section.title}</span>
          <Button size="sm" variant="ghost" icon={MessageSquarePlus} onClick={() => onNote(w.anchor, '')}>علّق</Button>
        </span>
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="t-ui font-semibold text-fg-strong">{meta.title || meta.widget || 'تجربة'}</h3>
          {meta.widget && <span dir="ltr" className="t-caption text-fg-subtle">{meta.widget}</span>}
          {entry?.kind && <Badge size="sm" tone="neutral">{KIND_LABEL[entry.kind] || entry.kind}</Badge>}
          {meta.widget && catalogue && !inCatalogue && <Badge size="sm" tone="accent">كُتبت في نفير</Badge>}
        </div>
        {w.block.content && <p className="read t-body text-fg">{w.block.content}</p>}

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 t-caption">
          {task?.text && (<><dt className="text-fg-subtle">التحدّي</dt><dd className="text-fg">{task.text}</dd></>)}
          {task?.done && (<><dt className="text-fg-subtle">حين يصل</dt><dd className="text-fg">{task.done}</dd></>)}
          {params.length > 0 && (
            <><dt className="text-fg-subtle">الإعدادات</dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-0.5 text-fg" dir="ltr">
                {params.map(([k, v]) => <span key={k}><span className="text-fg-subtle">{k}:</span> {show(v)}</span>)}
              </dd></>
          )}
          {!task?.text && !params.length && (<><dt className="text-fg-subtle">الإعدادات</dt><dd className="text-fg-muted">كما تأتي التجربة، بلا تحدٍّ</dd></>)}
        </dl>

        {issues.length > 0 ? (
          <ul className="flex flex-col gap-0.5 t-caption" role="status">
            {issues.map((i, n) => <li key={n} className={i.level === 'error' ? 'text-danger' : 'text-warn'}>{i.text}</li>)}
          </ul>
        ) : catalogue && meta.widget && <p className="t-caption text-success" role="status">تمرّ فحوص التجربة.</p>}

        {running ? (
          source ? (
            <div className="flex flex-col gap-2">
              <span className="flex flex-wrap gap-1">
                <Button size="sm" variant="ghost" icon={dark ? Sun : Moon} onClick={() => setDark((d) => !d)}>{dark ? 'فاتح' : 'داكن'}</Button>
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setAgain((n) => n + 1)}>من البداية</Button>
              </span>
              <WidgetStage source={source} params={meta.params || {}} dark={dark} reloadKey={again}
                title={meta.title || meta.widget} frameClassName="h-[32rem]" />
            </div>
          ) : (
            <p className="t-caption text-fg-muted">
              {!meta.widget ? 'لا تجربة لتجربتها بعد.' : draft === undefined && needId ? 'تُقرأ التجربة…' : 'لا تصل ملفات هذه التجربة إلى هنا.'}
            </p>
          )
        ) : meta.widget && (
          <span><Button size="sm" variant="secondary" onClick={onRun}>جرّبها</Button></span>
        )}
      </div>
    </Card>
  );
}

export default function WidgetsScreen({ lesson, onNote }) {
  const widgets = widgetBlocks(lesson);
  const [running, setRunning] = useState(widgets[0]?.block.id ?? null);
  useEffect(() => {
    const st = useWidgetStore.getState();
    st.loadCatalogue();
    st.loadMin();
  }, []);
  return (
    <div className="flex flex-col gap-3 max-w-3xl">
      <p className="t-caption text-fg-muted">جرّب كل تجربة كما سيجرّبها الطالب: هل يصل إلى ما يطلبه التحدّي؟ وهل تعلّم ما أراده الدرس؟</p>
      {widgets.map((w) => (
        <WidgetCard key={w.block.id} w={w} onNote={onNote}
          running={running === w.block.id} onRun={() => setRunning(w.block.id)} />
      ))}
    </div>
  );
}
