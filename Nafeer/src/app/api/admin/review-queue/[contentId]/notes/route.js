import { verifyAdminToken } from '@/lib/adminAuth';
import { askAboutLesson } from '@/lib/api/lessons';
import { ReviewError } from '@/lib/review';

const ok  = (data) => Response.json({ ok: true, data });
const err = (msg, status = 400) => Response.json({ ok: false, error: msg }, { status });

// ─── POST /api/admin/review-queue/[contentId]/notes ───────────────────────────
// «اسأله عنها» from the owner's dashboard (docs/review-conversation.md R5):
// { text, anchor } — a question to the author, sent at once.
export async function POST(request, { params }) {
  try {
    const admin = await verifyAdminToken();
    if (!admin) return err('غير مصرح', 401);
    const { contentId } = await params;
    const { text, anchor } = await request.json().catch(() => ({}));
    const note = await askAboutLesson(contentId, {
      text, anchor, actor: { id: null, name: admin.displayName || admin.username || 'المالك', role: 'admin' },
    });
    if (!note) return err('الدرس غير موجود', 404);
    return ok(note);
  } catch (e) {
    if (e instanceof ReviewError) return err(e.message, 400);
    console.error('[POST /api/admin/review-queue/[contentId]/notes]', e);
    return err('خطأ في الخادم', 500);
  }
}
