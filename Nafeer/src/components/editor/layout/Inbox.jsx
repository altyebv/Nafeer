'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Award, Bell, CircleCheck, ClipboardList, HandHeart, Heart, Inbox as InboxIcon,
  BellRing, MessageCircle, Rocket, Scale, ShieldAlert, Smartphone, Undo2, UserPlus, X,
} from 'lucide-react';
import Drawer from '@/components/ui/Drawer';
import { IconButton } from '@/components/ui/Button';
import { useInboxStore } from '@/store/inboxStore';
import { inboxGroups } from '@/shared/inbox';
import { arCount, formatRelative } from '@/lib/format';
import { pushState, turnOffPush, turnOnPush } from '@/lib/pushClient';

// ─── The inbox (docs/notifications.md N1) ─────────────────────────────────────
// A bell with a dot (never a number: nothing to chase), and a drawer listing
// what concerned this member lately. Opening it is the one request, and marks
// it all seen.

const ICONS = {
  'lesson.returned': Undo2,
  'lesson.approved': CircleCheck,
  'lesson.assigned': UserPlus,
  'lesson.intervention': ShieldAlert,
  'review.requested': InboxIcon,
  'review.reply': MessageCircle,
  checkin: HandHeart,
  welcome: HandHeart,
  thanks: Heart,
  honour: Award,
  'appeal.decided': Scale,
  'request.status': ClipboardList,
  'release.done': Rocket,
  'release.failed': Rocket,
  'lead.notice': Scale,
  'member.paused': ShieldAlert,
};

/** The bell. `size` follows the place it sits in; the dot says "something new". */
export function InboxBell({ size = 30, iconSize = 16, className = '', style }) {
  const unread = useInboxStore((s) => s.unread);
  const openInbox = useInboxStore((s) => s.openInbox);
  return (
    <button
      type="button"
      onClick={openInbox}
      aria-label={unread ? 'الإشعارات، فيها جديد' : 'الإشعارات'}
      title="الإشعارات"
      className={`relative shrink-0 rounded-lg flex items-center justify-center transition-colors duration-150 hover:bg-hover ${className}`}
      style={{ width: size, height: size, color: 'var(--chrome-text-dim)', ...style }}
    >
      <Bell size={iconSize} strokeWidth={1.9} aria-hidden="true" />
      {unread && <UnreadDot className="absolute top-1 left-1" />}
    </button>
  );
}

/**
 * On a phone the bell lives in «المزيد». When something is new it also floats
 * at the top corner, so it is seen without opening the menu; it goes once read.
 */
export function FloatingBell() {
  const unread = useInboxStore((s) => s.unread);
  const openInbox = useInboxStore((s) => s.openInbox);
  if (!unread) return null;
  return (
    <button
      type="button"
      onClick={openInbox}
      aria-label="الإشعارات، فيها جديد"
      className="fixed left-3 z-30 flex items-center justify-center w-10 h-10 rounded-full border border-line bg-raised text-fg shadow-lift"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
    >
      <Bell size={18} strokeWidth={1.9} aria-hidden="true" />
      <UnreadDot className="absolute top-1.5 left-1.5" />
    </button>
  );
}

export function UnreadDot({ className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`block w-2 h-2 rounded-full bg-accent ${className}`}
      style={{ boxShadow: '0 0 0 2px var(--chrome-bg)' }}
    />
  );
}

/** The drawer, mounted once by the editor chrome; shown while the store says open. */
export function InboxDrawer() {
  const { open, items, seenAt, loading, error, close, openInbox } = useInboxStore();
  if (!open) return null;
  const groups = items ? inboxGroups(items, seenAt) : [];

  return (
    <Drawer onClose={close} labelledBy="inbox-title">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line shrink-0">
        <h2 id="inbox-title" className="t-title text-fg-strong">الإشعارات</h2>
        <IconButton icon={X} size="sm" label="إغلاق" onClick={close} />
      </div>

      {/* What asks for a choice goes on top; a settled state, at the end. */}
      <PushOffer states={['ask', 'ios-install']} />

      <div className="flex-1 min-h-0 overflow-y-auto" aria-busy={loading}>
        {loading && !items && <p className="px-4 py-6 t-label text-fg-muted">لحظة…</p>}

        {error && !items && (
          <div className="px-4 py-6 flex flex-col items-start gap-2">
            <p className="t-label text-fg-muted">تعذّر جلب الإشعارات.</p>
            <button type="button" onClick={openInbox} className="t-label text-fg-accent underline-offset-4 hover:underline">
              حاول مرة أخرى
            </button>
          </div>
        )}

        {items && !items.length && (
          <div className="px-4 py-10 flex flex-col items-center gap-2 text-center">
            <Bell size={22} strokeWidth={1.6} className="text-fg-subtle" aria-hidden="true" />
            <p className="t-label text-fg">لا شيء هنا بعد</p>
            <p className="t-caption text-fg-subtle max-w-[16rem]">
              حين يردّ عليك أحد، أو ينتظرك شيء، تجده هنا.
            </p>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`inbox-${g.id}`}>
            <h3 id={`inbox-${g.id}`} className="sticky top-0 z-10 px-4 py-1.5 bg-sunken t-caption font-semibold text-fg-subtle">
              {g.label}
            </h3>
            <ul>
              {g.items.map((it) => <InboxRow key={it.id} item={it} onGo={close} />)}
            </ul>
          </section>
        ))}

        {items && items.length > 0 && (
          <p className="px-4 py-4 t-caption text-fg-subtle text-center">تبقى الإشعارات هنا 90 يوماً.</p>
        )}
        {items && <PushOffer states={['on', 'denied']} frame="" />}
      </div>
    </Drawer>
  );
}

