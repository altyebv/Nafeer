import { createHash, randomBytes } from 'node:crypto';
import { after } from 'next/server';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { Lesson } from '@/lib/models/Lesson';
import { Buddy } from '@/lib/models/Buddy';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { normaliseLead } from '@/lib/leads';
import { appUrl } from '@/lib/appUrl';
import { formatDate } from '@/lib/format';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── Leaving Nafeer (docs/leaving.md) ─────────────────────────────────────────
// One status, 'left'. Sign-in, rosters, the buddy pool, lead routing and the
// draft pool already ask for 'approved', so the leave is one write plus mail.
// Their lessons are not touched: a lesson whose owner is not approved is
// unclaimed (lib/lessonAccess.js), so drafts open to the subject, and come
// back to them if they return before anyone claims them.

import { FRIEND_NAME, LEAVE_REASONS, RETURN_DAYS } from '@/shared/leaving';

export { FRIEND_NAME, LEAVE_REASONS, RETURN_DAYS };
const DAY_MS = 86_400_000;

const NOTE_MAX = 1000;
const idOf = (v) => (v == null ? '' : String(v));
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const subjectName = (id) => SUBJECTS_BY_ID[id]?.nameAr || id || '';
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const clip = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export class LeaveError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'LeaveError';
    this.status = status;
  }
}

// ─── Pure rules ───────────────────────────────────────────────────────────────

/** What the dialog sends, cleaned. Unknown reasons and over-long notes drop. */
export function cleanLeaveChoices(body = {}) {
  return {
    reason:      Object.hasOwn(LEAVE_REASONS, body.reason) ? body.reason : '',
    note:        clip(body.note, NOTE_MAX),
    remembered:  body.remembered === 'friend' ? 'friend' : 'named',
    handoffNote: clip(body.handoffNote, NOTE_MAX),
    nomineeId:   /^[a-f\d]{24}$/i.test(String(body.nomineeId || '')) ? String(body.nomineeId) : '',
  };
}

/**
 * What becomes of one of their lessons that is not simply approved:
 *   'freed'     a draft: back to the curriculum, what they wrote stays
 *   'returned'  sent back with notes: back to the curriculum, notes included
 *   'review'    waiting for review: the reviewer finishes it, credited to them
 *   'revising'  approved and being changed: the approved copy stays published
 * null for anything else.
 */
export function lessonFate(lesson) {
  if (!lesson) return null;
  if (lesson.status === 'review') return 'review';
  if (lesson.revising) return 'revising';
  if (lesson.status === 'draft') return lesson.reviewState?.returned ? 'returned' : 'freed';
  return null;
}

/** Whether the goodbye email's link may still reopen the account at `now`. */
export function canReturn(c, now = new Date()) {
  return c?.status === 'left' && !c.left?.erasedAt
    && !!c.left?.returnUntil && new Date(c.left.returnUntil) > now;
}

/**
 * The write that erases a leaver's personal data once the return window has
 * passed. The email is freed (a fresh application may use it), and contact,
 * login, demographic and application data go. What credits their work stays:
 * the name (shown only when they chose 'named'), username and avatar, and the
 * certificate token. A friend with no name also loses the photo (eraseLeft).
 */
export function erasure(id, now = new Date()) {
  return {
    $set: {
      email: `left-${idOf(id)}@erased.nafeer.invalid`,
      'buddy.whatsapp': '', 'buddy.hello': '',
      gender: '', background: '', fieldOfStudy: '', subjectsOfInterest: [], portfolioUrl: '',
      age: '', town: '', hasPcOrTablet: null, hasStableInternet: null,
      subjectRelation: '', weeklyHours: '', usesAiTools: null, aiToolsList: [],
      interviewAnswers: {}, dynamicAnswers: [], dynamicMicroTask: '', interviewSnapshot: null,
      talentPool: {},
      'left.note': '', 'left.handoffNote': '', 'left.returnTokenHash': null, 'left.erasedAt': now,
    },
    $unset: {
      passwordHash: 1, passwordResetTokenHash: 1, passwordResetExpiresAt: 1,
      statusToken: 1, interviewToken: 1, onboardingToken: 1,
    },
  };
}

// ─── Reads ────────────────────────────────────────────────────────────────────

const ownLessons = (id) => ({ $or: [{ ownerId: id }, { ownerId: null, createdBy: id }] });

