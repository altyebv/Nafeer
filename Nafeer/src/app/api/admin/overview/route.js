import { NextResponse }    from 'next/server';
import mongoose            from 'mongoose';
import { verifyAdminAuth } from '@/lib/adminAuth';
import { connectDB }       from '@/lib/db';
import { Contributor }     from '@/lib/models/Contributor';
import { ContributorActivity } from '@/lib/models/ContributorActivity';
import { Lesson }          from '@/lib/models/Lesson';
import { Section }         from '@/lib/models/Section';
import { Concept }         from '@/lib/models/Concept';
import { FeedItem }        from '@/lib/models/FeedItem';
import { Question }        from '@/lib/models/Question';
import { Subject }         from '@/lib/models/Subject';
import { SiteSettings }    from '@/lib/models/SiteSettings';
import { EmailLog }        from '@/lib/models/EmailLog';
import { REAL_PEOPLE } from '@/lib/SeedActor';
import { SUBJECTS_CATALOG } from '@/shared/curriculum';
import { dayKey, shiftKey } from '@/lib/activity';
import { pipelineStage }   from '@/lib/adminPipeline';
import { Buddy }           from '@/lib/models/Buddy';
import { Need }            from '@/lib/models/Need';
import { NEWCOMER_DAYS }   from '@/lib/buddy';
import { returnSignal, SIGNAL_DAYS } from '@/lib/returnSignal';
import { quietPeople, withReachOut } from '@/lib/quietPeople';
import { Notification } from '@/lib/models/Notification';
import { leadNeeds } from '@/lib/leadDigest';

const DAY_MS = 86_400_000;
/** A board request open longer than this shows on «الناس». */
const STALE_NEED_DAYS = 7;

