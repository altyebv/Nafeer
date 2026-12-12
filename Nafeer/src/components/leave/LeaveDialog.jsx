'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { Badge, Button, Dialog, Field, Select, Textarea } from '@/components/ui';
import { cx } from '@/components/ui/cx';
import { arCount, NOUNS } from '@/lib/arCount';
import { FRIEND_NAME, LEAVE_REASONS } from '@/shared/leaving';

const REQUEST = { one: 'طلب انضمام واحد', two: 'طلبا انضمام', few: 'طلبات انضمام', many: 'طلب انضمام', unit: 'طلب انضمام' };

// ─── The leave dialog (docs/leaving.md, canvas «Leaving») ────────────────────
// Reads its preview when it opens (one request, then nothing until they
// confirm). A lead first sees who takes the team; then everyone sees the same
// confirm: what stays and what goes, their unfinished lessons, how they want
// to be remembered, and an optional reason for the owner.

const REASONS = Object.entries(LEAVE_REASONS);

const FATE = {
  freed:    { badge: 'مسودة', tone: 'neutral', line: 'يعود للمنهج ليكمله غيرك، وما كتبته فيه يبقى' },
  returned: { badge: 'عاد بملاحظات', tone: 'warn', line: 'يعود للمنهج مع ملاحظات المراجعة، ليكمله غيرك' },
  review:   { badge: 'في المراجعة', tone: 'info', line: 'تُكمل مراجعته كالمعتاد، ويُعتمد كما كتبته' },
  revising: { badge: 'معتمد، تعدّله', tone: 'accent', line: 'نسخته المعتمدة باقية، وتعديلاتك غير المرسلة لا تُنشر' },
};

function Line({ ok, children }) {
  const Icon = ok ? Check : X;
  return (
    <li className="flex items-start gap-2.5 t-ui font-normal text-fg leading-relaxed">
      <Icon size={16} strokeWidth={2} aria-hidden="true" className={cx('mt-1 shrink-0', ok ? 'text-success' : 'text-danger')} />
      <span>{children}</span>
    </li>
  );
}

function Steps({ at }) {
  return (
    <div className="flex items-center gap-1.5 t-caption text-fg-subtle mb-4" aria-label={`الخطوة ${at} من 2`}>
      <span className="h-1 w-5 rounded-full bg-accent" />
      <span className={cx('h-1 w-5 rounded-full', at === 2 ? 'bg-accent' : 'bg-line-strong')} />
      <span className="ms-1">{at} من 2 · {at === 1 ? 'تسليم الفريق' : 'التأكيد'}</span>
    </div>
  );
}

