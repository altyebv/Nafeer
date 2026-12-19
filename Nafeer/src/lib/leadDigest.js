import { connectDB }   from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { Lesson }      from '@/lib/models/Lesson';
import { Release }     from '@/lib/models/Release';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { sendNotice }  from '@/lib/email/notify';
import { appUrl }      from '@/lib/appUrl';
import { arCount }     from '@/lib/format';
import { normaliseLead, isLeadAvailable } from '@/lib/leads';
import { Appeal }      from '@/lib/models/Appeal';
import { APPEAL_LEAD_DAYS } from '@/lib/appeals';
import { uncoveredReviews } from '@/lib/digest';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';

// ─── The lead's daily digest (docs/team-leads.md L5) ──────────────────────────
// At most one email a day per lead, from the daily cron, and only when
// something is waiting for them: lessons to review, answered applicants with
// no decision, a release on hold. Nothing waiting, nothing sent. A lead in
// away mode gets nothing. Everything else lives in the editor's inbox.

const lessons    = (n) => arCount(n, { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درساً' });
// The verb agrees with the count: «متقدم واحد أجاب»، «متقدمان أجابا»، «3 متقدمين أجابوا».
const applicantsLine = (n) => (n === 1 ? 'متقدم واحد أجاب عن المقابلة ولم يُقرَّر فيه بعد.'
  : n === 2 ? 'متقدمان أجابا عن المقابلة ولم يُقرَّر فيهما بعد.'
  : `${arCount(n, { one: 'متقدم واحد', two: 'متقدمان', few: 'متقدمين', many: 'متقدماً' })} أجابوا عن المقابلة ولم يُقرَّر فيهم بعد.`);
const days = (n) => arCount(n, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوماً' });
const DAY_MS = 86_400_000;
/** From two days on, the digest says how long the oldest lesson has waited. */
export const WAIT_SHOWN_DAYS = 2;

/** The email for one lead, or null when nothing waits. Pure. */
export function buildLeadDigest({ subjectId, review = 0, oldestAt = null, applicants: waiting = 0, heldRelease = null, now = new Date() }) {
  const lines = [];
  const waited = oldestAt ? Math.floor((now - new Date(oldestAt)) / DAY_MS) : 0;
  if (review) lines.push(`• ${lessons(review)} بانتظار مراجعتك${waited >= WAIT_SHOWN_DAYS ? `، ${review > 1 ? 'أقدمها' : 'أُرسل'} منذ ${days(waited)}` : ''}.`);
  if (waiting) lines.push(`• ${applicantsLine(waiting)}`);
  if (heldRelease) lines.push('• إصدار المادة محجوز وسيُنشر قريباً.');
  if (!lines.length) return null;
  const subject = SUBJECTS_BY_ID[subjectId]?.nameAr || subjectId;
  return {
    subject: `${subject}: ما ينتظرك اليوم`,
    // The notice template already greets by name (lib/email/notify.js).
    message: [`في ${subject}:`, ...lines, '', `صندوقك: ${appUrl('/editor/lead')}`].join('\n'),
  };
}

/** Sends today's digests. Returns how many went out. */
export async function sendLeadDigests(now = new Date()) {
  await connectDB();
  const leads = (await Contributor.find({ 'lead.active': true, status: 'approved', ...REAL_PEOPLE })
    .select('name email subject lead').lean())
    .map((c) => ({ ...c, lead: normaliseLead(c.lead, c.subject) }))
    .filter((c) => c.lead && !(c.lead.awayUntil && new Date(c.lead.awayUntil) > now));
  if (!leads.length) return 0;

  // Per subject, not per lead: co-leads share the counts.
  const subjects = [...new Set(leads.map((l) => l.subject))];
  const perSubject = Object.fromEntries(await Promise.all(subjects.map(async (s) => {
    const [review, oldest, waiting, held] = await Promise.all([
      Lesson.countDocuments({ subjectId: s, status: 'review' }),
      Lesson.findOne({ subjectId: s, status: 'review' }).sort({ 'reviewState.submittedAt': 1 }).select('reviewState.submittedAt').lean(),
      Contributor.countDocuments({
        status: 'pending', 'subjectsOfInterest.0': s,
        $or: [{ dynamicAnswersSubmittedAt: { $ne: null } }, { 'interviewAnswers.submittedAt': { $ne: null } }],
        pendingDecision: null,
      }),
      Release.exists({ subjectId: s, status: 'held' }),
    ]);
    return [s, { review, oldestAt: oldest?.reviewState?.submittedAt || null, waiting, held: !!held }];
  })));

  let sent = 0;
  for (const l of leads) {
    const p = perSubject[l.subject];
    const digest = buildLeadDigest({
      name: l.name, subjectId: l.subject,
      review: l.lead.canReview ? p.review : 0, oldestAt: p.oldestAt, now,
      applicants: l.lead.canDecideApplicants ? p.waiting : 0,
      heldRelease: l.lead.canPublish && p.held,
    });
    if (!digest) continue;
    const r = await sendNotice({ to: l.email, name: l.name, ...digest });
    if (r.ok) sent++;
  }
  return sent;
}

/**
 * What only the founder can settle about the teams — «يحتاجك» (walk
 * 2026-12-18). The one list the nightly digest and the overview both show, so
 * the founder can look there and nowhere else:
 *   review     lessons in review no lead can review now ([{ subjectId, count, own? }])
 *   appeals    members' open appeals; requests: leads' open requests
 *   escalated  lessons with a comment a lead raised, not yet settled
 *   silent     leads quiet LEAD_INACTIVE_DAYS without away mode ([{ name, subjectId, days }])
 *   led        subjects with a lead available (for the applications count)
 * Four reads.
 */
export async function leadNeeds(now = new Date()) {
  await connectDB();
  const all = await Contributor.find({ 'lead.active': true, status: 'approved', ...REAL_PEOPLE })
    .select('name subject lead stats.lastActiveAt').lean();
  // Available as review requests see it: not away, and not silent for
  // LEAD_INACTIVE_DAYS. A lead who went quiet without saying so would
  // otherwise hide the subject's lessons from everyone.
  const leads = all
    .filter((c) => isLeadAvailable(c, now))
    .map((c) => ({ id: String(c._id), lead: normaliseLead(c.lead, c.subject) }))
    .filter((l) => l.lead);
  const led = [...new Set(leads.map((l) => l.lead.subject))];
  const reviewers = {};
  const covers = {};
  for (const l of leads) {
    if (!l.lead.canReview) continue;
    (reviewers[l.lead.subject] ??= []).push(l.id);
    for (const s of l.lead.covers) (covers[s] ??= []).push(l.id);
  }
  const silent = all
    .filter((c) => normaliseLead(c.lead, c.subject) && !isLeadAvailable(c, now)
      && !(c.lead.awayUntil && new Date(c.lead.awayUntil) > now))
    .map((c) => ({
      name: c.name || '', subjectId: c.subject,
      days: c.stats?.lastActiveAt ? Math.floor((now - new Date(c.stats.lastActiveAt)) / 86_400_000) : null,
    }));

  const [review, appeals, escalated] = await Promise.all([
    // Every subject: a lead's own lesson needs another lead (four eyes).
    Lesson.aggregate([
      { $match: { status: 'review' } },
      { $group: { _id: { s: '$subjectId', o: { $ifNull: ['$ownerId', '$createdBy'] } }, count: { $sum: 1 } } },
    ]),
    // An appeal with the other lead (co-lead first) is the founder's only once
    // it has waited APPEAL_LEAD_DAYS.
    Appeal.aggregate([
      { $match: { status: 'open', $or: [{ deciderId: { $in: ['', null] } }, { createdAt: { $lt: new Date(now - APPEAL_LEAD_DAYS * 86_400_000) } }] } },
      { $group: { _id: { $eq: ['$kind', 'request'] }, n: { $sum: 1 } } },
    ]),
    Lesson.countDocuments({ notes: { $elemMatch: { 'escalated.at': { $ne: null }, 'escalated.settledAt': null, state: 'open' } } }),
  ]);
  const waiting = review.map((r) => ({ subjectId: r._id.s, owner: r._id.o, count: r.count }));
  return {
    led,
    review: uncoveredReviews(reviewers, waiting, covers),
    appeals: appeals.find((a) => a._id === false)?.n || 0,
    requests: appeals.find((a) => a._id === true)?.n || 0,
    escalated,
    silent,
  };
}

/**
 * What waits for the owner (lib/digest.js buildOwnerWaiting): applications not
 * yet reviewed, answered interviews, and the teams' «يحتاجك» (leadNeeds).
 * A handful of counts, once a day.
 */
export async function ownerWaiting(now = new Date()) {
  const { led, ...needs } = await leadNeeds(now);
  const unanswered = {
    status: 'pending', ...REAL_PEOPLE,
    dynamicAnswersSubmittedAt: null, 'interviewAnswers.submittedAt': null,
  };
  const [toReview, fresh, answered] = await Promise.all([
    Contributor.countDocuments({ ...unanswered, interviewToken: null }),
    Contributor.countDocuments({ ...unanswered, interviewToken: null, createdAt: { $gte: new Date(now - 86_400_000) } }),
    Contributor.countDocuments({
      status: 'pending', ...REAL_PEOPLE, pendingDecision: null,
      $or: [{ dynamicAnswersSubmittedAt: { $ne: null } }, { 'interviewAnswers.submittedAt': { $ne: null } }],
      'subjectsOfInterest.0': { $nin: led },
    }),
  ]);
  return { toReview, fresh, answered, ...needs };
}
