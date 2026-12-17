import { connectDB }   from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { Lesson }      from '@/lib/models/Lesson';
import { Release }     from '@/lib/models/Release';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { sendNotice }  from '@/lib/email/notify';
import { appUrl }      from '@/lib/appUrl';
import { arCount }     from '@/lib/format';
import { normaliseLead } from '@/lib/leads';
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
 * What waits for the owner (lib/digest.js buildOwnerWaiting): applications not
 * yet reviewed, answered interviews and lessons in review where no lead is
 * active. A handful of counts, once a day.
 */
export async function ownerWaiting(now = new Date()) {
  await connectDB();
  const leads = (await Contributor.find({ 'lead.active': true, status: 'approved', ...REAL_PEOPLE })
    .select('subject lead').lean())
    .map((c) => normaliseLead(c.lead, c.subject))
    .filter((l) => l && !(l.awayUntil && new Date(l.awayUntil) > now));
  const led = [...new Set(leads.map((l) => l.subject))];
  const unanswered = {
    status: 'pending', ...REAL_PEOPLE,
    dynamicAnswersSubmittedAt: null, 'interviewAnswers.submittedAt': null,
  };
  const [toReview, fresh, answered, review] = await Promise.all([
    Contributor.countDocuments({ ...unanswered, interviewToken: null }),
    Contributor.countDocuments({ ...unanswered, interviewToken: null, createdAt: { $gte: new Date(now - 86_400_000) } }),
    Contributor.countDocuments({
      status: 'pending', ...REAL_PEOPLE, pendingDecision: null,
      $or: [{ dynamicAnswersSubmittedAt: { $ne: null } }, { 'interviewAnswers.submittedAt': { $ne: null } }],
      'subjectsOfInterest.0': { $nin: led },
    }),
    Lesson.aggregate([
      { $match: { status: 'review', subjectId: { $nin: led } } },
      { $group: { _id: '$subjectId', count: { $sum: 1 } } },
    ]),
  ]);
  return { toReview, fresh, answered, review: review.map((r) => ({ subjectId: r._id, count: r.count })) };
}
