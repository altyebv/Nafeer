// ─── linkClock.js ─────────────────────────────────────────────────────────────
// An applicant's link windows count from delivery, not from when we pressed
// send. The interview link:
//
//   started    the email carrying the link was accepted by Resend. The window
//              provisionally runs from now, and a reminder is scheduled at
//              Resend for INTERVIEW_REMINDER_HOURS in.
//   delivered  Resend's webhook says it landed. The window is reset to run
//              from that moment and the reminder is moved to match.
//   stopped    they answered, the link was renewed, or the application was
//              decided — the reminder is cancelled.
//
// The onboarding link (the acceptance) works the same way, without a reminder.
//
// Without the webhook (or on the dev database) the send time stands, so a
// window is never shorter than its length from when we sent it.

import { connectDB }    from '@/lib/db';
import { Contributor }  from '@/lib/models/Contributor';
import { sendEmail, cancelScheduledEmail, rescheduleEmail, providerIdOf } from '@/lib/email/emailService';
import { INTERVIEW_DAYS, INTERVIEW_REMINDER_HOURS, ONBOARDING_DAYS } from '@/lib/applicationWindows';

const HOUR_MS = 3_600_000;
const DAY_MS  = 24 * HOUR_MS;

/**
 * After the email with the interview link was handed to Resend. `contributor`
 * needs _id, name, email, gender; `link` is the interview link it carried.
 * Cancels any earlier reminder first — even when this send failed, since an
 * earlier reminder carries a link that no longer works. Never throws.
 */
export async function startInterviewClock(contributor, sent, link, now = new Date()) {
  await stopInterviewReminder(contributor._id);
  if (!sent?.ok) return;
  try {
    await connectDB();
    const reminder = await sendEmail({
      to: contributor.email,
      template: 'interview_reminder',
      data: { name: contributor.name, gender: contributor.gender, link },
      scheduledAt: new Date(now.getTime() + INTERVIEW_REMINDER_HOURS * HOUR_MS),
    });
    await Contributor.updateOne({ _id: contributor._id }, {
      $set: {
        interviewEmailId: providerIdOf(sent),
        interviewDeliveredAt: null,
        interviewExpiresAt: new Date(now.getTime() + INTERVIEW_DAYS * DAY_MS),
        interviewReminderId: providerIdOf(reminder),
      },
    });
  } catch (e) {
    console.warn('[interview clock] start failed:', e.message);
  }
}

/**
 * Resend's webhook: an email was delivered at `at`. If it carried someone's
 * interview link (and they haven't answered), their window restarts from `at`.
 */
export async function interviewDelivered(emailId, at = new Date()) {
  if (!emailId) return;
  await connectDB();
  const c = await Contributor.findOneAndUpdate(
    { interviewEmailId: emailId, interviewDeliveredAt: null, status: 'pending', dynamicAnswersSubmittedAt: null, 'interviewAnswers.submittedAt': null },
    { $set: { interviewDeliveredAt: at, interviewExpiresAt: new Date(at.getTime() + INTERVIEW_DAYS * DAY_MS) } },
    { new: true, projection: { interviewReminderId: 1 } },
  ).lean();
  if (c?.interviewReminderId) {
    const moved = await rescheduleEmail(c.interviewReminderId, new Date(at.getTime() + INTERVIEW_REMINDER_HOURS * HOUR_MS));
    if (!moved.ok) console.warn('[interview clock] reminder not moved:', moved.error);
  }
}

/** They answered, the link was renewed, or the application was decided. Never throws. */
export async function stopInterviewReminder(contributorId) {
  try {
    await connectDB();
    const c = await Contributor.findOneAndUpdate(
      { _id: contributorId, interviewReminderId: { $ne: null } },
      { $set: { interviewReminderId: null } },
      { projection: { interviewReminderId: 1 } },
    ).lean();
    if (c?.interviewReminderId) {
      const r = await cancelScheduledEmail(c.interviewReminderId);
      if (!r.ok) console.warn('[interview clock] reminder not cancelled:', r.error);
    }
  } catch (e) {
    console.warn('[interview clock] stop failed:', e.message);
  }
}

/**
 * After the acceptance email with the onboarding link was handed to Resend:
 * the window provisionally runs from now. Never throws.
 */
export async function startOnboardingClock(contributorId, sent, now = new Date()) {
  if (!sent?.ok) return;
  try {
    await connectDB();
    await Contributor.updateOne({ _id: contributorId }, {
      $set: {
        onboardingEmailId: providerIdOf(sent),
        onboardingDeliveredAt: null,
        onboardingExpiresAt: new Date(now.getTime() + ONBOARDING_DAYS * DAY_MS),
      },
    });
  } catch (e) {
    console.warn('[link clock] onboarding start failed:', e.message);
  }
}

/** Resend's webhook: if this email carried someone's onboarding link, their window restarts from `at`. */
export async function onboardingDelivered(emailId, at = new Date()) {
  if (!emailId) return;
  await connectDB();
  await Contributor.updateOne(
    { onboardingEmailId: emailId, onboardingDeliveredAt: null, onboarded: { $ne: true } },
    { $set: { onboardingDeliveredAt: at, onboardingExpiresAt: new Date(at.getTime() + ONBOARDING_DAYS * DAY_MS) } },
  );
}

/** Resend's webhook, for any delivered email: starts whichever window it carried. */
export async function linkDelivered(emailId, at = new Date()) {
  await interviewDelivered(emailId, at);
  await onboardingDelivered(emailId, at);
}