async function leadStep(me) {
  const lead = normaliseLead(me.lead, me.subject);
  if (!lead) return null;
  const [coLead, review, applicants] = await Promise.all([
    Contributor.findOne({
      _id: { $ne: me._id }, status: 'approved', subject: me.subject,
      'lead.active': true, 'lead.subject': me.subject, ...REAL_PEOPLE,
    }).select('name').lean(),
    Lesson.countDocuments({ subjectId: me.subject, status: 'review' }),
    Contributor.countDocuments({
      status: 'pending', 'subjectsOfInterest.0': me.subject, pendingDecision: null,
      $or: [{ dynamicAnswersSubmittedAt: { $ne: null } }, { 'interviewAnswers.submittedAt': { $ne: null } }],
    }),
  ]);
  const nominees = coLead ? [] : (await Contributor.find({
    _id: { $ne: me._id }, status: 'approved', onboarded: true, subject: me.subject, 'paused.active': { $ne: true }, ...REAL_PEOPLE,
  }).select('name stats.publishedLessons').sort({ 'stats.publishedLessons': -1 }).limit(12).lean())
    .map((p) => ({ id: idOf(p._id), name: p.name, lessons: p.stats?.publishedLessons || 0 }));

  return {
    subject: me.subject,
    subjectName: subjectName(me.subject),
    coLead: coLead ? { id: idOf(coLead._id), name: coLead.name } : null,
    moves: { review, applicants },
    nominees,
  };
}

/**
 * What the dialog shows, read when it opens: their unfinished lessons and what
 * becomes of each, the lead step (null for a member), and whether they guide
 * newcomers.
 */
export async function leavePreview(userId) {
  await connectDB();
  const me = await Contributor.findById(userId).select('name subject status lead buddy.welcomes').lean();
  if (!me || me.status !== 'approved') throw new LeaveError('الحساب غير موجود', 404);

  const [lessons, guiding, lead] = await Promise.all([
    Lesson.find({ $and: [ownLessons(me._id), { $or: [{ status: { $in: ['draft', 'review'] } }, { revising: true }] }] })
      .select('contentId title status revising reviewState.returned').sort({ updatedAt: -1 }).limit(30).lean(),
    Buddy.countDocuments({ buddyId: me._id, endedAt: null }),
    leadStep(me),
  ]);

  return {
    name: me.name,
    unfinished: lessons
      .map((l) => ({ contentId: l.contentId, title: l.title || 'درس بلا عنوان', fate: lessonFate(l) }))
      .filter((l) => l.fate),
    welcomes: !!me.buddy?.welcomes,
    guiding,
    lead,
    returnDays: RETURN_DAYS,
  };
}

// ─── Changes ──────────────────────────────────────────────────────────────────

/**
 * They leave. One conditional write (only from 'approved', so a double click
 * leaves once), then their open pairings end and the mail goes out after the
 * response. Returns what the goodbye page shows.
 */
export async function leave(user, body, now = new Date()) {
  if (!user?.id || user.role === 'admin') throw new LeaveError('المؤسس لا يغادر من هنا', 403);
  const choices = cleanLeaveChoices(body);
  await connectDB();

  const me = await Contributor.findById(user.id)
    .select('name email gender subject status lead certificateToken stats.questionsAdded').lean();
  if (!me || me.status !== 'approved') throw new LeaveError('الحساب غير موجود', 404);
  const lead = normaliseLead(me.lead, me.subject);

  const token = randomBytes(32).toString('hex');
  const returnUntil = new Date(now.getTime() + RETURN_DAYS * DAY_MS);

  const res = await Contributor.updateOne(
    { _id: me._id, status: 'approved' },
    {
      $set: {
        status: 'left',
        left: {
          at: now,
          reason: choices.reason,
          note: choices.note,
          remembered: choices.remembered,
          returnTokenHash: hashToken(token),
          returnUntil,
          erasedAt: null,
          leadOf: lead ? me.subject : '',
          handoffNote: lead ? choices.handoffNote : '',
          nomineeId: lead ? choices.nomineeId : '',
        },
        'lead.active': false,
        'buddy.welcomes': false,
      },
      $inc: { sessionVersion: 1 },
    },
  );
  if (!res.modifiedCount) throw new LeaveError('تغيّر الحساب للتو — حدّث الصفحة', 409);

  // Their newcomers get another buddy on their next dashboard read; a pairing
  // where they were the newcomer simply ends.
  const pairs = await Buddy.find({ endedAt: null, $or: [{ buddyId: me._id }, { newcomerId: me._id }] }).lean();
  if (pairs.length) {
    const { endPairing } = await import('@/lib/buddy');
    await Promise.all(pairs.map((p) => endPairing(p, 'replaced', { by: 'system' })));
  }

  // «المسيرة» names people: rebuild it on its next read, without them.
  const { markCommunityStale } = await import('@/lib/community');
  await markCommunityStale();

  const { recordAudit } = await import('@/lib/audit');
  await recordAudit({ id: me._id, name: me.name, kind: 'member' }, {
    action: 'member.leave', subjectId: me.subject || '',
    target: { kind: 'contributor', id: me._id, label: me.name },
    meta: { reason: choices.reason, remembered: choices.remembered, lead: !!lead },
  });

  const mail = () => sendLeaveMail({ me, lead, choices, token, returnUntil, now })
    .catch((e) => console.warn('[leave mail]', e.message));
  try { after(mail); } catch { await mail(); }

  return { name: me.name, firstName: firstName(me.name), returnDays: RETURN_DAYS, email: me.email };
}

