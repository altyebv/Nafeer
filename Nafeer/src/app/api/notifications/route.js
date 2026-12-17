import { requireContributor, ok, err } from '@/lib/api/guard';
import { openInbox } from '@/lib/notify';

// ─── GET /api/notifications (docs/notifications.md N1) ────────────────────────
// Opening the inbox: the newest notifications, and it is now seen. One request
// per opening and none otherwise; the dot comes with requests the editor
// already makes (the layout, /api/contributors/activity).
//
// It writes (notifSeenAt) on a GET on purpose: opening is the reading, and a
// second request to say "I read it" would double the cost.
//
// The founder signed in as admin has no inbox: an empty one.
export async function GET() {
  try {
    const user = await requireContributor();
    if (user.role === 'admin') return ok({ items: [], seenAt: null });
    const inbox = await openInbox(user.id);
    return Response.json({ ok: true, data: inbox }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/notifications]', e);
    return err('خطأ في الخادم', 500);
  }
}
