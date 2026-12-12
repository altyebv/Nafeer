'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Download } from 'lucide-react';
import { Badge, Button, Card, EmptyState } from '@/components/ui';
import { formatRelative } from '@/lib/format';
import { DRAFT_FILES } from '@/shared/widgets';
import { zip } from '@/shared/zip';

// «تجارب تنتظر بشير» (docs/together.md C5): widgets written in Nafeer and
// accepted. The owner downloads a widget's files, bundles them into Basheer by
// hand (into assets/widgets/<name>/, then widgets:sync here), and marks it
// added. Read when the section opens; nothing polls.

async function call(url, body) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الاتصال بالخادم');
  return json.data;
}

export default function WidgetsWaiting() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { call('/api/widgets?waiting=1').then((d) => setList(d.widgets)).catch((e) => setError(e.message)); }, []);

  const download = async (w) => {
    setBusy(w.needId); setError('');
    try {
      const d = await call(`/api/widgets?code=${encodeURIComponent(w.needId)}`);
      const bytes = zip(DRAFT_FILES.map(({ key, file }) => ({ path: `${w.name}/${file}`, text: d.code?.files?.[key] || '' })));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url; a.download = `${w.name}.zip`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e.message); }
    setBusy(null);
  };
  const added = async (w) => {
    setBusy(w.needId); setError('');
    try {
      await call('/api/widgets', { action: 'added', need: w.needId });
      setList((l) => l.map((x) => (x.needId === w.needId ? { ...x, status: 'added', addedAt: new Date().toISOString() } : x)));
    } catch (e) { setError(e.message); }
    setBusy(null);
  };

  const waiting = (list || []).filter((w) => w.status === 'accepted');
  const done = (list || []).filter((w) => w.status === 'added').slice(0, 10);

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="t-title text-fg-strong">تجارب تنتظر بشير</h3>
        <span className="t-caption text-fg-subtle">كُتبت في نفير وقُبلت؛ تُضاف إلى التطبيق باليد</span>
      </div>
      {error && <p role="alert" className="t-caption text-danger">{error}</p>}
      {!list && !error && <p className="t-label text-fg-muted">يُحمَّل…</p>}
      {list && waiting.length === 0 && <EmptyState title="لا شيء ينتظر" description="حين يُقبل كود تجربة من اللوحة يظهر هنا." />}
      <ul className="flex flex-col divide-y divide-line">
        {waiting.map((w) => (
          <li key={w.needId} className="flex flex-wrap items-center gap-3 py-3">
            <span className="flex flex-col min-w-0 flex-1">
              <span className="t-label text-fg-strong">{w.title} <span dir="ltr" className="font-mono t-caption text-fg-muted">{w.name}</span></span>
              <span className="t-caption text-fg-subtle">برمجها {w.by} · لدرس «{w.lessonTitle}» · قُبلت {formatRelative(w.acceptedAt)}</span>
            </span>
            {w.inCatalogue && <Badge size="sm" tone="success">في الفهرس الآن</Badge>}
            <Button as={Link} size="sm" variant="ghost" href={`/editor/board/widget/${w.needId}`}>افتحها</Button>
            <Button size="sm" variant="secondary" icon={Download} loading={busy === w.needId} onClick={() => download(w)}>نزّل الملفات</Button>
            <Button size="sm" variant="primary" icon={Check} disabled={busy === w.needId} onClick={() => added(w)}>أُضيفت لبشير</Button>
          </li>
        ))}
      </ul>
      {done.length > 0 && (
        <p className="t-caption text-fg-subtle">أُضيفت مؤخراً: {done.map((w) => w.name).join('، ')}</p>
      )}
    </Card>
  );
}
