'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useShallow } from 'zustand/react/shallow';
import EditorPage from '@/components/editor/layout/EditorPage';
import { Badge, Button, Card, ConfirmButton, Dialog, EmptyState, Field, Input, Menu, PageHeader, Select, Stat, Textarea } from '@/components/ui';
import { reviewCall } from '@/components/review/LessonReview';
import { useDataStore } from '@/store/dataStore';
import { arCount, formatDate, formatRelative } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import InviteSpecialist from '@/components/together/InviteSpecialist';
import TeamBuddies from '@/components/together/TeamBuddies';
import { WelcomeDialog } from '@/components/editor/dashboard/WelcomeDialog';
import AdminBadge from '@/components/people/AdminBadge';

// ─── The lead's team page (docs/team-leads.md L2) ─────────────────────────────
// Who is on the subject and how they are doing, from one request
// (/api/lead/team): last activity, events in the last 30 days, the lessons
// each owns by status, and who is paused. From here the lead assigns a lesson,
// pauses or restores a member's edit access, posts to the team, and sets their
// own away mode. Lessons for the assign picker come from the editor's store,
// already loaded — no extra request.

const PAUSE_DAYS = [1, 3, 7, 14, 30];
const AWAY_DAYS = [3, 7, 14, 30, 60];
const MIN_REASON = 10;

const daysLabel = (n) => arCount(n, { one: 'يوم واحد', two: 'يومان', few: 'أيام', many: 'يوماً' });
const membersLabel = (n) => (n ? arCount(n, { one: 'عضو واحد', two: 'عضوان', few: 'أعضاء', many: 'عضواً' }) : 'لا أعضاء بعد');
const eventsLabel = (n) => (n ? arCount(n, { one: 'نشاط واحد', two: 'نشاطان', few: 'أنشطة', many: 'نشاطاً' }) : 'لا نشاط');

// The owner, who has no subject of their own, names it on every action; a
// lead's subjectId is ignored by the route.
const makePost = (subjectId) => (body) =>
  reviewCall('/api/lead/team', { method: 'POST', body: { ...body, subjectId } }, '/signin');

