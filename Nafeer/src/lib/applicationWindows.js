// ─── applicationWindows.js ────────────────────────────────────────────────────
// How long an applicant's links stay open, in one place the server and the
// dashboard both import (lib/applicationLinks.js needs Node's crypto, so the
// browser can't). The period text is what the emails and dashboard show.

export const INTERVIEW_DAYS    = 3;
export const INTERVIEW_PERIOD  = '3 أيام (72 ساعة)';
export const ONBOARDING_DAYS   = 3;
export const ONBOARDING_PERIOD = '3 أيام';

// The interview reminder goes out this long after the invite was delivered.
export const INTERVIEW_REMINDER_HOURS = 48;
