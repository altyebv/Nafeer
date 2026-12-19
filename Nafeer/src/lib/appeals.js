import { connectDB }    from '@/lib/db';
import { Appeal }       from '@/lib/models/Appeal';
import { Lesson }       from '@/lib/models/Lesson';
import { Contributor }  from '@/lib/models/Contributor';
import { Announcement } from '@/lib/models/announcement';
import { emailOwners }  from '@/lib/email/notify';
import { notify }       from '@/lib/notify';
import { appUrl }       from '@/lib/appUrl';
import { lessonOwnerId } from '@/lib/credits';
import { interventionOpen } from '@/lib/lessonAccess';
import { isPaused, normaliseLead, isLeadAvailable } from '@/lib/leads';
import { REAL_PEOPLE }  from '@/lib/SeedActor';
import { closeIntervention } from '@/lib/intervention';
import { noteState } from '@/lib/review';

// ─── Appeals (docs/team-leads.md L5) ──────────────────────────────────────────
// Power comes with an appeal: a member who thinks a lead's decision about them
// was wrong writes to the owner, who decides. Three kinds, each checked
// against what actually happened, so nobody appeals on someone else's behalf:
//   return       — their own lesson, sent back with comments
//   intervention — their own lesson, with a lead's intervention open
//   pause        — their own edit access, paused
// One open appeal per thing. Upholding one undoes the decision: a pause is
// lifted, an intervention closed, a return's open comments dropped so the
// lesson can be sent again. The lead whose decision it is hears of the appeal
// and of how it ended (walk 2026-12-18): nobody is overruled without knowing.

// ─── Co-lead first (decided 2026-12-19) ───────────────────────────────────────
// An appeal against one lead goes to the subject's other lead, who can manage
// the team and is around. It reaches the founder when there is none, when the
// decision was the founder's own, when the member appeals again after the
// other lead turned it down, or when the other lead has not decided in
// APPEAL_LEAD_DAYS (lib/leadDigest.js leadNeeds counts it from then). The
// founder can decide any open appeal at any time.
export const APPEAL_LEAD_DAYS = 3;

/** The lead who decides an appeal against `againstId`, or null for the founder. */
async function deciderOf({ subjectId, againstId, byId, kind, targetId }, now) {
  if (!againstId) return null;
  const again = await Appeal.exists({ byId, kind, targetId, status: 'dismissed', deciderId: { $ne: '' } });
  if (again) return null;
  const leads = await Contributor.find({
    'lead.active': true, 'lead.subject': subjectId, subject: subjectId, status: 'approved', ...REAL_PEOPLE,
  }).select('name subject lead stats.lastActiveAt').lean();
  // Only a decision of one of the subject's leads goes to the other one.
  if (!leads.some((c) => String(c._id) === String(againstId))) return null;
  const other = leads.find((c) => String(c._id) !== String(againstId) && String(c._id) !== String(byId)
    && normaliseLead(c.lead, c.subject)?.canManageTeam && isLeadAvailable(c, now));
  return other ? { id: String(other._id), name: other.name || 'القائد الآخر' } : null;
}

export const MIN_APPEAL = 20;
export const MAX_APPEAL = 1000;

export class AppealError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AppealError';
    this.status = status;
  }
}

/** What the appeal is about, checked. Returns { subjectId, targetId, targetLabel, againstName, againstId }. */
async function targetOf(user, kind, lessonId, now) {
  if (kind === 'pause') {
    const me = await Contributor.findById(user.id).select('subject paused').lean();
    if (!isPaused(me?.paused, now)) throw new AppealError('لست موقوفاً الآن');
    return { subjectId: me.subject, targetId: String(user.id), targetLabel: 'إيقاف التعديل', againstName: me.paused.byName || '', againstId: me.paused.byId || '' };
  }

  if (typeof lessonId !== 'string' || !lessonId) throw new AppealError('حدّد الدرس');
  const lesson = await Lesson.findOne({ contentId: lessonId })
    .select('contentId subjectId title createdBy ownerId reviewState reviewedBy intervention').lean();
  if (!lesson) throw new AppealError('الدرس غير موجود', 404);
  if (lessonOwnerId(lesson) !== String(user.id)) throw new AppealError('تعترض على قرار يخصّ دروسك فقط', 403);

  if (kind === 'return') {
    if (!lesson.reviewState?.returned) throw new AppealError('هذا الدرس لم يُعَد إليك');
    return { subjectId: lesson.subjectId, targetId: lesson.contentId, targetLabel: lesson.title, againstName: lesson.reviewState.returnedByName || '', againstId: lesson.reviewedBy ? String(lesson.reviewedBy) : '' };
  }
  if (!interventionOpen(lesson.intervention, now)) throw new AppealError('لا تدخّل مفتوح في هذا الدرس');
  return { subjectId: lesson.subjectId, targetId: lesson.contentId, targetLabel: lesson.title, againstName: lesson.intervention.byName || '', againstId: lesson.intervention.byId || '' };
}

