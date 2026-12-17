import { getCurrentUser } from '@/lib/auth';
import { err } from '@/lib/api/guard';
import { openInbox } from '@/lib/notify';

// ─── GET /api/notifications (docs/notifications.md N1) ────────────────────────
// Opening the inbox: the newest notifications, and it is now seen. One request
// per opening and none otherwise; the dot comes with requests the editor
// already makes (the layout, /api/contributors/activity).
//
// It writes (notifSeenAt) on a GET on purpose: opening is the reading, and a
// second request to say "I read it" would double the cost.
//
// The member's own session, like the editor layout that shows the dot: a
// founder signed in as admin too still opens their member inbox (the admin
// session has none). getCurrentUser refuses an ended session (sessionVersion).
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user?.id) return err('سجّل الدخول', 401);
    const inbox = await openInbox(user.id);
    return Response.json({ ok: true, data: inbox }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[GET /api/notifications]', e);
    return err('خطأ في الخادم', 500);
  }
}
