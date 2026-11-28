'use client';
import { useEffect, useState } from 'react';
import { Check, Download, Link2, Share2 } from 'lucide-react';
import { Button, Dialog, Segmented } from '@/components/ui';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { SITE_URL } from '@/lib/seo';
import { FORMATS, fileName } from '@/lib/shareCard/content';

// ─── The joining card, previewed and shared (docs/share-cards.md) ─────────────
// The card is drawn in the browser; nothing here calls our API. On a phone the
// share sheet takes the image straight to WhatsApp; elsewhere it downloads.

const FORMAT_ITEMS = Object.values(FORMATS).map((f) => ({ id: f.id, label: f.labelAr }));

function canShareFile(file) {
  try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; }
}

export function ShareCardDialog({ open, onClose, contributor, onShared }) {
  const [format, setFormat] = useState('story');
  const [card, setCard] = useState(null);      // { blob, url, file }
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const profileUrl = contributor?.username
    ? `${SITE_URL.replace(/\/+$/, '')}/contributor/${encodeURIComponent(contributor.username)}`
    : SITE_URL;

  useEffect(() => {
    if (!open || !contributor) return undefined;
    let cancelled = false;
    let url = null;
    setCard(null);
    setFailed(false);
    import('@/lib/shareCard/draw')
      .then(({ drawJoinCard }) => drawJoinCard({
        format,
        name: contributor.name,
        subjectName: SUBJECTS_BY_ID[contributor.subject]?.nameAr,
        avatarUrl: contributor.avatarUrl,
      }))
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], fileName(contributor.username, format), { type: 'image/png' });
        setCard({ blob, url, file });
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    // Primitive deps: callers pass a fresh object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, format, contributor?.name, contributor?.username, contributor?.subject, contributor?.avatarUrl]);

  const download = () => {
    if (!card) return;
    const a = document.createElement('a');
    a.href = card.url;
    a.download = card.file.name;
    a.click();
    onShared?.();
  };

  const share = async () => {
    if (!card) return;
    if (!canShareFile(card.file)) { download(); return; }
    try {
      await navigator.share({ files: [card.file], text: profileUrl });
      onShared?.();
    } catch { /* closed the sheet */ }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const shareable = card && typeof navigator !== 'undefined' && canShareFile(card.file);

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="بطاقتك"
      description="صورة تشاركها مع ناسك: إنك مدّيت إيدك في بشير."
      footer={(
        <>
          <Button variant="ghost" icon={copied ? Check : Link2} onClick={copyLink}>
            <span role="status">{copied ? 'تم النسخ' : 'انسخ الرابط'}</span>
          </Button>
          {shareable && <Button variant="secondary" icon={Download} onClick={download} disabled={!card}>نزّل</Button>}
          <Button variant="primary" icon={shareable ? Share2 : Download} onClick={share} disabled={!card}>
            {shareable ? 'شارك' : 'نزّل الصورة'}
          </Button>
        </>
      )}>
      <div className="flex flex-col items-center gap-4">
        <Segmented label="شكل البطاقة" items={FORMAT_ITEMS} value={format} onChange={setFormat} />
        {/* A fixed-height stage so the whole card shows, even in a short window. */}
        <div className="w-full h-[min(56dvh,520px)] p-3 flex items-center justify-center rounded-card bg-sunken border border-line">
          {card ? (
            <img src={card.url} alt="معاينة البطاقة" className="max-w-full max-h-full object-contain rounded-chip shadow-overlay" />
          ) : (
            <p className="t-label text-fg-subtle">{failed ? 'تعذّر رسم البطاقة — حاول مرة أخرى.' : 'جارٍ رسم البطاقة…'}</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
