import { notFound } from 'next/navigation';
import { certificateFor } from '@/lib/honours';
import { confirmedWork } from '@/lib/needs';
import { formatDate } from '@/lib/format';
import { Medallion } from '@/components/honours/Medallion';
import PrintButton from './PrintButton';

// ─── /certificate/<token> (docs/together.md C2) ───────────────────────────────
// A printable page anyone with the link can open and trust: it is read from
// Nafeer itself, so it says only what is on record. The contributor makes or
// revokes the link from «ملفي»; a member who left (no longer approved) has no
// certificate. Never indexed.

export const dynamic = 'force-dynamic';

export const metadata = { title: 'شهادة مساهمة', robots: { index: false, follow: false } };

export default async function CertificatePage({ params }) {
  const { token } = await params;
  const c = await certificateFor(token);
  if (!c) notFound();
  // Work outside the lessons a lead confirmed (docs/together.md C4).
  const work = await confirmedWork(c.id).catch(() => []);

  const period = c.to ? `${formatDate(c.from)} — ${formatDate(c.to)}` : `منذ ${formatDate(c.from)}`;

  return (
    <div dir="rtl" className="certificate min-h-screen bg-page text-fg font-ui print:bg-white">
      <main className="max-w-2xl mx-auto px-6 py-12 flex flex-col gap-8">
        <header className="flex flex-col gap-2 border-b border-line pb-6">
          <span className="t-caption text-fg-subtle">نفير · شهادة مساهمة في محتوى تطبيق بشير</span>
          <h1 className="t-h1 text-fg-strong">{c.name}</h1>
          <p className="t-body text-fg-muted">
            ساهم في كتابة محتوى {c.subjects.join('، ') || 'المنهج'} لطلاب الشهادة السودانية، {period}.
          </p>
        </header>

        {c.ijazahs.length > 0 && (
          <section className="flex flex-col gap-3">
            {c.ijazahs.map((j) => (
              <figure key={j.id} className="honour-card rounded-card p-4 flex flex-col gap-1.5">
                <span className="t-caption font-semibold honour-card-sub">إجازة في {j.subject}</span>
                <blockquote className="read t-body">«{j.reason}»</blockquote>
                <figcaption className="t-caption honour-card-sub">{j.fromFull}، قائد {j.subject} · {formatDate(j.at)}</figcaption>
              </figure>
            ))}
          </section>
        )}

        {c.shelf.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="t-label text-fg-muted">الأوسمة</h2>
            <ul className="flex flex-wrap gap-x-4 gap-y-6">
              {c.shelf.map((h) => (
                <li key={h.id} className="w-24 flex flex-col items-center gap-3 text-center">
                  <Medallion honour={h} size="md" />
                  <span className="t-caption text-fg-strong pt-1">{h.word}{h.stories.length > 1 ? ` · ${h.stories.length}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {c.lessons.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="t-label text-fg-muted">الدروس المعتمدة ({c.lessons.length})</h2>
            <ol className="flex flex-col gap-1 list-decimal ps-5 t-body text-fg">
              {c.lessons.map((l, i) => <li key={i}>{l.title} <span className="t-caption text-fg-subtle">· {l.subject}</span></li>)}
            </ol>
          </section>
        )}

        {work.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="t-label text-fg-muted">عمل خارج الدروس ({work.length})</h2>
            <ul className="flex flex-col gap-1 list-disc ps-5 t-body text-fg">
              {work.map((w) => <li key={w.id}>{w.text} <span className="t-caption text-fg-subtle">· {w.label}، أكّده {w.by}</span></li>)}
            </ul>
          </section>
        )}

        <footer className="flex items-center justify-between gap-3 flex-wrap border-t border-line pt-6 t-caption text-fg-subtle">
          <span>تُقرأ هذه الصفحة من سجل نفير مباشرة، ويُلغى رابطها إن ألغاه صاحبها.</span>
          <PrintButton />
        </footer>
      </main>
    </div>
  );
}
