// ─── The owner's daily digest of what leads did (docs/team-leads.md L3) ───────
// Built from the audit log's last 24 hours, grouped by subject. Pure: the cron
// route (app/api/cron/daily) reads the events and sends the result with the
// existing `custom_message` email template.

import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { arCount, formatDate } from '@/lib/format';

const actions = (n) => arCount(n, { one: 'إجراء واحد', two: 'إجراءان', few: 'إجراءات', many: 'إجراءً' });

const LABEL = {
  'lesson.approve':    'اعتمد',
  'lesson.return':     'أعاد مع ملاحظات',
  'note.drop':         'أسقط ملاحظة',
  'note.escalate':     'رفع ملاحظة للمؤسس',
  'lesson.assign':     'أسند درساً',
  'lesson.intervene':  'تدخّل في درس',
  'lesson.takeover':   'تولّى درساً',
  'member.pause':      'أوقف عضواً',
  'member.unpause':    'رفع إيقاف',
  'applicant.approve': 'قبل متقدماً',
  'applicant.reject':  'رفض متقدماً',
  'applicant.undo':    'تراجع عن قرار في متقدم',
  'interview.edit':    'عدّل أسئلة المقابلة',
  'team.announce':     'نشر إعلاناً',
  'team.unannounce':   'حذف إعلاناً',
  'team.welcome':      'رحّب بعضو جديد',
  'team.checkin':      'اطمأن على عضو هادئ',
  'guide.edit':        'عدّل دليل المادة',
  'lead.away':         'غيّر وضع الغياب',
  'release.request':   'طلب نشر إصدار',
  'release.cancel':    'ألغى إصداراً',
  'release.publish':   'نُشر إصداره',
  'ijazah.grant':      'منح إجازة',
  'need.accept':       'قبول مساعدة من اللوحة',
  'bridge.accept':     'قبول جسر بين مادتين',
  'specialist.invite': 'دعوة متخصص',
  'work.confirm':      'تأكيد عمل خارج الدروس',
  'widget.added':      'أضاف تجربة إلى بشير',
  'buddy.change':      'غيّر مرافق عضو جديد',
};

// The ones worth reading in full, with their reason.
const WITH_DETAIL = new Set([
  'applicant.approve', 'applicant.reject', 'applicant.undo',
  'member.pause', 'lesson.intervene', 'lesson.takeover',
]);

/**
 * @param events AuditEvent documents (lead actions only)
 * @returns { subject, message } for custom_message, or null when nothing happened
 */