export default function LeaveDialog({ open, onClose, onLeft }) {
  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState('confirm');
  const [remembered, setRemembered] = useState('named');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [handoffNote, setHandoffNote] = useState('');
  const [nomineeId, setNomineeId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let live = true;
    setPreview(null);
    setLoadError('');
    setError('');
    fetch('/api/contributors/me/leave')
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        if (!j.ok) throw new Error(j.error);
        setPreview(j.data);
        setStep(j.data.lead ? 'handoff' : 'confirm');
      })
      .catch((e) => live && setLoadError(e.message || 'تعذّر التحميل'));
    return () => { live = false; };
  }, [open]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/contributors/me/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remembered, reason, note, handoffNote, nomineeId }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'تعذّر إتمام المغادرة');
      onLeft?.(j.data);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const lead = preview?.lead;
  const taker = lead?.coLead?.name;

  if (!preview) {
    return (
      <Dialog open={open} onClose={onClose} title="ترك نفير" size="md">
        <p className="t-ui font-normal text-fg-muted" role={loadError ? 'alert' : 'status'}>{loadError || 'لحظة…'}</p>
      </Dialog>
    );
  }

  if (step === 'handoff' && lead) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        size="md"
        title={`من يتسلّم فريق ${lead.subjectName}؟`}
        description={taker
          ? 'أنت قائد الفريق. حين تغادر، يتسلّمه:'
          : 'لا قائد مساعد في الفريق، فيتسلّمه المالك حتى يُعيَّن قائد جديد. المراجعات لن تتوقف.'}
        footer={<>
          <Button variant="secondary" onClick={onClose}>ابقَ معنا</Button>
          <Button variant="primary" onClick={() => setStep('confirm')}>التالي</Button>
        </>}
      >
        <Steps at={1} />
        <div className="flex flex-col gap-4">
          {taker && (
            <div className="flex items-center gap-3 p-3 rounded-card bg-sunken border border-line-accent">
              <span aria-hidden="true" className="h-10 w-10 shrink-0 rounded-full bg-accent-wash text-fg-accent flex items-center justify-center t-title">
                {taker.trim()[0]}
              </span>
              <div className="flex flex-col">
                <span className="t-ui text-fg-strong">{taker}</span>
                <span className="t-caption text-fg-subtle">القائد المساعد</span>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="t-caption text-fg-subtle">{taker ? `ينتقل إلى ${taker} فوراً` : 'ينتقل إلى المالك فوراً'}</span>
            <ul className="flex flex-col gap-1.5 t-ui font-normal text-fg">
              <li className="t-num">{arCount(lead.moves.review, NOUNS.lesson, 'لا دروس')} في انتظار المراجعة</li>
              <li className="t-num">{arCount(lead.moves.applicants, REQUEST, 'لا طلبات انضمام')} في انتظار القرار</li>
            </ul>
          </div>
          {!taker && lead.nominees.length > 0 && (
            <Field label="ترشّح من يخلفك؟ (اختياري)" hint="اقتراح يصل للمالك، والتعيين له وحده.">
              <Select value={nomineeId} onChange={(e) => setNomineeId(e.target.value)}>
                <option value="">لا أرشّح أحداً</option>
                {lead.nominees.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}{n.lessons ? ` · ${arCount(n.lessons, NOUNS.lesson)}` : ''}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={taker ? `كلمة لـ${taker.split(/\s+/)[0]} (اختياري، تصله مع الخبر)` : 'كلمة للمالك (اختياري)'}>
            <Textarea rows={3} maxLength={1000} value={handoffNote} onChange={(e) => setHandoffNote(e.target.value)}
              placeholder={taker ? 'مثلاً: درس قريب من الاعتماد، وعضو جديد يحتاج متابعة' : 'ما يحتاج أن يعرفه من بعدك'} />
          </Field>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      size="md"
      title="يعزّ علينا أن تغادر"
      description="شكراً على كل ما قدّمته لطلاب بشير، فقد كان له أثر. وإن كان هذا قرارك فنحترمه، وهذا ما سيحدث:"
      footer={<>
        {lead
          ? <Button variant="secondary" onClick={() => setStep('handoff')} disabled={busy}>رجوع</Button>
          : <Button variant="secondary" onClick={onClose} disabled={busy}>ابقَ معنا</Button>}
        <Button variant="danger" onClick={submit} loading={busy}>أترك نفير</Button>
      </>}
    >
      {lead && <Steps at={2} />}
      <div className="flex flex-col gap-5">
        <ul className="flex flex-col gap-2">
          {lead && <Line>تنتهي قيادتك لفريق {lead.subjectName}، {taker ? `ويتسلّمه ${taker}` : 'ويتسلّمه المالك'}</Line>}
          <Line ok>دروسك وأسئلتك تبقى في المنهج</Line>
          <Line ok>شهادتك تبقى صالحة لمن يتحقق منها</Line>
          <Line>يُغلق حسابك فوراً، ولن تستطيع الدخول</Line>
          {(preview.welcomes || preview.guiding > 0) && (
            <Line>تخرج من قائمة المرافقين{preview.guiding > 0 ? '، ومن ترافقهم يُعطَون مرافقاً غيرك' : ''}</Line>
          )}
          <Line ok>نحتفظ بحسابك {preview.returnDays} يوماً: رابط في بريدك يعيد فتحه إن غيّرت رأيك</Line>
        </ul>

        {preview.unfinished.length > 0 && (
          <section aria-labelledby="leave-unfinished" className="flex flex-col gap-2">
            <h3 id="leave-unfinished" className="t-label text-fg-strong">دروس لم تكتمل بعد</h3>
            <ul className="flex flex-col rounded-card border border-line-accent bg-sunken px-3.5">
              {preview.unfinished.map((l) => (
                <li key={l.contentId} className="flex flex-col gap-1 py-2.5 border-b border-line last:border-0">
                  <span className="flex items-center gap-2 flex-wrap t-ui text-fg-strong">
                    {l.title}
                    <Badge tone={FATE[l.fate].tone} size="sm">{FATE[l.fate].badge}</Badge>
                  </span>
                  <span className="t-caption text-fg-subtle">
                    {FATE[l.fate].line}
                    {(l.fate === 'freed' || l.fate === 'returned') && (
                      <> · <Link href={`/editor/lessons/${encodeURIComponent(l.contentId)}`} className="text-fg-accent hover:underline">أكمله أولاً</Link></>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <fieldset className="flex flex-col gap-2 min-w-0">
          <legend className="t-label text-fg-strong mb-2">كيف تحب أن تُذكر بعد مغادرتك؟</legend>
          {[
            ['named', 'باسمي، مع ذكر أنني غادرت', 'يبقى ملفك العام واسمك على دروسك وشهادتك.'],
            ['friend', 'صديقاً بلا اسم', `يُخفى ملفك العام، وتُنسب دروسك إلى «${FRIEND_NAME}». شهادتك تبقى لك برابطها فقط.`],
          ].map(([value, label, hint]) => (
            <label key={value} className={cx(
              'flex items-start gap-2.5 p-3 rounded-card border cursor-pointer transition-colors duration-fast',
              remembered === value ? 'border-line-accent bg-accent-wash' : 'border-line hover:bg-hover',
            )}>
              <input type="radio" name="remembered" value={value} checked={remembered === value}
                onChange={() => setRemembered(value)} className="mt-1 accent-accent" />
              <span className="flex flex-col gap-0.5">
                <span className="t-ui text-fg-strong">{label}</span>
                <span className="t-caption text-fg-subtle">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          <span id="leave-reason" className="t-caption text-fg-subtle">لماذا؟ (اختياري، يصل للمالك وحده)</span>
          <div role="group" aria-labelledby="leave-reason" className="flex flex-wrap gap-1.5">
            {REASONS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={reason === value}
                onClick={() => setReason(reason === value ? '' : value)}
                className={cx(
                  'min-h-[36px] px-3 rounded-full border t-label transition-colors duration-fast',
                  reason === value ? 'border-line-accent bg-accent-wash text-fg-accent' : 'border-line text-fg-muted hover:bg-hover',
                )}>
                {label}
              </button>
            ))}
          </div>
          <Field label="كلمة تحب أن تتركها">
            <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="إن شئت" />
          </Field>
        </div>

        {error && <p role="alert" className="t-label text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