export default function LeadTeamPage({ subjectId, viewerId }) {
  const [team, setTeam] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null);   // { kind: 'pause'|'assign'|'away', member? }
  const post = useMemo(() => makePost(subjectId), [subjectId]);

  const qs = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
  const load = useCallback(async () => {
    try {
      const json = await reviewCall(`/api/lead/team${qs}`, undefined, '/signin');
      if (json) { setTeam(json.data); setError(null); }
    } catch (e) { setError(e.message); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  if (error && !team) {
    return (
      <EditorPage width="wide" className="font-ui">
        <EmptyState title="تعذّر فتح صفحة الفريق" description={error} action={<Button onClick={load}>أعد المحاولة</Button>} />
      </EditorPage>
    );
  }
  if (!team) return <EditorPage width="wide" className="font-ui"><p className="t-body text-fg-subtle">جارٍ التحميل…</p></EditorPage>;

  const subject = SUBJECTS_BY_ID[team.subjectId]?.nameAr || team.subjectId;
  const me = team.leads.find((l) => l.id === viewerId) || null;
  const away = me?.awayUntil && new Date(me.awayUntil) > new Date();
  const done = () => { setDialog(null); load(); };

  return (
    <EditorPage width="wide" className="flex flex-col gap-6 font-ui">
      <PageHeader
        title="الفريق"
        description={`${subject} · ${membersLabel(team.members.length)}`}
        actions={me && (
          <div className="flex gap-2 flex-wrap">
            <Button variant="ghost" onClick={() => setDialog({ kind: 'ask' })}>اطلب من المؤسس…</Button>
            {away
              ? <Button variant="secondary" onClick={() => post({ action: 'away', days: null }).then(load)}>عدتُ — أنهِ الغياب</Button>
              : <Button variant="ghost" onClick={() => setDialog({ kind: 'away' })}>سأغيب…</Button>}
          </div>
        )}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="الأعضاء" value={team.members.length} />
        <Stat label={`قرارات المراجعة · ${team.windowDays} يوماً`} value={team.turnaround.decisions} />
        <Stat label="وسيط الانتظار" value={team.turnaround.medianHours == null ? '—' : `${team.turnaround.medianHours} س`}
          hint="من الإرسال إلى قرار القائد" />
        <Stat label="القادة المتاحون" value={`${team.leads.filter((l) => l.available).length}/${team.leads.length}`}
          hint={team.leads.map((l) => `${l.name}${l.available ? '' : ' (غائب)'}`).join('، ') || '—'} />
      </div>

      {/* Appeals against the other lead, decided here first (co-lead first). */}
      {team.appeals?.length > 0 && <AppealsToDecide items={team.appeals} onDone={load} />}

      <Card padding="none" className="overflow-hidden" title={<span className="block px-4 pt-4">الأعضاء</span>}>
        {team.members.length === 0
          ? <p className="px-4 pb-4 t-label text-fg-subtle">لا أعضاء معتمدون في هذه المادة بعد.</p>
          : (
            <ul>
              {team.members.map((m) => (
                <MemberRow key={m.id} m={m} isMe={m.id === viewerId}
                  onPause={() => setDialog({ kind: 'pause', member: m })}
                  onUnpause={() => post({ action: 'unpause', contributorId: m.id }).then(load)}
                  onAssign={() => setDialog({ kind: 'assign', member: m })}
                  onCheckin={() => setDialog({ kind: 'checkin', member: m })} />
              ))}
            </ul>
          )}
      </Card>

      {/* Who left lately, and their drafts open to the team (docs/leaving.md). */}
      {team.left?.length > 0 && <LeftRecently people={team.left} windowDays={team.windowDays} />}

      {/* Newcomers and their buddies (docs/together.md C6). */}
      <TeamBuddies buddies={team.buddies} post={post} onChange={load} />

      <Announcements items={team.announcements} viewerId={viewerId} post={post} onChange={load} />

      {/* A specialist for every team (docs/together.md C4). */}
      <InviteSpecialist />

      {dialog?.kind === 'pause'  && <PauseDialog post={post} member={dialog.member} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'assign' && <AssignDialog post={post} member={dialog.member} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'away'   && <AwayDialog post={post} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'ask'    && <AskFounderDialog members={team.members.filter((m) => m.id !== viewerId)} onClose={() => setDialog(null)} />}
      <WelcomeDialog kind="checkin" member={dialog?.kind === 'checkin' ? dialog.member : null}
        onClose={() => setDialog(null)} onSent={() => { setDialog(null); load(); }} />
    </EditorPage>
  );
}

function LeftRecently({ people, windowDays }) {
  return (
    <Card padding="none" className="overflow-hidden"
      title={<span className="block px-4 pt-4">غادروا مؤخراً</span>}>
      <p className="px-4 pb-3 t-caption text-fg-subtle">آخر {daysLabel(windowDays)}. دروسهم المعتمدة باقية، ومسوداتهم مفتوحة لمن يتولاها.</p>
      <ul>
        {people.map((p) => (
          <li key={p.id} className="flex flex-col gap-1 px-4 py-3 border-t border-line">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="t-ui text-fg-muted">{p.name}</span>
              <Badge size="sm">غادر {p.at ? formatDate(p.at, 'short') : ''}</Badge>
            </span>
            {p.drafts.length > 0
              ? (
                <span className="t-caption text-fg-subtle">
                  {arCount(p.drafts.length, { one: 'درس واحد عاد', two: 'درسان عادا', few: 'دروس عادت', many: 'درساً عاد' })} للمنهج:{' '}
                  {p.drafts.map((d, i) => (
                    <span key={d.contentId}>
                      {i > 0 && '، '}
                      <Link href={`/editor/lessons/${encodeURIComponent(d.contentId)}`} className="text-fg-accent hover:underline">{d.title}</Link>
                    </span>
                  ))}
                </span>
              )
              : <span className="t-caption text-fg-subtle">لم يترك مسودات.</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const CHECKIN_DAYS = 7;   // as api/lead/team: one check-in per member a week

function MemberRow({ m, isMe, onPause, onUnpause, onAssign, onCheckin }) {
  const asked = m.checkedInAt && Date.now() - new Date(m.checkedInAt) < CHECKIN_DAYS * 86_400_000;
  const items = [
    { id: 'assign', label: 'أسند إليه درساً', onSelect: onAssign },
    { id: 'checkin', label: asked ? `اطمأننت عليه ${formatRelative(m.checkedInAt)}` : 'اطمئن عليه…', onSelect: onCheckin, disabled: isMe || !!m.paused || asked },
    m.paused
      ? { id: 'unpause', label: 'ارفع الإيقاف', onSelect: onUnpause }
      : { id: 'pause', label: 'أوقف التعديل…', onSelect: onPause, disabled: m.isLead || isMe },
  ];
  return (
    <li className="flex items-center gap-3 flex-wrap px-4 py-3 border-t border-line">
      <div className="flex flex-col gap-0.5 flex-1 min-w-[12rem]">
        <span className="flex items-center gap-2">
          <strong className="t-ui text-fg-strong">{m.name}</strong>
          {m.isLead && <Badge size="sm" tone="accent">قائد</Badge>}
          {m.paused && <Badge size="sm" tone="warn">موقوف{m.paused.until ? ` حتى ${formatDate(m.paused.until, 'short')}` : ''}</Badge>}
        </span>
        <span className="t-caption text-fg-subtle">
          {m.lastActiveAt ? `آخر نشاط ${formatRelative(m.lastActiveAt)}` : 'لا نشاط مسجّل'} · {eventsLabel(m.events30d)} في 30 يوماً
        </span>
        {m.paused?.reason && <span className="t-caption text-fg-muted">السبب: {m.paused.reason}</span>}
      </div>
      <span className="flex gap-1.5 t-caption text-fg-muted">
        <Badge size="sm">مسودة {m.lessons.draft}</Badge>
        <Badge size="sm">مراجعة {m.lessons.review}</Badge>
        <Badge size="sm" tone="success">معتمد {m.lessons.approved}</Badge>
      </span>
      <Menu items={items} label={`إجراءات ${m.name}`} size="sm" variant="ghost" />
    </li>
  );
}

function PauseDialog({ post, member, onClose, onDone }) {
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const ok = reason.trim().length >= MIN_REASON;

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await post({ action: 'pause', contributorId: member.id, days: days === 'none' ? null : Number(days), reason: reason.trim() });
      onDone();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} title={`إيقاف التعديل: ${member.name}`}
      description="يبقى قادراً على القراءة، ولا يستطيع الحفظ حتى ينتهي الإيقاف أو ترفعه. يرى السبب في أعلى محرره، ويُسجَّل القرار."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button variant="primary" onClick={submit} loading={busy} disabled={!ok}>أوقف</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <Field label="المدة">
          <Select value={days} onChange={(e) => setDays(e.target.value)}>
            {PAUSE_DAYS.map((d) => <option key={d} value={d}>{daysLabel(d)}</option>)}
            <option value="none">حتى أرفعه</option>
          </Select>
        </Field>
        <Field label="السبب" required hint={`${MIN_REASON} أحرف على الأقل. يراه العضو.`} error={error}>
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </Field>
      </div>
    </Dialog>
  );
}

function AssignDialog({ post, member, onClose, onDone }) {
  // Who holds each lesson, so a lead sees what is free: a lesson someone is
  // writing is refused (lib/leads.js assignVerdict).
  const lessons = useDataStore(useShallow((s) => s.lessons.map((l) => ({
    id: l.id, title: l.title, holder: l.unclaimed ? '' : (l.ownerName || ''),
  }))));
  const [contentId, setContentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await post({ action: 'assign', contentId, contributorId: member.id });
      onDone();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} title={`إسناد درس إلى ${member.name}`}
      description="يصبح مسؤولاً عن الدرس، ويصله إشعار في لوحته. يُسند ما لا يعمل عليه أحد؛ درس في عهدة عضو نشط يُتولّى بسبب مكتوب. يبقى المؤلف الأصلي مؤلفاً."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button variant="primary" onClick={submit} loading={busy} disabled={!contentId}>أسند</Button>
      </>}>
      <Field label="الدرس" error={error} hint={lessons.length ? null : 'لم تُحمَّل دروس المادة بعد — افتح صفحة الدروس ثم عد.'}>
        <Select value={contentId} onChange={(e) => setContentId(e.target.value)}>
          <option value="">اختر درساً…</option>
          {lessons.map((l) => <option key={l.id} value={l.id}>{l.holder ? `${l.title} — في عهدة ${l.holder}` : l.title}</option>)}
        </Select>
      </Field>
    </Dialog>
  );
}

function AwayDialog({ post, onClose, onDone }) {
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await post({ action: 'away', days: Number(days) }); onDone(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title="وضع الغياب"
      description="أثناء غيابك تذهب المراجعة إلى القائد الآخر للمادة إن وُجد، وإلا فإلى المؤسس. يمكنك إنهاؤه متى عدت."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button variant="primary" onClick={submit} loading={busy}>ابدأ الغياب</Button>
      </>}>
      <Field label="المدة" error={error}>
        <Select value={days} onChange={(e) => setDays(e.target.value)}>
          {AWAY_DAYS.map((d) => <option key={d} value={d}>{daysLabel(d)}</option>)}
        </Select>
      </Field>
    </Dialog>
  );
}

// What a lead can't settle alone goes to the founder, and the answer comes back
// in the inbox (walk 2026-12-18). The list loads when the dialog opens.
// ─── Appeals this lead decides (co-lead first, lib/appeals.js) ────────────────
// A member contests the other lead's decision; this lead upholds or dismisses
// it. Upholding undoes the decision as the founder's would. A dismissal can be
// appealed once more, to the founder, who also takes it after a few days.
const APPEAL_KIND = { return: 'إعادة درس', intervention: 'تدخّل في درس', pause: 'إيقاف التعديل' };
const UPHOLD_MEANS = {
  return:       'تُسقط ملاحظات الجولة، فيُرسَل الدرس من جديد.',
  intervention: 'ينتهي التدخّل ويعود الدرس إلى كاتبه.',
  pause:        'يُرفع الإيقاف.',
};

function AppealsToDecide({ items, onDone }) {
  const [deciding, setDeciding] = useState(null);
  return (
    <Card id="appeals" title="اعتراضات تنتظر قرارك" actions={<Badge tone="warn">{items.length}</Badge>}>
      <p className="t-label text-fg-subtle mb-3">
        على قرارات القائد الآخر. يصل الاعتراض إلى المؤسس إن لم تقرّر فيه خلال أيام، أو إن اعترض العضو على قرارك.
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((a) => (
          <li key={a._id} className="flex flex-col gap-2 p-3 rounded-control border border-line">
            <span className="t-caption text-fg-subtle">
              {APPEAL_KIND[a.kind]}{a.againstName ? ` — قرار ${a.againstName}` : ''} · {formatRelative(a.createdAt)}
            </span>
            <span className="t-label text-fg"><strong>{a.byName}</strong> على «{a.targetLabel}»</span>
            <p className="read t-body text-fg whitespace-pre-wrap">{a.text}</p>
            <div className="flex gap-2 flex-wrap">
              <Button size="sm" variant="secondary" onClick={() => setDeciding(a)}>قرّر…</Button>
              {a.kind !== 'pause' && (
                <Button size="sm" variant="ghost" as={Link} href={`/editor/lead?c=${encodeURIComponent(a.targetId)}`}>اعرض الدرس</Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {deciding && <DecideAppealDialog appeal={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); onDone(); }} />}
    </Card>
  );
}

function DecideAppealDialog({ appeal, onClose, onDone }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const decide = async (outcome) => {
    setBusy(outcome); setError(null);
    try {
      await reviewCall('/api/lead/appeals', { method: 'POST', body: { id: appeal._id, outcome, resolution: text.trim() } }, '/signin');
      onDone();
    } catch (e) { setError(e.message); setBusy(null); }
  };
  return (
    <Dialog open onClose={onClose} title={`اعتراض ${appeal.byName || ''}`}
      description={`القبول: ${UPHOLD_MEANS[appeal.kind]} الردّ: يبقى القرار، وللعضو أن يعترض مرة أخرى إلى المؤسس.`}
      footer={(
        <>
          <Button variant="primary" onClick={() => decide('upheld')} loading={busy === 'upheld'} disabled={!!busy}>أقبله</Button>
          <Button variant="secondary" onClick={() => decide('dismissed')} loading={busy === 'dismissed'} disabled={!!busy}>أردّه</Button>
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>إلغاء</Button>
        </>
      )}>
      <Field label="كلمتك للعضو" hint="تصله مع القرار، ويراها القائد الآخر." error={error}>
        <Textarea rows={3} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
      </Field>
    </Dialog>
  );
}

function AskFounderDialog({ members, onClose }) {
  const [data, setData] = useState(null);
  const [topic, setTopic] = useState('');
  const [memberId, setMemberId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    try { const json = await reviewCall('/api/lead/requests', undefined, '/signin'); if (json) setData(json.data); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await reviewCall('/api/lead/requests', { method: 'POST', body: { topic, text, memberId: topic === 'member' ? memberId : null } }, '/signin');
      setSent(true); setText(''); setTopic(''); setBusy(false); load();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  const topics = Object.entries(data?.topics || {});
  const ready = topic && text.trim().length >= 20 && (topic !== 'member' || memberId);
  return (
    <Dialog open onClose={onClose} title="اطلب من المؤسس"
      description="لما لا تحسمه وحدك. يصل الطلب إلى المؤسس بالبريد، ويصلك الرد في إشعاراتك."
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={busy}>إغلاق</Button>
        <Button variant="primary" onClick={submit} loading={busy} disabled={!ready}>أرسل الطلب</Button>
      </>}>
      <div className="flex flex-col gap-3">
        {sent && <p className="t-label text-success">أُرسل طلبك.</p>}
        <Field label="الموضوع">
          <Select value={topic} onChange={(e) => { setTopic(e.target.value); setSent(false); }}>
            <option value="">اختر…</option>
            {topics.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Select>
        </Field>
        {topic === 'member' && (
          <Field label="العضو">
            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              <option value="">اختر…</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="التفاصيل" required hint="20 حرفاً على الأقل. ما الذي حدث، وما الذي تحتاجه." error={error}>
          <Textarea rows={4} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
        </Field>
        {data?.requests?.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-line pt-3">
            <span className="t-caption text-fg-subtle">طلباتك الأخيرة</span>
            <ul className="flex flex-col gap-1.5">
              {data.requests.map((r) => (
                <li key={r._id} className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2 t-label text-fg">
                    {r.targetLabel}
                    <Badge size="sm" tone={r.status === 'open' ? 'warn' : r.status === 'upheld' ? 'success' : 'neutral'}>
                      {r.status === 'open' ? 'ينتظر الرد' : r.status === 'upheld' ? 'وافق المؤسس' : 'لم يوافق'}
                    </Badge>
                    <span className="t-caption text-fg-subtle">{formatRelative(r.createdAt)}</span>
                  </span>
                  {r.resolution && <span className="t-caption text-fg-muted">{r.resolution}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Dialog>
  );
}

function Announcements({ items, viewerId, post, onChange }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  // «اعرضه في المسيرة»: every member sees it in the shared picture (docs/together.md C1).
  const [community, setCommunity] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const canSend = useMemo(() => title.trim() && body.trim(), [title, body]);

  const send = async () => {
    setBusy(true); setError(null);
    try {
      await post({ action: 'announce', title: title.trim(), body: body.trim(), pinned, community });
      setTitle(''); setBody(''); setPinned(false); setCommunity(false);
      onChange();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Card title="إعلانات الفريق">
      <div className="flex flex-col gap-3">
        <p className="t-caption text-fg-subtle">يظهر الإعلان لكل أعضاء المادة في لوحتهم الرئيسية.</p>
        <Field label="العنوان"><Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="النص" error={error}><Textarea rows={3} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} /></Field>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="flex items-center gap-2 t-label text-fg">
            <input type="checkbox" className="accent-accent" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
            ثبّته في الأعلى
          </label>
          <label className="flex items-center gap-2 t-label text-fg">
            <input type="checkbox" className="accent-accent" checked={community} onChange={(e) => setCommunity(e.target.checked)} />
            اعرضه في المسيرة لكل الفرق
          </label>
          {community && <span className="t-caption text-fg-subtle">يظهر النص وحده، 200 حرف على الأكثر.</span>}
          <Button variant="primary" size="sm" onClick={send} loading={busy} disabled={!canSend}>انشر للفريق</Button>
        </div>

        {items.length > 0 && (
          <ul className="flex flex-col gap-2 mt-2">
            {items.map((a) => (
              <li key={a.id} className="flex items-start gap-3 p-3 rounded-control border border-line">
                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="flex items-center gap-2">
                    <strong className="t-ui text-fg-strong">{a.title}</strong>
                    {a.pinned && <Badge size="sm" tone="accent">مثبّت</Badge>}
                  </span>
                  <span className="read t-label text-fg-muted whitespace-pre-wrap">{a.body}</span>
                  <span className="t-caption text-fg-subtle inline-flex items-center gap-1">{a.authorName} <AdminBadge name={a.authorName} role={a.authorRole} /> · {formatRelative(a.createdAt)}</span>
                </div>
                {a.leadAuthorId === viewerId && (
                  <ConfirmButton variant="ghost" size="sm" tone="danger" confirmLabel="احذف" align="start"
                    title="حذف الإعلان؟" description="يختفي من لوحات أعضاء الفريق."
                    onConfirm={() => post({ action: 'unannounce', id: a.id }).then(onChange)}>
                    حذف
                  </ConfirmButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
