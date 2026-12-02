// ─── applicationLinks.js ──────────────────────────────────────────────────────
// The links an applicant receives, in one place. All three are random tokens
// stored on the Contributor (select:false) — the link is the credential.
//
//   status      /join/status?token=…   lives until the application ends; shows
//                                       where it stands and the next link
//   interview   /interview?token=…     issued at submit, 3 days
//   onboarding  /onboard?token=…       issued on approval, 3 days from delivery

import { randomBytes } from 'crypto';
import { appUrl } from '@/lib/appUrl';
import { interviewSnapshot } from '@/lib/interview';

const DAY_MS = 86_400_000;
// The windows live in lib/applicationWindows.js (the dashboard reads them too).
export { INTERVIEW_DAYS, INTERVIEW_PERIOD, ONBOARDING_DAYS, ONBOARDING_PERIOD } from '@/lib/applicationWindows';
import { INTERVIEW_DAYS } from '@/lib/applicationWindows';

export const newToken = () => randomBytes(32).toString('hex');

export const statusLink     = (token) => appUrl(`/join/status?token=${token}`);
export const interviewLink  = (token) => appUrl(`/interview?token=${token}`);
export const onboardingLink = (token) => appUrl(`/onboard?token=${token}`);
// The «أصدقاء بشير» invite in the rejection mail: the status page's opt-in card.
export const friendsLink    = (token) => `${statusLink(token)}#friends`;
// The talent pool invite: both choices (pool, friends) on the status page.
export const optionsLink    = (token) => `${statusLink(token)}#options`;

/**
 * Give a contributor a fresh interview token; returns it. Caller saves.
 * With the role, the questions are snapshotted now (lib/interview.js), so
 * later edits to the role never change this interview.
 */
export function issueInterview(contributor, role = null) {
  const token = newToken();
  contributor.interviewToken = token;
  contributor.interviewExpiresAt = new Date(Date.now() + INTERVIEW_DAYS * DAY_MS);
  if (role) contributor.interviewSnapshot = interviewSnapshot(role, contributor.subjectsOfInterest);
  return token;
}
