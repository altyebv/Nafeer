import { requireLeadOfContent, ok, err } from '@/lib/api/guard';
import { Lesson } from '@/lib/models/Lesson';
import { getReviewThread } from '@/lib/api/reviewQueue';
import { isOwnWork } from '@/lib/credits';

// ─── GET /api/lead/review/[contentId]/thread ──────────────────────────────────
// The lesson's review conversation (docs/review-conversation.md R1) for a lead
// of its subject. `mine` marks the lead's own lesson: they read it and reply as
// its author, never decide.
export async function GET(_request, { params }) {
  try {
    const { user, doc } = await requireLeadOfContent(Lesson, (await params).contentId, 'canReview');
    const thread = await getReviewThread(doc.contentId);
    if (!thread) return err('الدرس غير موجود', 404);
    return ok({ ...thread, mine: user.role !== 'admin' && isOwnWork(doc, user.id) });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/lead/review/[contentId]/thread]', e);
    return err('خطأ في الخادم', 500);
  }
}
