import { verifyAdminToken } from '@/lib/adminAuth';
import { actOnLessonNote } from '@/lib/api/lessons';
import { ReviewError } from '@/lib/review';

const ok  = (data) => Response.json({ ok: true, data });
const err = (msg, status = 400) => Response.json({ ok: false, error: msg }, { status });

// ─── PATCH /api/admin/review-queue/[contentId]/notes/[noteId] ─────────────────
// The platform owner on a review comment (docs/review-conversation.md R0):
//   { action: 'reply', text } | { action: 'drop' | 'reopen' }
// The owner settles what a lead escalated; escalating is the lead's alone.
const ACTIONS = ['reply', 'drop', 'reopen'];

export async function PATCH(request, { params }) {
  try {
    const admin = await verifyAdminToken();
    if (!admin) return err('غير مصرح', 401);
    const { contentId, noteId } = await params;

    const { action, text } = await request.json().catch(() => ({}));
    if (!ACTIONS.includes(action)) return err('إجراء غير صالح');

    const note = await actOnLessonNote(contentId, noteId, action, {
      side:  'owner',
      actor: { id: null, name: admin.displayName || admin.username || 'المالك', role: 'admin' },
      text,
    });
    if (!note) return err('الملاحظة غير موجودة', 404);
    return ok(note);
  } catch (e) {
    if (e instanceof ReviewError) return err(e.message, e.code === 'NOT_ALLOWED' ? 409 : 400);
    console.error('[PATCH /api/admin/review-queue/[contentId]/notes/[noteId]]', e);
    return err('خطأ في الخادم', 500);
  }
}
