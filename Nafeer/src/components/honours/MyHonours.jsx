'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { Badge, Button, Card, ConfirmButton } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { Medallion } from './Medallion';

// ─── «ملفي»: the owner's side of the honours (docs/together.md C2) ────────────
// What shows on the public profile, part by part; testimonials waiting for a
// yes; each honour can be hidden; the certificate link. Loaded once, when this
// page opens (/api/honours?mine=1).

const PARTS = [
  { id: 'honours',      label: 'الأوسمة والإجازات' },
  { id: 'testimonials', label: 'ما كتبه الزملاء عنك' },
  { id: 'thanks',       label: 'عدد مرات شكرك' },
  { id: 'stats',        label: 'الأرقام والنشاط' },
];

async function post(body) {
  const res = await fetch('/api/honours', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الحفظ');
  return json.data;
}

export function MyHonours() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/honours?mine=1').then((r) => r.json())
      .then((d) => (d.ok ? setData(d.data) : setError(d.error))).catch(() => setError('تعذّر التحميل'));
  }, []);

  if (error) return <Card title="أوسمتك وما يظهر عنك"><p className="t-label text-danger">{error}</p></Card>;
  if (!data) return null;

  const act = async (body, change) => {
    const before = data;
    setData((d) => change(d));
    try { return await post(body); } catch (e) { setData(before); setError(e.message); return null; }
  };

  const pending = data.testimonials.filter((t) => t.status === 'pending');
  const approved = data.testimonials.filter((t) => t.status === 'approved');
  const certUrl = data.certificateToken && typeof window !== 'undefined'
    ? `${window.location.origin}/certificate/${data.certificateToken}` : null;

  return (
    <>
      {pending.length > 0 && (
        <Card title="شهادات تنتظر موافقتك" actions={<Badge tone="accent" size="sm">{pending.length}</Badge>}>
          <ul className="flex flex-col gap-3">
            {pending.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 p-3 rounded-control bg-sunken">
                <p className="read t-body text-fg-strong">«{t.text}»</p>
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="t-caption text-fg-subtle flex-1">{t.from}{t.subject ? ` · ${t.subject}` : ''} · {formatDate(t.at)}</span>
                  <Button size="sm" variant="ghost" icon={X}
                    onClick={() => act({ action: 'decide', id: t.id, decision: 'declined' },
                      (d) => ({ ...d, testimonials: d.testimonials.filter((x) => x.id !== t.id) }))}>لا تُظهرها</Button>
                  <Button size="sm" variant="primary" icon={Check}
                    onClick={() => act({ action: 'decide', id: t.id, decision: 'approved' },
                      (d) => ({ ...d, testimonials: d.testimonials.map((x) => (x.id === t.id ? { ...x, status: 'approved' } : x)) }))}>أظهرها في ملفي</Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="أوسمتك">
        {data.seals.length === 0 ? (
          <p className="t-body text-fg-muted">لا أوسمة بعد. أول درس يُعتمد لك يمنحك أول وسام، والزملاء يمنحون أوسمتهم مع سطر عن السبب.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {data.seals.map((s) => (
              <li key={s.id} className={`flex items-center gap-3 p-2.5 rounded-control bg-sunken ${s.hidden ? 'opacity-60' : ''}`}>
                <Medallion honour={s} size="sm" />
                <span className="flex flex-col min-w-0 flex-1">
                  <span className="t-label text-fg-strong">{s.title}{s.from ? ` · من ${s.from}` : ''}</span>
                  {s.reason && <span className="t-caption text-fg-muted truncate">{s.reason}</span>}
                </span>
                <button type="button" className="t-caption text-fg-subtle underline underline-offset-2 hover:text-fg shrink-0"
                  onClick={() => act({ action: 'hide-seal', id: s.id, hidden: !s.hidden },
                    (d) => ({ ...d, seals: d.seals.map((x) => (x.id === s.id ? { ...x, hidden: !s.hidden } : x)) }))}>
                  {s.hidden ? 'أظهره' : 'أخفِه'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {approved.length > 0 && (
          <p className="mt-3 t-caption text-fg-subtle">في ملفك {approved.length} من شهادات الزملاء.</p>
        )}
      </Card>

      <Card title="ما يظهر في ملفك العام">
        <ul className="flex flex-col gap-2.5">
          {PARTS.map((p) => (
            <li key={p.id}>
              <label className="flex items-center gap-3 t-label text-fg">
                <input type="checkbox" className="accent-accent size-4" checked={!data.hidden[p.id]}
                  onChange={(e) => act({ action: 'hide-part', part: p.id, hidden: !e.target.checked },
                    (d) => ({ ...d, hidden: { ...d.hidden, [p.id]: !e.target.checked } }))} />
                {p.label}
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-3 t-caption text-fg-subtle">كلها ظاهرة ما لم تُخفها. اسمك ودروسك المعتمدة تظهر دائماً.</p>
      </Card>

      <Card title="الشهادة">
        <p className="t-body text-fg-muted">صفحة قابلة للطباعة برابط يتحقق منه أي أحد: دروسك ومادتك والمدة وأوسمتك. للسيرة الذاتية وطلبات المنح.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {certUrl ? (
            <>
              <a href={certUrl} target="_blank" rel="noreferrer" dir="ltr" className="t-caption text-fg-accent underline underline-offset-2 break-all">{certUrl}</a>
              <Button size="sm" icon={copied ? Check : Copy}
                onClick={() => navigator.clipboard?.writeText(certUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                {copied ? 'نُسخ' : 'انسخ الرابط'}
              </Button>
              <ConfirmButton size="sm" variant="ghost" tone="danger" confirmLabel="ألغِ الرابط" align="start"
                title="إلغاء رابط الشهادة؟" description="يتوقف الرابط الحالي عن العمل لكل من أرسلته له."
                onConfirm={() => act({ action: 'revoke' }, (d) => ({ ...d, certificateToken: null }))}>
                ألغِ الرابط
              </ConfirmButton>
            </>
          ) : (
            <Button size="sm" variant="primary"
              onClick={async () => { const r = await post({ action: 'certificate' }).catch((e) => { setError(e.message); return null; }); if (r?.token) setData((d) => ({ ...d, certificateToken: r.token })); }}>
              أنشئ رابط الشهادة
            </Button>
          )}
        </div>
      </Card>
    </>
  );
}
