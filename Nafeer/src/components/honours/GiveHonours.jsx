'use client';
import { useEffect, useState } from 'react';
import { Award, Feather, ScrollText } from 'lucide-react';
import { Button, Dialog, Field, Textarea, cx } from '@/components/ui';
import { Medallion } from './Medallion';

// ─── What a colleague can give on a profile (docs/together.md C2) ─────────────
// Shown only to a signed-in member visiting someone else's profile: asked once
// per visit (/api/honours?to=), never for the public or the owner.
//
//   «امنح وساماً»   one of three seals with a line on why, 3 a month at most
//   «اكتب شهادة»    one sentence; it shows once they approve it
//   «امنح إجازة»    a lead of their subject, in their own words

const SEALS = [
  { kind: 'help',     word: 'وسام العون',   hint: 'لمن مدّ لك يده' },
  { kind: 'mastery',  word: 'وسام الإتقان', hint: 'لعمل أُحكم صنعه' },
  { kind: 'patience', word: 'وسام الصبر',   hint: 'لمن صبر على الطريق الطويل' },
];
const LIMITS = { seal: [10, 140], testimonial: [10, 200], ijazah: [20, 280] };

async function post(body) {
  const res = await fetch('/api/honours', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error || 'تعذّر الإرسال');
  return json.data;
}

export function GiveHonours({ username, name }) {
  const [can, setCan] = useState(null);
  const [open, setOpen] = useState(null); // 'seal' | 'testimonial' | 'ijazah'
  const [kind, setKind] = useState('help');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(null);

  useEffect(() => {
    let me = null;
    try { me = localStorage.getItem('nafeer.me'); } catch { /* storage off */ }
    if (!me || me === username) return;
    fetch(`/api/honours?to=${encodeURIComponent(username)}`)
      .then((r) => r.json()).then((d) => { if (d.ok) setCan(d.data); }).catch(() => {});
  }, [username]);

  if (!can?.canSeal) return null;
  const first = String(name || '').trim().split(/\s+/)[0];

  const close = () => { setOpen(null); setText(''); setError(null); };
  const [min, max] = LIMITS[open] || [0, 0];
  const send = async () => {
    setBusy(true); setError(null);
    try {
      if (open === 'seal') {
        await post({ action: 'seal', to: username, kind, reason: text });
        setCan((c) => ({ ...c, sealsLeft: c.sealsLeft - 1 }));
        setSent('وصل وسامك، ويظهر في ملفه خلال دقائق.');
      } else if (open === 'testimonial') {
        await post({ action: 'testimonial', to: username, text });
        setCan((c) => ({ ...c, canTestify: false }));
        setSent(`كتبت شهادتك، وتظهر حين يوافق عليها ${first}.`);
      } else {
        await post({ action: 'ijazah', to: username, words: text });
        setCan((c) => ({ ...c, canIjazah: false, gaveIjazah: true }));
        setSent('منحته الإجازة، وتظهر في ملفه خلال دقائق.');
      }
      close();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={Award} onClick={() => setOpen('seal')} disabled={can.sealsLeft <= 0}>امنح وساماً</Button>
        {can.canTestify && <Button size="sm" variant="ghost" icon={Feather} onClick={() => setOpen('testimonial')}>اكتب شهادة</Button>}
        {can.canIjazah && <Button size="sm" variant="ghost" icon={ScrollText} onClick={() => setOpen('ijazah')}>امنح إجازة</Button>}
      </div>
      {sent && <p role="status" className="t-caption text-fg-accent">{sent}</p>}
      {can.sealsLeft <= 0 && !sent && <p className="t-caption text-fg-subtle">منحت أوسمة هذا الشهر كلها. تعود في أول الشهر.</p>}

      <Dialog open={!!open} onClose={close} size="sm"
        title={open === 'seal' ? `وسام لـ${first}` : open === 'testimonial' ? `شهادة عن ${first}` : `إجازة لـ${first}`}
        description={open === 'seal'
          ? `يبقى لك ${can.sealsLeft} من ${3} هذا الشهر. يظهر في ملفه مع اسمك وسطرك.`
          : open === 'testimonial'
            ? 'جملة واحدة عن العمل معه. لا تظهر إلا بعد موافقته.'
            : 'شهادتك، بصفتك قائد مادته، على عمله فيها. تظهر في ملفه وفي شهادته باسمك.'}
        footer={(
          <>
            <Button variant="ghost" onClick={close}>إلغاء</Button>
            <Button variant="primary" onClick={send} loading={busy} disabled={text.trim().length < min}>
              {open === 'seal' ? 'امنح الوسام' : open === 'testimonial' ? 'أرسل الشهادة' : 'امنح الإجازة'}
            </Button>
          </>
        )}>
        <div className="flex flex-col gap-4">
          {open === 'seal' && (
            <div role="radiogroup" aria-label="الوسام" className="grid grid-cols-3 gap-2">
              {SEALS.map((s) => (
                <button key={s.kind} type="button" role="radio" aria-checked={kind === s.kind} onClick={() => setKind(s.kind)}
                  className={cx('flex flex-col items-center gap-2 p-3 rounded-control border text-center transition-colors',
                    kind === s.kind ? 'border-line-accent bg-accent-wash' : 'border-line hover:bg-hover')}>
                  <Medallion honour={{ art: 'from-people', frame: 'people' }} size="md" band={false} />
                  <span className="t-label text-fg-strong">{s.word}</span>
                  <span className="t-caption text-fg-subtle">{s.hint}</span>
                </button>
              ))}
            </div>
          )}
          <Field label={open === 'seal' ? 'لماذا؟' : open === 'testimonial' ? 'شهادتك' : 'كلماتك'} error={error}
            hint={`${text.trim().length} / ${max}`}>
            <Textarea rows={3} value={text} maxLength={max} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