// ─── GET /api/admin/overview ──────────────────────────────────────────────────
// Everything the overview screen shows, in one request (free tier: one round
// trip instead of the old three). Aggregates only — no documents are shipped.
//
//   decisions   what waits on the admin: review items, new answers, subjects
//               with nobody, catalog subjects missing from the database, and
//               teams whose lead left with no co-lead (docs/leaving.md)
//   subjects    per subject: lessons, lessons with content, people, last active
//   week        the last 7 Sudan days of contributor activity, per day
//   people      pipeline counts and how many were active this week
//   expired     applicants whose interview or acceptance link ran out before
//               they used it — each renewable from the overview
//   site/mail   landing counters and the email log totals
export async function GET() {
  const authErr = await verifyAdminAuth();
  if (authErr) return authErr;

  try {
    await connectDB();
    const weekStart = new Date(Date.now() - 8 * DAY_MS);

    const [
      lessonAgg, contentLessons, dbSubjects, contributors,
      reviewCounts, activity, site, mailSent, mailFailed,
      oldestReview, openPairs, approvedAuthors, staleNeeds,
      returnedLessons, pushOwners, needs,
    ] = await Promise.all([
      Lesson.aggregate([{ $group: { _id: { s: '$subjectId', st: '$status' }, n: { $sum: 1 } } }]),
      Section.aggregate([{ $group: { _id: { s: '$subjectId', l: '$lessonContentId' } } }, { $group: { _id: '$_id.s', n: { $sum: 1 } } }]),
      Subject.find({}, 'subjectId').lean(),
      Contributor.find(
        { ...REAL_PEOPLE },
        'name status subject onboarded interviewToken interviewExpiresAt onboardingExpiresAt interviewAnswers.submittedAt dynamicAnswersSubmittedAt stats.lastActiveAt createdAt onboardedAt gender lead.active lead.subject left.at left.leadOf left.nomineeId',
      ).select('+interviewToken').lean(),
      Promise.all([Lesson, Concept, FeedItem, Question].map((M) => M.countDocuments({ status: 'review' }))),
      ContributorActivity.find({ createdAt: { $gte: weekStart } }, 'contributorId createdAt').lean(),
      SiteSettings.findOne({}, 'visitCount supportCount').lean(),
      EmailLog.countDocuments({ status: 'sent' }),
      EmailLog.countDocuments({ status: 'failed' }),
      // «الناس»: how people are doing, not how the content is.
      Lesson.aggregate([
        { $match: { status: 'review' } },
        { $group: { _id: '$subjectId', at: { $min: '$reviewState.submittedAt' }, n: { $sum: 1 } } },
      ]),
      Buddy.find({ endedAt: null }).select('newcomerId').lean(),
      Lesson.aggregate([
        { $match: { $or: [{ status: 'approved' }, { revising: true }] } },
        { $group: { _id: { $ifNull: ['$ownerId', '$createdBy'] } } },
      ]),
      Need.find({ status: 'open', at: { $lt: new Date(Date.now() - STALE_NEED_DAYS * DAY_MS) } })
        .select('subjectId lessonTitle at').sort({ at: 1 }).limit(20).lean(),
      // Do people see their returns? (docs/notifications.md N3)
      Lesson.find({ 'reviewState.returnedAt': { $gte: new Date(Date.now() - SIGNAL_DAYS * DAY_MS) } })
        .select('ownerId createdBy reviewState.returnedAt reviewState.answeredAt').lean(),
      Contributor.find({ 'push.0': { $exists: true }, ...REAL_PEOPLE }, '_id').lean(),
      leadNeeds().catch((e) => { console.warn('[overview needs]', e.message); return null; }),
    ]);

    // ── Subjects ──────────────────────────────────────────────────────────────
    const lessons = {};
    for (const { _id, n } of lessonAgg) {
      const row = (lessons[_id.s] ??= { total: 0, draft: 0, review: 0, approved: 0, archived: 0 });
      row.total += n;
      row[_id.st] = (row[_id.st] || 0) + n;
    }
    const withContent = Object.fromEntries(contentLessons.map((r) => [r._id, r.n]));
    const seeded = new Set(dbSubjects.map((s) => s.subjectId));

    const approved = contributors.filter((c) => c.status === 'approved');
    const bySubject = {};
    for (const c of approved) {
      if (!c.subject) continue;
      const row = (bySubject[c.subject] ??= { people: 0, lastActiveAt: null });
      row.people += 1;
      const last = c.stats?.lastActiveAt;
      if (last && (!row.lastActiveAt || last > row.lastActiveAt)) row.lastActiveAt = last;
    }

    // A team whose lead left and that has no lead now: the owner holds it
    // until they appoint one. Clears itself on appointment.
    const ledNow = new Set(approved.filter((c) => c.lead?.active && c.lead.subject === c.subject).map((c) => c.subject));
    const nameOf = new Map(contributors.map((c) => [String(c._id), c.name]));
    const leaderless = [];
    for (const c of contributors
      .filter((x) => x.status === 'left' && x.left?.leadOf && !ledNow.has(x.left.leadOf))
      .sort((a, b) => new Date(b.left.at) - new Date(a.left.at))) {
      if (leaderless.some((t) => t.subjectId === c.left.leadOf)) continue;
      leaderless.push({
        subjectId: c.left.leadOf, leftName: c.name, leftFemale: c.gender === 'female', at: c.left.at,
        nominee: c.left.nomineeId ? nameOf.get(c.left.nomineeId) || null : null,
      });
    }

    const subjects = SUBJECTS_CATALOG.map((s) => ({
      id: s.id,
      nameAr: s.nameAr,
      track: s.track,
      seeded: seeded.has(s.id),
      lessons: lessons[s.id] || { total: 0, draft: 0, review: 0, approved: 0, archived: 0 },
      withContent: withContent[s.id] || 0,
      people: bySubject[s.id]?.people || 0,
      lastActiveAt: bySubject[s.id]?.lastActiveAt || null,
    }));

    // ── People ────────────────────────────────────────────────────────────────
    const pipeline = { new: 0, invited: 0, answered: 0, onboarding: 0, approved: 0, rejected: 0, pool: 0, left: 0 };
    for (const c of contributors) pipeline[pipelineStage(c)] += 1;

    // Links that ran out unused: the interview (still invited) or the
    // acceptance (approved, not onboarded). Oldest first.
    const now = new Date();
    const expired = contributors.flatMap((c) => {
      const stage = pipelineStage(c);
      const at = stage === 'invited' ? c.interviewExpiresAt : stage === 'onboarding' ? c.onboardingExpiresAt : null;
      if (!at || new Date(at) > now) return [];
      return [{ id: String(c._id), name: c.name, kind: stage === 'invited' ? 'interview' : 'onboarding', expiredAt: at }];
    }).sort((a, b) => new Date(a.expiredAt) - new Date(b.expiredAt));

    // ── Week ──────────────────────────────────────────────────────────────────
    const today = dayKey(new Date());
    const keys = Array.from({ length: 7 }, (_, i) => shiftKey(today, i - 6));
    const perDay = Object.fromEntries(keys.map((k) => [k, 0]));
    const activeIds = new Set();
    for (const a of activity) {
      const k = dayKey(a.createdAt);
      if (k in perDay) { perDay[k] += 1; activeIds.add(String(a.contributorId)); }
    }
    const realIds = new Set(approved.map((c) => String(c._id)));

    const totals = subjects.reduce((t, s) => ({
      lessons:     t.lessons + s.lessons.total,
      withContent: t.withContent + s.withContent,
      review:      t.review + (s.lessons.review || 0),
      approved:    t.approved + (s.lessons.approved || 0),
    }), { lessons: 0, withContent: 0, review: 0, approved: 0 });

    // Who went quiet, and whether their lead already wrote to them: one read of
    // the inbox rows, and only when someone is quiet.
    let quiet = quietPeople(approved);
    if (quiet.length) {
      const sent = await Notification.aggregate([
        { $match: { to: { $in: quiet.map((p) => new mongoose.Types.ObjectId(p.id)) }, kind: { $in: ['welcome', 'checkin'] } } },
        { $sort: { at: -1 } },
        { $group: { _id: '$to', kind: { $first: '$kind' }, actorName: { $first: '$actorName' }, at: { $first: '$at' } } },
      ]).catch(() => []);
      quiet = withReachOut(quiet, sent);
    }

    return NextResponse.json({
      ok: true,
      data: {
        decisions: {
          review:    reviewCounts.reduce((a, b) => a + b, 0),
          answered:  pipeline.answered,
          newRequests: pipeline.new,
          expired:   expired.length,
          nobody:    subjects.filter((s) => s.seeded && !s.people).map((s) => s.id),
          unseeded:  subjects.filter((s) => !s.seeded).map((s) => s.id),
          leaderless,
          // What only the founder settles about the teams, as the nightly
          // digest lists it (lib/leadDigest.js leadNeeds).
          teams: needs && {
            uncovered: needs.review.reduce((a, r) => a + r.count, 0),
            uncoveredIn: needs.review.map((r) => r.subjectId),
            appeals: needs.appeals, requests: needs.requests, escalated: needs.escalated, silent: needs.silent,
          },
        },
        totals,
        subjects,
        week: {
          days: keys.map((k) => ({ key: k, n: perDay[k] })),
          total: Object.values(perDay).reduce((a, b) => a + b, 0),
          activePeople: [...activeIds].filter((id) => realIds.has(id)).length,
        },
        people: { pipeline, approved: approved.length },
        expired,
        // Working contributors who have gone quiet (lib/quietPeople.js): the
        // overview's nudge list (UX queue 5), with what their lead already sent.
        quiet,
        care: careOf({ approved, oldestReview, openPairs, approvedAuthors, staleNeeds }),
        site: { visits: site?.visitCount ?? 0, support: site?.supportCount ?? 0 },
        mail: { sent: mailSent, failed: mailFailed },
        returns: returnSignal(returnedLessons, pushOwners.map((c) => c._id)),
      },
    });
  } catch (e) {
    console.error('[GET /api/admin/overview]', e);
    return NextResponse.json({ ok: false, error: 'خطأ في الخادم' }, { status: 500 });
  }
}