export function buildDigest(events, now = new Date()) {
  if (!events?.length) return null;

  const bySubject = new Map();
  for (const e of events) {
    const key = e.subjectId || '—';
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push(e);
  }

  const lines = [];
  for (const [subjectId, list] of bySubject) {
    lines.push(`${SUBJECTS_BY_ID[subjectId]?.nameAr || subjectId} — ${actions(list.length)}`);

    // Counts per actor and action, then the decisions worth reading in full.
    const counts = new Map();
    for (const e of list) {
      const k = `${e.actorName || 'قائد'}: ${LABEL[e.action] || e.action}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    for (const [k, n] of counts) lines.push(`• ${k}${n > 1 ? ` ×${n}` : ''}`);

    for (const e of list.filter((x) => WITH_DETAIL.has(x.action))) {
      const who = e.target?.label ? ` «${e.target.label}»` : '';
      lines.push(`   – ${LABEL[e.action]}${who}${e.reason ? ` — ${e.reason}` : ''}`);
    }
  }

  return {
    subject: `ملخص قادة الفرق — ${formatDate(now, 'medium')}`,
    message: [`ما فعله قادة الفرق في آخر 24 ساعة (${actions(events.length)}):`, ...lines].join('\n'),
  };
}

const applications = (n) => arCount(n, { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً' });
const lessonCount  = (n) => arCount(n, { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درساً' });

/**
 * What waits for the owner, from lib/leadDigest.js ownerWaiting(). Pure; null
 * when nothing waits. Applications are the owner's first (review first, then
 * an interview); answers and lessons only where no lead is there to act.
 * @param w { fresh, toReview, answered, review: [{ subjectId, count, own? }],
 *            appeals, requests, escalated, silent: [{ name, subjectId, days }] }
 *   `own`: lessons of the subject's lead, with no other lead around to review them.
 */
export function buildOwnerWaiting(w) {
  const lines = [];
  if (w?.toReview) {
    lines.push(`• ${applications(w.toReview)} لم تُراجَع بعد${w.fresh ? `، منها ${applications(w.fresh)} في آخر 24 ساعة` : ''}.`);
  }
  if (w?.appeals) lines.push(`• ${arCount(w.appeals, { one: 'اعتراض مفتوح', two: 'اعتراضان مفتوحان', few: 'اعتراضات مفتوحة', many: 'اعتراضاً مفتوحاً' })} من الأعضاء على قرارات القادة.`);
  if (w?.requests) lines.push(`• ${arCount(w.requests, { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً' })} من قادة الفرق بانتظار ردّك.`);
  if (w?.escalated) lines.push(`• ${lessonCount(w.escalated)} فيها ملاحظة رفعها قائد إليك لتحسمها.`);
  for (const s of w?.silent || []) {
    lines.push(`• لا نشاط لـ${s.name} (قيادة ${SUBJECTS_BY_ID[s.subjectId]?.nameAr || s.subjectId})${s.days != null ? ` منذ ${arCount(s.days, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوماً' })}` : ''}، دون وضع الغياب — لا تصله طلبات المراجعة.`);
  }
  if (w?.answered) lines.push(`• ${applications(w.answered)} أجاب أصحابها عن المقابلة في مواد بلا قائد، ولم يُقرَّر فيها.`);
  for (const r of w?.review || []) {
    const subject = SUBJECTS_BY_ID[r.subjectId]?.nameAr || r.subjectId;
    lines.push(r.own
      ? `• ${lessonCount(r.count)} لقائد ${subject} بانتظار المراجعة، ولا قائد آخر متاح لمراجعته.`
      : `• ${lessonCount(r.count)} بانتظار المراجعة في ${subject}، ولا قائد متاح للمادة.`);
  }
  return lines.length ? lines : null;
}

/**
 * Lessons in review that no lead can review now, per subject. `reviewers` is
 * { subjectId: [leadId] } of the leads available to review (lib/leads.js
 * isLeadAvailable, the rule review requests use too); `waiting` is
 * [{ subjectId, owner, count }]. A lesson whose only available lead is its own
 * author counts as well (four eyes), marked `own`. Pure.
 */
export function uncoveredReviews(reviewers, waiting, covers = {}) {
  const out = new Map();
  for (const w of waiting || []) {
    const leads = reviewers?.[w.subjectId] || [];
    const others = leads.filter((id) => String(id) !== String(w.owner));
    if (others.length) continue;
    // A lead the founder assigned covers it (lib/leads.js canCover).
    if ((covers?.[w.subjectId] || []).some((id) => String(id) !== String(w.owner))) continue;
    const own = leads.length > 0;
    const key = `${w.subjectId}:${own}`;
    const row = out.get(key) || { subjectId: w.subjectId, count: 0, ...(own ? { own: true } : {}) };
    row.count += w.count;
    out.set(key, row);
  }
  return [...out.values()];
}

/**
 * The owner's one daily email: what waits for them, then what leads did.
 * Null when there is neither.
 */
export function ownerDigest(events, waiting, now = new Date()) {
  const done = buildDigest(events, now);
  const waits = buildOwnerWaiting(waiting);
  if (!done && !waits) return null;
  const parts = [];
  if (waits) parts.push('ما ينتظرك:', ...waits);
  if (done) parts.push(...(waits ? [''] : []), done.message);
  return {
    subject: waits ? `نفير: ما ينتظرك اليوم — ${formatDate(now, 'medium')}` : done.subject,
    message: parts.join('\n'),
  };
}
