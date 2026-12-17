'use client';
import { useCallback, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Handshake, Pencil } from 'lucide-react';
import EditorPage from '@/components/editor/layout/EditorPage';
import { ContributorContext } from '@/components/editor/layout/ContributorContext';
import { Badge, Button, Card, EmptyState, PageHeader } from '@/components/ui';
import { formatRelative } from '@/lib/format';
import { SKILL_LABEL } from '@/shared/skills';
import LogWorkDialog from './LogWorkDialog';
import HqCard from './HqCard';

// ─── A specialist's home (docs/together.md C4) ────────────────────────────────
// Someone with skills and no subject: no lesson editor in their way. What
// matches their skills on the board, what they took, what they delivered, and
// the work they logged outside the lessons. One read of the board.

const WORK_STATUS = { pending: ['ينتظر التأكيد', 'neutral'], confirmed: ['مؤكَّد', 'success'], declined: ['لم يؤكَّد', 'warn'] };

function Row({ title, sub, badge, note, href }) {
  return (
    <li className="flex items-start gap-3 p-3 rounded-control bg-sunken">
      <span className="flex flex-col gap-0.5 min-w-0 flex-1">
        <span className="t-label text-fg-strong line-clamp-2">{title}</span>
        <span className="t-caption text-fg-subtle">{sub}</span>
        {note && <span className="t-caption text-warn">أُعيد بملاحظة: {note}</span>}
        {href && <Link href={href} className="t-caption text-fg-accent underline underline-offset-2 w-fit">افتحه</Link>}
      </span>
      {badge}
    </li>
  );
}

// Where a taken need is worked on: a widget has its workshop, the rest the board.
const workHref = (n) => (n.kind === 'widget' ? `/editor/board/widget/${n.id}` : '/editor/board');

export default function SpecialistHome() {
  const me = useContext(ContributorContext);
  const [board, setBoard] = useState(null);
  const [logging, setLogging] = useState(false);

  const load = useCallback(() => {
    fetch('/api/board').then((r) => r.json()).then((d) => d.ok && setBoard(d.data)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const skills = me?.skills || [];
  const needs = board?.needs || [];
  const forMe = [
    ...needs.filter((n) => n.status === 'open' && n.forMe && n.can.take),
    ...(board?.images || []).filter((r) => r.canTake).map((r) => ({ id: r.blockId, label: 'صورة', text: r.note, subject: r.subject, lessonTitle: r.lessonTitle, at: r.at })),
  ];
  const taken = needs.filter((n) => n.taker && n.status === 'taken');
  const delivered = needs.filter((n) => n.taker && n.status === 'delivered');
  const work = board?.work?.mine || [];

  return (
    <EditorPage width="content" className="flex flex-col gap-5 font-ui">
      <PageHeader title={`أهلاً ${me?.name?.split(' ')[0] || ''}`}
        description="تساعد كل الفرق من اللوحة: تأخذ ما يناسب مهاراتك، وتسلّمه، ويُذكر اسمك على الدرس."
        actions={<Button as={Link} href="/editor/board" variant="primary" size="sm" icon={Handshake}>افتح اللوحة</Button>} />

      {/* «نفير HQ» (lib/hq.js): one of the two forms shows. */}
      <HqCard placement="main" link={me?.hq} joinedAt={me?.joinedAt} />
      <HqCard placement="side" link={me?.hq} joinedAt={me?.joinedAt} />

      <div className="flex items-center gap-2 flex-wrap">
        <span className="t-caption text-fg-muted">مهاراتك:</span>
        {skills.length
          ? skills.map((s) => <Badge key={s} tone="accent" size="sm">{SKILL_LABEL[s] || s}</Badge>)
          : <span className="t-caption text-fg-subtle">لم تُحدَّد بعد</span>}
        <Link href="/editor/profile" className="t-caption text-fg-subtle underline underline-offset-2 hover:text-fg inline-flex items-center gap-1">
          <Pencil size={12} aria-hidden="true" />غيّرها
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Card padding="lg" title="تناسب مهاراتك" actions={forMe.length ? <Badge size="sm" tone="accent">{forMe.length}</Badge> : null}>
          {!board ? null : forMe.length ? (
            <ul className="flex flex-col gap-2">
              {forMe.slice(0, 5).map((n) => (
                <Row key={n.id} title={n.text} sub={`${n.label} · ${n.subject} · «${n.lessonTitle}» · ${formatRelative(n.at)}`} />
              ))}
            </ul>
          ) : (
            <EmptyState variant="plain" icon={Handshake} title="لا شيء الآن" description="حين يطلب فريق ما تجيده، يظهر هنا." />
          )}
          {forMe.length > 0 && (
            <div className="mt-3"><Button as={Link} href="/editor/board" size="sm" variant="ghost">كلها في اللوحة</Button></div>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          {(taken.length > 0 || delivered.length > 0) && (
            <Card padding="lg" title="معك">
              <ul className="flex flex-col gap-2">
                {taken.map((n) => (
                  <Row key={n.id} title={n.text} sub={`${n.subject} · «${n.lessonTitle}»`}
                    note={n.returnNote} href={workHref(n)}
                    badge={<Badge size="sm" tone={n.returnNote ? 'warn' : 'neutral'}>{n.returnNote ? 'أُعيد' : 'تعمل عليه'}</Badge>} />
                ))}
                {delivered.map((n) => (
                  <Row key={n.id} title={n.text} sub={`${n.subject} · «${n.lessonTitle}»`} badge={<Badge size="sm" tone="info">سلّمته</Badge>} />
                ))}
              </ul>
            </Card>
          )}

          <Card padding="lg" title="عمل خارج الدروس"
            actions={<Button size="sm" variant="ghost" icon={ClipboardList} onClick={() => setLogging(true)}>سجّل عملاً</Button>}>
            {work.length ? (
              <ul className="flex flex-col gap-2">
                {work.map((w) => {
                  const [label, tone] = WORK_STATUS[w.status];
                  return <Row key={w.id} title={w.text} sub={`${w.label} · ${formatRelative(w.at)}`} badge={<Badge size="sm" tone={tone}>{label}</Badge>} />;
                })}
              </ul>
            ) : (
              <p className="t-body text-fg-muted">نشرت بشير في مدرسة؟ جرّبت التطبيق وأبلغت عن خطأ؟ سجّله، فيؤكده قائد ويظهر في ملفك وشهادتك.</p>
            )}
          </Card>
        </div>
      </div>

      {logging && <LogWorkDialog onClose={() => setLogging(false)} onDone={() => { setLogging(false); load(); }} />}
    </EditorPage>
  );
}