// «الناس» (docs/together.md): the oldest review wait per subject, newcomers
// nobody is guiding, and board requests nobody has taken. The founder is the
// backstop when a lead is slow or a newcomer slips through.
function careOf({ approved, oldestReview, openPairs, approvedAuthors, staleNeeds }) {
  const now = Date.now();
  const paired = new Set(openPairs.map((p) => String(p.newcomerId)));
  const hasApproved = new Set(approvedAuthors.map((a) => String(a._id)));
  const newcomers = approved
    .filter((c) => c.onboarded && c.subject && !(c.lead?.active && c.lead.subject === c.subject)
      && now - new Date(c.createdAt) < NEWCOMER_DAYS * DAY_MS
      && !hasApproved.has(String(c._id)) && !paired.has(String(c._id)))
    .map((c) => ({ id: String(c._id), name: c.name, subject: c.subject, joinedAt: c.createdAt }));
  return {
    reviews: oldestReview
      .filter((r) => r.at)
      .map((r) => ({ subject: r._id, n: r.n, oldestAt: r.at }))
      .sort((a, b) => new Date(a.oldestAt) - new Date(b.oldestAt)),
    newcomers,
    needs: staleNeeds.map((n) => ({ id: String(n._id), subject: n.subjectId, lessonTitle: n.lessonTitle || '', at: n.at })),
  };
}