/** A member files an appeal. `user` is from requireContributor. */
export async function fileAppeal(user, { kind, lessonId = null, text }, now = new Date()) {
  if (!['return', 'intervention', 'pause'].includes(kind)) throw new AppealError('نوع الاعتراض غير معروف');
  const body = typeof text === 'string' ? text.trim() : '';
  if (body.length < MIN_APPEAL) throw new AppealError(`اشرح اعتراضك (${MIN_APPEAL} حرفاً على الأقل)`);
  if (body.length > MAX_APPEAL) throw new AppealError(`الحد ${MAX_APPEAL} حرف`);

  await connectDB();
  const target = await targetOf(user, kind, lessonId, now);
  if (await Appeal.exists({ byId: String(user.id), kind, targetId: target.targetId, status: 'open' })) {
    throw new AppealError('لديك اعتراض مفتوح على هذا بالفعل', 409);
  }

  const decider = await deciderOf({ ...target, byId: String(user.id), kind }, now);
  const appeal = await Appeal.create({
    ...target, kind, text: body, byId: String(user.id), byName: user.name || '',
    deciderId: decider?.id || '', deciderName: decider?.name || '',
  }).catch((e) => {
    if (e?.code === 11000) throw new AppealError('لديك اعتراض مفتوح على هذا بالفعل', 409);
    throw e;
  });

  const who = decider ? decider.name : 'المؤسس';
  if (decider) {
    // The other lead decides; the founder is not mailed, and sees it in the
    // leads screen, and in «يحتاجك» if it waits APPEAL_LEAD_DAYS.
    await notify([decider.id], {
      kind: 'lead.notice',
      title: `اعتراض ينتظر قرارك — «${target.targetLabel}»`,
      body: `من ${appeal.byName || 'عضو'}، على ${LABEL[kind]}${target.againstName ? ` (${target.againstName})` : ''}: ${body}\nلك أن تقبله أو تردّه، ويصل إلى المؤسس إن لم يُقرَّر فيه خلال ${APPEAL_LEAD_DAYS} أيام.`,
      link: '/editor/lead/team#appeals', ref: `appeal:${appeal._id}`, actorName: appeal.byName || '',
    });
  } else {
    // The owner hears at once — appeals are rare and time matters to the member.
    await emailOwners(
      `اعتراض من ${appeal.byName || 'عضو'}`,
      `${appeal.byName} يعترض على ${LABEL[kind]}${target.againstName ? ` (${target.againstName})` : ''} — «${target.targetLabel}»:\n${body}\n\nللرد: ${appUrl('/admin/dashboard#leads')}`,
    );
  }
  // And the lead whose decision it is, with the member's words.
  await notify([target.againstId], {
    kind: 'lead.notice',
    title: `اعتراض على ${LABEL[kind]} — «${target.targetLabel}»`,
    body: `من ${appeal.byName || 'عضو'}: ${body}\nيقرّر فيه ${who}، ويصلك قراره.`,
    link: leadLinkOf(appeal), ref: `appeal:${appeal._id}`, actorName: appeal.byName || '',
  });
  return appeal.toObject ? appeal.toObject() : appeal;
}

const LABEL = { return: 'إعادة درس', intervention: 'تدخّل في درس', pause: 'إيقاف التعديل', request: 'طلب' };