async function sendLeaveMail({ me, lead, choices, token, returnUntil, now }) {
  const [{ sendEmail }, { emailOwners, sendNotice }] = await Promise.all([
    import('@/lib/email/emailService'),
    import('@/lib/email/notify'),
  ]);
  const [lessons, guided, coLead, nominee] = await Promise.all([
    Lesson.countDocuments({ $and: [ownLessons(me._id), { $or: [{ status: 'approved' }, { revising: true }] }] }),
    Buddy.countDocuments({ buddyId: me._id, endReason: 'first-lesson' }),
    lead ? Contributor.findOne({
      _id: { $ne: me._id }, status: 'approved', subject: me.subject,
      'lead.active': true, 'lead.subject': me.subject, ...REAL_PEOPLE,
    }).select('name email').lean() : null,
    choices.nomineeId ? Contributor.findById(choices.nomineeId).select('name subject').lean() : null,
  ]);

  await sendEmail({
    to: me.email,
    template: 'goodbye',
    data: {
      name: me.name, lessons, questions: me.stats?.questionsAdded || 0, guided,
      remembered: choices.remembered,
      certificateLink: me.certificateToken ? appUrl(`/certificate/${me.certificateToken}`) : null,
      returnLink: appUrl(`/return#token=${encodeURIComponent(token)}`),
      returnUntil: formatDate(returnUntil, 'full'),
      returnDays: RETURN_DAYS,
    },
  });

  const subject = subjectName(me.subject);
  const g = (m, f) => (me.gender === 'female' ? f : m);
  const owner = [
    `${g('غادر', 'غادرت')} ${me.name} نفير${subject ? ` · ${subject}` : ''}.`,
    `${g('كتب', 'كتبت')} ${lessons} ${lessons === 1 ? 'درساً معتمداً' : 'دروس معتمدة'}.`,
    choices.reason ? `السبب: ${LEAVE_REASONS[choices.reason]}.` : g('لم يذكر سبباً.', 'لم تذكر سبباً.'),
    choices.note ? `${g('كلمته', 'كلمتها')}: «${choices.note}»` : '',
    choices.remembered === 'friend' ? g('اختار أن يُذكر صديقاً بلا اسم.', 'اختارت أن تُذكر صديقة بلا اسم.') : '',
    lead && coLead ? `${g('كان قائد', 'كانت قائدة')} الفريق، وتسلّمه ${coLead.name}.` : '',
    lead && !coLead ? `${g('كان قائد', 'كانت قائدة')} الفريق، ولا قائد مساعد فيه: الفريق عندك حتى تعيّن قائداً.${nominee?.subject === me.subject ? ` ${g('رشّح', 'رشّحت')} ${nominee.name}.` : ''}` : '',
    lead && !coLead && choices.handoffNote ? `${g('كلمته', 'كلمتها')} لك: «${choices.handoffNote}»` : '',
    `يُعاد فتح ${g('حسابه إن عاد', 'حسابها إن عادت')} قبل ${formatDate(returnUntil, 'full')}، وبعدها تُحذف ${g('بياناته', 'بياناتها')} الشخصية.`,
  ].filter(Boolean).join('\n');
  await emailOwners(`${g('غادر', 'غادرت')} ${me.name} نفير${subject ? ` · ${subject}` : ''}`, owner);

  if (lead && coLead) {
    await sendNotice({
      to: coLead.email,
      name: coLead.name,
      subject: `أنت الآن من يقود فريق ${subject}`,
      message: [
        `${g('غادر', 'غادرت')} ${me.name} نفير، وأصبحت من يقود فريق ${subject}.`,
        `ما كان في ${g('صندوقه', 'صندوقها')} صار في صندوقك.`,
        choices.handoffNote ? `${g('كلمته', 'كلمتها')} لك: «${choices.handoffNote}»` : '',
        `صندوقك: ${appUrl('/editor/lead')}`,
      ].filter(Boolean).join('\n'),
    });
  }
}

