import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { newToken, onboardingLink, ONBOARDING_DAYS, ONBOARDING_PERIOD } from '@/lib/applicationLinks';
import { startOnboardingClock } from '@/lib/linkClock';
import { sendEmail } from '@/lib/email/emailService';
import { SUBJECT_IDS } from '@/shared/curriculum';
import { SKILL_LABEL, cleanSkills } from '@/shared/skills';

// ─── A direct invitation ──────────────────────────────────────────────────────
// No application, no interview: the person is approved now and gets an
// onboarding link by email. The owner invites to a subject, to skills, or
// both; a lead invites a specialist (skills, no subject — docs/together.md
// C4), since their own subject's members come through recruiting.

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class InviteError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Checks and cleans an invitation; throws InviteError on bad input. */
export function cleanInvite(body, { allowSubject = true } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InviteError('Invalid request body');
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
  const subject = allowSubject && typeof body.subject === 'string' ? body.subject.trim() : '';
  const skills = cleanSkills(body.skills);
  const emailSubject = body.emailSubject === undefined ? '' : body.emailSubject;
  const emailBody = body.emailBody === undefined ? '' : body.emailBody;

  if (!name || !email) throw new InviteError('الاسم والبريد مطلوبان');
  if (!EMAIL_RE.test(email)) throw new InviteError('البريد غير صحيح');
  if (body.subject !== undefined && typeof body.subject !== 'string') throw new InviteError('Invalid subject');
  if (subject && !SUBJECT_IDS.includes(subject)) throw new InviteError('Invalid subject');
  if (!allowSubject && !skills.length) throw new InviteError('اختر مهارة واحدة على الأقل');
  if (typeof emailSubject !== 'string' || typeof emailBody !== 'string') throw new InviteError('Invalid email customization');
  if (emailSubject.trim().length > 160 || emailBody.trim().length > 5000) throw new InviteError('Email subject or body is too long');
  return { name, email, subject, skills, emailSubject: emailSubject.trim(), emailBody: emailBody.trim() };
}

/**
 * Creates the approved contributor and emails the onboarding link.
 * Returns { contributor, link, email }.
 */
export async function inviteContributor({ name, email, subject = '', skills = [], emailSubject = '', emailBody = '', invitedBy = '' }) {
  await connectDB();
  if (await Contributor.exists({ email })) throw new InviteError('هذا البريد مسجّل من قبل', 409);

  const token = newToken();
  let contributor;
  try {
    contributor = await Contributor.create({
      name, email, subject, skills,
      status: 'approved',
      onboarded: false,
      onboardingToken: token,
      onboardingExpiresAt: new Date(Date.now() + ONBOARDING_DAYS * DAY_MS),
    });
  } catch (error) {
    if (error.code === 11000) throw new InviteError('هذا البريد مسجّل من قبل', 409);
    throw error;
  }

  const link = onboardingLink(token);
  let emailResult;
  try {
    const result = await sendEmail({
      to: email,
      template: 'onboarding_invite',
      data: {
        name, link, expiresIn: ONBOARDING_PERIOD, isDirectInvite: true, body: emailBody || undefined, invitedBy: invitedBy || undefined,
        // Named in a specialist's invite: «برمجة، رسم وتصميم».
        skills: !subject && skills.length ? skills.map((s) => SKILL_LABEL[s] || s).join('، ') : undefined,
      },
      subject: emailSubject || undefined,
    });
    emailResult = { ok: result.ok, to: email, error: result.error || null };
    await startOnboardingClock(contributor._id, result);
  } catch (error) {
    console.error('[inviteContributor] Email delivery failed', error);
    emailResult = { ok: false, to: email, error: 'Email delivery failed' };
  }
  return { contributor, link, email: emailResult };
}
