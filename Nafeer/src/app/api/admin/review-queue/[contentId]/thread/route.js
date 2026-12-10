import { verifyAdminToken } from '@/lib/adminAuth';
import { getReviewThread } from '@/lib/api/reviewQueue';

const ok  = (data) => Response.json({ ok: true, data });
const err = (msg, status = 400) => Response.json({ ok: false, error: msg }, { status });

// ─── GET /api/admin/review-queue/[contentId]/thread ───────────────────────────
// The lesson's review conversation for the platform owner
// (docs/review-conversation.md R1). Same shape as the lead's.
export async function GET(_request, { params }) {
  try {
    const admin = await verifyAdminToken();
    if (!admin) return err('غير مصرح', 401);
    const thread = await getReviewThread((await params).contentId);
    if (!thread) return err('الدرس غير موجود', 404);
    return ok({ ...thread, mine: false });
  } catch (e) {
    console.error('[GET /api/admin/review-queue/[contentId]/thread]', e);
    return err('خطأ في الخادم', 500);
  }
}
