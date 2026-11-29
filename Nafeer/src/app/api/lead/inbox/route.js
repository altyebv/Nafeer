import { after } from 'next/server';
import { requireLeadOfOwnSubject, ok, err } from '@/lib/api/guard';
import { getLeadInbox } from '@/lib/api/leadInbox';
import { countAwaitingDecision } from '@/lib/applicants';
import { leadCan } from '@/lib/leads';
import { applyDueReleases } from '@/lib/releases';

// ─── GET /api/lead/inbox ──────────────────────────────────────────────────────
// The lead's inbox for their own subject (lib/api/leadInbox.js). The owner may
// open any subject's with ?subjectId=.
export async function GET(request) {
  try {
    const subjectParam = new URL(request.url).searchParams.get('subjectId');
    const { user, subjectId } = await requireLeadOfOwnSubject('canReview', subjectParam);
    // A held release whose time has come goes live after this response (lib/releases.js).
    after(() => applyDueReleases().catch((e) => console.warn('[release sweep]', e.message)));
    // Applicants waiting on a decision ride along for leads who make them, so
    // the dashboard's team card can say so without a request of its own.
    const [inbox, applicants] = await Promise.all([
      getLeadInbox(subjectId, user.role === 'admin' ? null : user.id),
      // Extra, not essential: a failed count hides the line, never the inbox.
      leadCan(user, 'canDecideApplicants', subjectId) ? countAwaitingDecision(subjectId).catch(() => null) : null,
    ]);
    return ok({ ...inbox, applicants });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/lead/inbox]', e);
    return err('خطأ في الخادم', 500);
  }
}
