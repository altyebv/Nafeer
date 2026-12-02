import { NextResponse, after } from 'next/server';
import { connectDB }   from '@/lib/db';
import { rateLimit }   from '@/lib/rateLimit';
import { Contributor } from '@/lib/models/Contributor';
import { ContributorRole } from '@/lib/models/ContributorRole';
import { sendEmail }   from '@/lib/email/emailService';
import { pipelineStage } from '@/lib/adminPipeline';
import { applyDueDecisions } from '@/lib/applicants';
import { statusLink } from '@/lib/applicationLinks';

// ─── GET /api/contributors/status?token=… ─────────────────────────────────────
// The applicant's own view of their application (/join/status). The token is
// the credential, as with the interview and onboarding links. Returns where
// the application stands and, when there is one, the link for the next step.
export async function GET(request) {
  const token = new URL(request.url).searchParams.get('token');
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return NextResponse.json({ ok: false, error: 'رابط غير صالح' }, { status: 400 });
  }

  await connectDB();
  const read = () => Contributor.findOne({ statusToken: token })
    .select('+statusToken +interviewToken +onboardingToken')
    .lean();
  let c = await read();
  if (!c) return NextResponse.json({ ok: false, error: 'لم نجد طلباً بهذا الرابط' }, { status: 404 });

  // A lead's decision on this application whose undo window has passed takes
  // effect now, so the applicant sees it (lib/applicants.js).
  if (c.pendingDecision?.decideAt && new Date(c.pendingDecision.decideAt) <= new Date()) {
    await applyDueDecisions();
    c = await read();
  }

  const role = c.roleId ? await ContributorRole.findById(c.roleId, 'name').lean() : null;
  const stage = pipelineStage(c);
  const interviewOpen = stage === 'invited' && c.interviewToken
    && (!c.interviewExpiresAt || new Date(c.interviewExpiresAt) > new Date());
  const onboardingOpen = stage === 'onboarding' && c.onboardingToken
    && (!c.onboardingExpiresAt || new Date(c.onboardingExpiresAt) > new Date());

  return NextResponse.json({
    ok: true,
    data: {
      name: c.name,
      roleName: role?.name || null,
      subjects: c.subjectsOfInterest || [],
      submittedAt: c.createdAt,
      answeredAt: c.dynamicAnswersSubmittedAt || c.interviewAnswers?.submittedAt || null,
      decidedAt: c.status !== 'pending' ? c.updatedAt : null,
      stage,
      interviewExpiresAt: c.interviewExpiresAt || null,
      // The next link, only while it is the next step.
      interviewToken: interviewOpen ? c.interviewToken : null,
      interviewExpired: stage === 'invited' && !interviewOpen,
      onboardingToken: onboardingOpen ? c.onboardingToken : null,
      onboardingExpired: stage === 'onboarding' && !onboardingOpen,
      onboardingExpiresAt: stage === 'onboarding' ? c.onboardingExpiresAt || null : null,
      // Friends of Basheer: offered to rejected applicants (the rejection mail links here).
      friendSince: c.friendSince || null,
      // Talent pool: only whether they were invited and whether they joined —
      // the admin's note and tags stay internal.
      poolInvited: !!c.talentPool?.invitedAt,
      poolJoinedAt: c.talentPool?.joinedAt || null,
    },
  });
}

// ─── POST /api/contributors/status ────────────────────────────────────────────
// Body: { email } — re-send the status link to that address. Always answers
// the same, so the form cannot tell anyone whether an address applied.
export async function POST(request) {
  const limited = await rateLimit(request, 'statusResend');
  if (limited) return limited;

  let email = '';
  try { email = String((await request.json()).email || '').trim().toLowerCase().slice(0, 120); } catch { /* empty */ }
  const done = NextResponse.json({ ok: true });
  if (!email) return done;

  await connectDB();
  const c = await Contributor.findOne({ email, onboarded: { $ne: true } })
    .select('+statusToken name gender email');
  if (!c) return done;

  // Applications made before status links existed get one now.
  if (!c.statusToken) {
    const { newToken } = await import('@/lib/applicationLinks');
    c.statusToken = newToken();
    await c.save();
  }
  // Just the link: the status page itself shows whatever step is next.
  after(() => sendEmail({
    to: c.email,
    template: 'application_received',
    data: { name: c.name.slice(0, 60), gender: c.gender, statusLink: statusLink(c.statusToken), isResend: true },
  }));
  return done;
}

// ─── PATCH /api/contributors/status ───────────────────────────────────────────
// Body: { token, friend?: boolean, pool?: boolean } — a rejected applicant's
// own choices, each independent:
//   friend  «أصدقاء بشير»: consent to their name being listed publicly
//   pool    «مجموعة المواهب»: consent to being kept on file and contacted;
//           only for someone the owner invited to it
export async function PATCH(request) {
  let body = {};
  try { body = await request.json(); } catch { /* empty */ }
  const { token, friend, pool } = body;
  const choice = (v) => v === undefined || typeof v === 'boolean';
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)
    || !choice(friend) || !choice(pool) || (friend === undefined && pool === undefined)) {
    return NextResponse.json({ ok: false, error: 'طلب غير صالح' }, { status: 400 });
  }

  const now = new Date();
  const filter = { statusToken: token, status: 'rejected' };
  const $set = {};
  if (friend !== undefined) $set.friendSince = friend ? now : null;
  if (pool !== undefined) {
    filter['talentPool.invitedAt'] = { $ne: null };
    $set['talentPool.joinedAt'] = pool ? now : null;
  }

  await connectDB();
  const c = await Contributor.findOneAndUpdate(filter, { $set }, { new: true, projection: { friendSince: 1, talentPool: 1 } }).lean();
  if (!c) return NextResponse.json({ ok: false, error: 'لم نجد طلباً بهذا الرابط' }, { status: 404 });
  return NextResponse.json({ ok: true, data: { friendSince: c.friendSince || null, poolJoinedAt: c.talentPool?.joinedAt || null } });
}