// ─── A lead asks the founder (walk 2026-12-18) ────────────────────────────────
// What a lead can't settle alone. One open request per lead and topic (and
// member, for one about a member); the founder answers it like an appeal.
export const REQUEST_TOPICS = {
  cover:      'من يراجع أثناء غيابي',
  colead:     'قائد ثانٍ للمادة',
  colead_off: 'القائد الآخر لا يراجع',
  permission: 'صلاحية أحتاجها',
  member:     'أمر يخصّ عضواً (إيقاف طويل أو إخراج من الفريق)',
  other:      'أمر آخر',
};

/** A lead files a request. `user` is from requireContributor. */
export async function fileLeadRequest(user, { topic, text, memberId = null }) {
  if (!user?.lead?.active) throw new AppealError('الطلبات لقادة الفرق', 403);
  if (!REQUEST_TOPICS[topic]) throw new AppealError('اختر موضوع الطلب');
  const body = typeof text === 'string' ? text.trim() : '';
  if (body.length < MIN_APPEAL) throw new AppealError(`اشرح طلبك (${MIN_APPEAL} حرفاً على الأقل)`);
  if (body.length > MAX_APPEAL) throw new AppealError(`الحد ${MAX_APPEAL} حرف`);

  await connectDB();
  let label = REQUEST_TOPICS[topic];
  let targetId = topic;
  if (topic === 'member') {
    const m = typeof memberId === 'string' && /^[a-f\d]{24}$/i.test(memberId)
      ? await Contributor.findOne({ _id: memberId, subject: user.subject }).select('name').lean() : null;
    if (!m) throw new AppealError('اختر العضو من فريقك');
    label = `أمر يخصّ ${m.name}`;
    targetId = `member:${m._id}`;
  }
  const byId = String(user.id);
  if (await Appeal.exists({ byId, kind: 'request', targetId, status: 'open' })) {
    throw new AppealError('لديك طلب مفتوح في هذا بالفعل — ينتظر ردّ المؤسس', 409);
  }
  const request = await Appeal.create({
    subjectId: user.subject, byId, byName: user.name || '', kind: 'request', targetId, targetLabel: label, text: body,
  }).catch((e) => {
    if (e?.code === 11000) throw new AppealError('لديك طلب مفتوح في هذا بالفعل — ينتظر ردّ المؤسس', 409);
    throw e;
  });
  await emailOwners(
    `طلب من ${request.byName || 'قائد فريق'}: ${label}`,
    `${body}\n\nللرد: ${appUrl('/admin/dashboard#leads')}`,
  );
  return request.toObject ? request.toObject() : request;
}

/** A lead's own requests, newest first: open ones and the last answered. */
export async function leadRequests(userId) {
  await connectDB();
  return Appeal.find({ byId: String(userId), kind: 'request' })
    .select('targetLabel text status resolution resolvedAt createdAt').sort({ createdAt: -1 }).limit(10).lean();
}
const leadLinkOf = (a) => (a.kind === 'pause' ? '/editor/lead/team' : `/editor/lead?c=${encodeURIComponent(a.targetId)}`);

/**
 * An upheld return: the round's open comments are dropped, as the founder's,
 * so the author can send the lesson again. Returns how many.
 */
async function dropReturnComments(contentId, byName, now) {
  const lesson = await Lesson.findOne({ contentId });
  const round = lesson?.reviewState?.round || 0;
  if (!lesson || !round) return 0;
  let n = 0;
  for (const note of lesson.notes) {
    if (note.noteType !== 'review_feedback' || (note.round ?? 0) !== round || noteState(note) !== 'open') continue;
    note.set({ state: 'dropped', stateAt: now, stateByName: byName });
    if (note.escalated?.at && !note.escalated.settledAt) note.set('escalated.settledAt', now);
    n += 1;
  }
  if (n) await lesson.save();
  return n;
}

/** Open appeals a lead decides (co-lead first), oldest first. */
export async function appealsToDecide(leadId) {
  await connectDB();
  return Appeal.find({ deciderId: String(leadId), status: 'open' })
    .select('kind targetId targetLabel byName againstName text createdAt').sort({ createdAt: 1 }).limit(20).lean();
}

/**
 * The founder, or the lead it went to, decides. `outcome` is 'upheld' or
 * 'dismissed'. `by` is { id, name, kind }; kind 'lead' decides only an
 * appeal whose deciderId is theirs.
 */