// ─── Push on this device (N2) ────────────────────────────────────────────────
// Offered here, where the member already chose to look at notifications, never
// as a prompt on load. Only what matters most reaches the phone (lib/notify.js
// KINDS.push), never at night.
export function PushOffer({ frame = 'border-b border-line', states = null }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);
  if (!state || state === 'off' || state === 'unsupported') return null;
  if (states && !states.includes(state)) return null;

  const act = (fn) => async () => {
    setBusy(true); setFail('');
    try { setState(await fn()); } catch (e) { setFail(e.message || 'تعذّر ذلك'); }
    setBusy(false);
  };

  const line = {
    ask: 'تنبيه على هاتفك حين يُعاد درسك أو يُقبل، أو يُطلب منك شيء. لا شيء ليلاً.',
    on: 'التنبيهات مفعّلة على هذا الجهاز.',
    denied: 'المتصفح يمنع التنبيهات هنا. تُفعَّل من إعدادات الموقع في المتصفح.',
    'ios-install': 'على الآيفون: أضف نفير إلى الشاشة الرئيسية من زر المشاركة، ثم افتحه من هناك لتصلك التنبيهات.',
  }[state];

  return (
    <div className={`flex items-start gap-3 px-4 py-3 bg-sunken shrink-0 ${frame}`}>
      {state === 'ios-install'
        ? <Smartphone size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />
        : <BellRing size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true" />}
      <div className="flex-1 min-w-0 flex flex-col items-start gap-1.5">
        <p className="t-caption text-fg-muted">{line}</p>
        {fail && <p role="alert" className="t-caption text-fg-accent">{fail}</p>}
        {state === 'ask' && (
          <button type="button" disabled={busy} onClick={act(turnOnPush)}
            className="t-label font-semibold text-fg-accent underline-offset-4 hover:underline disabled:opacity-60">
            {busy ? 'لحظة…' : 'فعّل التنبيهات على هذا الجهاز'}
          </button>
        )}
        {state === 'on' && (
          <button type="button" disabled={busy} onClick={act(turnOffPush)}
            className="t-caption text-fg-subtle underline-offset-4 hover:underline disabled:opacity-60">
            {busy ? 'لحظة…' : 'أوقفها'}
          </button>
        )}
      </div>
    </div>
  );
}

function InboxRow({ item, onGo }) {
  const Icon = ICONS[item.kind] || Bell;
  const body = (
    <>
      <span className="mt-0.5 shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-sunken text-fg-muted">
        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="flex items-start gap-2">
          <span className={`flex-1 min-w-0 t-label ${item.unread ? 'text-fg-strong font-semibold' : 'text-fg'}`}>
            {item.title}
          </span>
          {item.unread && <UnreadDot className="mt-2 shrink-0" />}
        </span>
        {item.body && <span className="t-caption text-fg-muted line-clamp-2">{item.body}</span>}
        <span className="t-caption text-fg-subtle">
          {formatRelative(item.at)}
          {item.count > 1 && <> · {arCount(item.count, { one: 'مرة', two: 'مرتان', few: 'مرات', many: 'مرةً' })}</>}
        </span>
      </span>
    </>
  );
  const cls = `flex items-start gap-3 px-4 py-3 border-b border-line transition-colors hover:bg-hover ${item.unread ? 'bg-accent-wash' : ''}`;
  return (
    <li>
      {item.link
        ? <Link href={item.link} onClick={onGo} className={cls}>{body}</Link>
        : <div className={cls}>{body}</div>}
    </li>
  );
}
