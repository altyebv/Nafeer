'use client';
import { useContext, useState } from 'react';
import { Check, HandHeart } from 'lucide-react';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';

// ─── «شكراً على هذا» (docs/together.md C0) ────────────────────────────────────
// Shown beside a block or a section while reading a colleague's lesson: in the
// preview, the read-only lesson and the review walk. An optional line, then it
// reaches whoever made the piece. One per piece; nothing on your own work.
//
// Nothing is fetched to draw it. What you thanked this visit is remembered
// here; a piece thanked on an earlier visit says so when you try again.

export const MAX_LINE = 140;
const thanked = new Set();

export async function sendThanks(kind, id, text = '') {
  const res = await fetch('/api/thanks', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, id, text }),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: !!json.ok, code: json.code || null, error: json.error || null, to: json.data?.to || [] };
}

/** Whether the signed-in member may thank a piece made by `by`. */
export function useCanThank(by) {
  const me = useContext(ContributorContext);
  return !!(by && me?.id && me.role !== 'admin' && String(me.id) !== String(by));
}

// `className` styles the resting button only (the phone shows it on hover).
export function ThankButton({ kind, id, by, className = '' }) {
  const can = useCanThank(by);
  const key = `${kind}:${id}`;
  const [done, setDone] = useState(() => thanked.has(key));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  if (!can || !id) return null;

  const send = async () => {
    setBusy(true); setNote(null);
    const r = await sendThanks(kind, id, text).catch(() => ({ ok: false, error: 'تعذّر الاتصال' }));
    setBusy(false);
    if (r.ok || r.code === 'already') {
      thanked.add(key); setDone(true); setOpen(false);
      setNote(r.ok ? (r.to.length ? `وصل شكرك لـ${r.to.join(' و')}` : 'وصل شكرك') : 'شكرته من قبل');
    } else if (r.code === 'own' || r.code === 'nobody') {
      setOpen(false); setDone('quiet'); setNote(r.error);
    } else {
      setNote(r.error || 'تعذّر الإرسال');
    }
  };

  if (done === 'quiet') {
    return <span className="text-[11px] font-arabic text-white/40">{note}</span>;
  }
  if (done) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-arabic" style={{ color: '#8cc084' }}>
        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
        {note || 'شكرتَ'}
      </span>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-arabic transition-opacity ${className}`}
        style={{ color: '#ecc26e', background: 'rgba(236,194,110,.08)', border: '1px solid rgba(236,194,110,.25)' }}>
        <HandHeart size={12} strokeWidth={1.9} aria-hidden="true" />
        شكراً على هذا
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg p-2 mt-1 w-full" style={{ background: '#16130f', border: '1px solid #2a2520' }}>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-arabic text-white/60">سطر منك (اختياري)</span>
        <textarea rows={2} value={text} maxLength={MAX_LINE} autoFocus
          onChange={(e) => setText(e.target.value)}
          className="w-full resize-none rounded-md px-2 py-1.5 text-xs font-arabic text-white/85 outline-none focus:ring-1"
          style={{ background: '#0e0c09', border: '1px solid #3b3630' }} />
      </label>
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-white/30 tabular-nums" dir="ltr">{text.length} / {MAX_LINE}</span>
        {note && <span className="text-[10px] font-arabic" style={{ color: '#e0846c' }}>{note}</span>}
        <span className="flex-1" />
        <button type="button" onClick={() => { setOpen(false); setNote(null); }}
          className="text-[11px] font-arabic text-white/50 px-2 py-1">إلغاء</button>
        <button type="button" onClick={send} disabled={busy}
          className="text-[11px] font-arabic font-semibold rounded-md px-2.5 py-1 disabled:opacity-60"
          style={{ background: '#c57916', color: '#0e0c09' }}>
          {busy ? '…' : 'أرسل الشكر'}
        </button>
      </div>
    </div>
  );
}