export async function resolveAppeal(id, { outcome, resolution = '', by }, now = new Date()) {
  if (!['upheld', 'dismissed'].includes(outcome)) throw new AppealError('القرار غير معروف');
  await connectDB();
  const asLead = by?.kind === 'lead';
  const appeal = await Appeal.findOneAndUpdate(
    { _id: id, status: 'open', ...(asLead && { deciderId: String(by.id), kind: { $ne: 'request' } }) },
    { $set: { status: outcome, resolution: (resolution || '').trim().slice(0, MAX_APPEAL), resolvedByName: by?.name || '', resolvedAt: now } },
    { new: true },
  ).lean();
  if (!appeal) throw new AppealError(asLead ? 'لم يعد هذا الاعتراض عندك — ربما قرّر فيه المؤسس' : 'لا اعتراض مفتوح بهذا المعرّف', 409);
  // Who decided, as the member and the lead read it. A lead's dismissal can
  // be appealed once more, to the founder (deciderOf).
  const who = by?.name || (asLead ? 'القائد الآخر' : 'المؤسس');
  const onward = asLead && outcome === 'dismissed' ? ' إن لم يقنعك، اعترض مرة أخرى ويقرّر فيه المؤسس.' : '';

  // An upheld pause appeal lifts the pause.
  if (outcome === 'upheld' && appeal.kind === 'pause') {
    await Contributor.updateOne({ _id: appeal.byId }, { $set: { 'paused.active': false } });
  }
  // An upheld intervention appeal ends the intervention (stress appeal-upheld-effect).
  if (outcome === 'upheld' && appeal.kind === 'intervention' && appeal.targetId) {
    await closeIntervention(appeal.targetId, {}, now);
  }
  // An upheld return frees the lesson to be sent again.
  const dropped = outcome === 'upheld' && appeal.kind === 'return' && appeal.targetId
    ? await dropReturnComments(appeal.targetId, who, now) : 0;
  const freed = dropped ? ' أُسقطت ملاحظات الجولة، فأرسله حين يجهز.' : '';

  if (appeal.kind === 'request') {
    await notify([appeal.byId], {
      kind: 'request.status',
      title: outcome === 'upheld' ? `وافق ${who} على طلبك: ${appeal.targetLabel}` : `ردّ ${who} على طلبك: ${appeal.targetLabel}`,
      body: appeal.resolution || (outcome === 'upheld' ? 'وافق عليه.' : 'لم يوافق عليه الآن.'),
      link: '/editor/lead/team', ref: String(appeal._id), actorName: who,
    });
    return appeal;
  }

  await Announcement.create({
    title: outcome === 'upheld' ? 'قُبل اعتراضك' : 'رُدّ اعتراضك',
    body: `${LABEL[appeal.kind]} — «${appeal.targetLabel}»${appeal.resolution ? `: ${appeal.resolution}` : '.'}${freed}${onward}`,
    type: outcome === 'upheld' ? 'milestone' : 'info',
    authorName: who,
    authorRole: asLead ? 'lead' : 'admin',
    targetContributorIds: [appeal.byId],
  }).catch((e) => console.warn('[appeal notice failed]', e.message));
  await notify([appeal.byId], {
    kind: 'appeal.decided',
    title: outcome === 'upheld' ? 'قُبل اعتراضك' : 'رُدّ اعتراضك',
    body: `${LABEL[appeal.kind]} — «${appeal.targetLabel}»${appeal.resolution ? `: ${appeal.resolution}` : '.'}${freed}${onward}`,
    link: appeal.kind === 'pause' ? '/editor' : `/editor/lessons/${encodeURIComponent(appeal.targetId)}`,
    ref: String(appeal._id), actorName: who,
  });
  // The lead hears how it ended, so a decision overruled is one learned from.
  await notify([appeal.againstId], {
    kind: 'lead.notice',
    title: outcome === 'upheld' ? `قبل ${who} اعتراضاً على قرارك — «${appeal.targetLabel}»` : `ردّ ${who} اعتراضاً على قرارك — «${appeal.targetLabel}»`,
    body: `${LABEL[appeal.kind]}، اعتراض ${appeal.byName || 'عضو'}${appeal.resolution ? `: ${appeal.resolution}` : '.'}`,
    link: leadLinkOf(appeal), ref: `appeal:${appeal._id}`, actorName: who,
  });

  return appeal;
}
