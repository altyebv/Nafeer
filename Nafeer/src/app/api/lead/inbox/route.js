import { after } from 'next/server';
import { requireLeadOfOwnSubject, ok, err } from '@/lib/api/guard';
import { getLeadInbox } from '@/lib/api/leadInbox';
import { countAwaitingDecision } from '@/lib/applicants';
import { leadCan, canCover } from '@/lib/leads';
import { reviewersOf } from '@/lib/notify';
import { applyDueReleases } from '@/lib/releases';

// ─── GET /api/lead/inbox ──────────────────────────────────────────────────────
// The lead's inbox for their own subject (lib/api/leadInbox.js). The owner may
// open any subject's with ?subjectId=.

// Cover (lib/leads.js canCover): of each subject the founder assigned this
// lead to cover, what has no reviewer of its own now, tagged `cover` with
// that subject's id. No lead there: its open reviews. Its only lead: what that
// lead wrote, which four eyes keep from them. One read per covered subject,
// its inbox only when it needs cover; nothing for a lead who covers nothing.
async function coverRows(user) {
  const rows = [];
  for (const subjectId of user.lead?.covers || []) {
    if (!canCover(user, subjectId)) continue;
    const own = await reviewersOf(subjectId);
    if (own.length > 1) continue;
    const inbox = await getLeadInbox(subjectId, own[0] || user.id);
    rows.push(...inbox.conversations
      .filter((r) => r.turn !== 'done' && r.why !== 'stale' && (own.length ? r.mine : true))
      .map((r) => ({ ...r, mine: false, turn: r.status === 'review' ? 'me' : r.turn, cover: subjectId })));
  }
  return rows;
}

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
    const cover = user.role === 'admin' ? [] : await coverRows(user).catch((e) => {
      console.warn('[lead inbox cover]', e.message); return [];
    });
    return ok({ ...inbox, ...(cover.length && { conversations: [...inbox.conversations, ...cover] }), applicants });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/lead/inbox]', e);
    return err('خطأ في الخادم', 500);
  }
}