/**
 * The goodbye email's link: within the window, back to 'approved' as they
 * were. The lead role is not restored (the owner reappoints, as today); a
 * draft someone claimed meanwhile stays with them. The token works once.
 */
export async function reopen(token, now = new Date()) {
  if (typeof token !== 'string' || !/^[a-f\d]{64}$/i.test(token)) throw new LeaveError('الرابط غير صالح', 400);
  await connectDB();
  const me = await Contributor.findOne({ 'left.returnTokenHash': hashToken(token) })
    .select('name email gender subject status left').lean();
  if (!me) throw new LeaveError('الرابط غير صالح أو استُعمل من قبل', 404);
  if (!canReturn(me, now)) throw new LeaveError('انتهت مهلة هذا الرابط', 410);

  const res = await Contributor.updateOne(
    { _id: me._id, status: 'left', 'left.returnUntil': { $gt: now } },
    { $set: { status: 'approved', left: null } },
  );
  if (!res.modifiedCount) throw new LeaveError('تغيّر الحساب للتو — حدّث الصفحة', 409);

  const { markCommunityStale } = await import('@/lib/community');
  await markCommunityStale();

  const { recordAudit } = await import('@/lib/audit');
  await recordAudit({ id: me._id, name: me.name, kind: 'member' }, {
    action: 'member.return', subjectId: me.subject || '',
    target: { kind: 'contributor', id: me._id, label: me.name },
    meta: { wasLeadOf: me.left?.leadOf || '' },
  });

  const subject = subjectName(me.subject);
  const notify = async () => {
    const { emailOwners } = await import('@/lib/email/notify');
    const g = (m, f) => (me.gender === 'female' ? f : m);
    await emailOwners(`${g('عاد', 'عادت')} ${me.name} إلى نفير`, [
      `${g('عاد', 'عادت')} ${me.name}${subject ? ` (${subject})` : ''} ${g('بعد أن غادر، وأُعيد فتح حسابه', 'بعد أن غادرت، وأُعيد فتح حسابها')} كما كان.`,
      me.left?.leadOf ? g('كان قائد الفريق: لم تُعَد قيادته تلقائياً، عيّنه من جديد إن أردت.', 'كانت قائدة الفريق: لم تُعَد قيادتها تلقائياً، عيّنها من جديد إن أردت.') : '',
    ].filter(Boolean).join('\n'));
  };
  try { after(() => notify().catch(() => {})); } catch { await notify().catch(() => {}); }

  return { name: me.name, firstName: firstName(me.name), subjectName: subject };
}

/**
 * Erases the personal data of everyone whose return window has passed. Run by
 * the daily cron. Returns how many were erased.
 */
export async function eraseLeft(now = new Date(), limit = 200) {
  await connectDB();
  const due = await Contributor.find({
    status: 'left', 'left.erasedAt': null, 'left.returnUntil': { $lte: now },
  }).select('_id left.remembered +avatarPath').limit(limit).lean();
  let n = 0;
  for (const c of due) {
    const update = erasure(c._id, now);
    // A friend with no name keeps no picture either (the privacy policy).
    const friend = c.left?.remembered === 'friend';
    if (friend) {
      update.$set.avatarUrl = null;
      update.$unset.avatarPath = 1;
    }
    const res = await Contributor.updateOne({ _id: c._id, status: 'left', 'left.erasedAt': null }, update);
    n += res.modifiedCount;
    if (friend && c.avatarPath && res.modifiedCount) {
      const { deleteFile, USERS_BUCKET } = await import('@/lib/supabase');
      await deleteFile(USERS_BUCKET, c.avatarPath).catch((e) => console.warn('[erase avatar]', e.message));
    }
  }
  return n;
}
