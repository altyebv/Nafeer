// ─── leadChanges.js ───────────────────────────────────────────────────────────
// Telling people when who leads, or who may edit, changes (walk 2026-12-18:
// a pause, an away, an appointment or a removal used to reach nobody). Each is
// one inbox row or two, written after the response; nothing on a page load.

import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { notify } from '@/lib/notify';
import { isLeadAvailable } from '@/lib/leads';
import { formatDate } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

const subjectName = (id) => SUBJECTS_BY_ID[id]?.nameAr || id;

/** The subject's other active leads, as { _id, name, lead, stats }. */
async function otherLeads(subjectId, exceptId) {
  await connectDB();
  return Contributor.find({
    _id: { $ne: exceptId }, subject: subjectId, 'lead.active': true, 'lead.subject': subjectId,
    status: 'approved', ...REAL_PEOPLE,
  }).select('name lead stats.lastActiveAt').lean();
}

/** A member was paused: they hear why, until when, and that they can appeal. */
export async function tellPaused(memberId, paused, byName) {
  const until = paused.until ? `حتى ${formatDate(paused.until)}` : 'حتى يرفعه القائد';
  await notify([memberId], {
    kind: 'member.paused',
    title: 'أُوقف تعديلك مؤقتاً',
    body: `${until}. السبب: ${paused.reason}\nيمكنك القراءة، والاعتراض من لوحتك إن رأيت القرار خاطئاً.`,
    link: '/editor', ref: `pause:${paused.at ? new Date(paused.at).getTime() : ''}`, actorName: byName || '',
  });
}

/**
 * A lead set away mode, or came back. The other lead hears they are covering
 * alone, or that nobody is and the founder's digest counts what waits.
 */
export async function tellAway(lead, awayUntil) {
  const others = await otherLeads(lead.subject, lead.id);
  if (!others.length) return;
  const name = lead.name || 'القائد الآخر';
  const covering = others.filter((o) => isLeadAvailable(o));
  await notify(others.map((o) => o._id), {
    kind: 'lead.notice',
    title: awayUntil ? `غياب ${name} حتى ${formatDate(awayUntil)}` : `انتهى غياب ${name}`,
    body: awayUntil
      ? (covering.length ? 'مراجعة المادة عليك وحدك حتى العودة.' : 'ولا قائد آخر متاح الآن، فيراجع المؤسس ما يُرسل.')
      : 'تعود مراجعة المادة بينكما.',
    link: '/editor/lead/team', ref: `away:${lead.id}`, actorName: name,
  }, { skip: lead.id });
}

/** The founder appointed a lead: they hear it, and so does the other lead. */
export async function tellAppointed(c, perms, byName = 'المؤسس') {
  const subject = subjectName(c.subject);
  const can = [perms.canIntervene && 'التدخّل', perms.canPublish && 'طلب الإصدار', perms.canDecideApplicants && 'قبول المتقدّمين']
    .filter(Boolean);
  await notify([c._id], {
    kind: 'lead.notice',
    title: `قيادة فريق ${subject} لك الآن`,
    body: `لك مراجعة الدروس وإدارة الفريق${can.length ? `، و${can.join(' و')}` : ''}. صفحة القيادة في القائمة.`,
    link: '/editor/lead', ref: `lead:${c._id}`, actorName: byName,
  });
  const others = await otherLeads(c.subject, c._id);
  await notify(others.map((o) => o._id), {
    kind: 'lead.notice',
    title: `${c.name} في قيادة فريق ${subject} معك`,
    body: 'تتقاسمان المراجعة، ولا يراجع أحدكما درسه بنفسه.',
    link: '/editor/lead/team', ref: `lead:${c._id}`, actorName: byName,
  });
}

/**
 * The founder ended a lead's role: they hear it (the reason stays in the
 * founder's log), and the other lead hears they now lead alone.
 */
export async function tellRemoved(c, byName = 'المؤسس') {
  const subject = subjectName(c.lead?.subject || c.subject);
  await notify([c._id], {
    kind: 'lead.notice',
    title: `انتهت قيادتك لفريق ${subject}`,
    body: 'تبقى في الفريق بكل ما كتبته. شكراً على ما قدّمته في القيادة.',
    link: '/editor', ref: `lead:${c._id}`, actorName: byName,
  });
  const others = await otherLeads(c.lead?.subject || c.subject, c._id);
  await notify(others.map((o) => o._id), {
    kind: 'lead.notice',
    title: `انتهت قيادة ${c.name} لفريق ${subject}`,
    body: 'مراجعة المادة عليك وحدك الآن، ودروسك يراجعها المؤسس.',
    link: '/editor/lead/team', ref: `lead:${c._id}`, actorName: byName,
  });
}
