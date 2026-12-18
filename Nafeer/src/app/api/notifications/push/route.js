import { getCurrentUser } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { err } from '@/lib/api/guard';
import { Contributor } from '@/lib/models/Contributor';
import { readBody } from '@/lib/limits';
import { cleanSubscription, keepDevices, pushConfigured } from '@/lib/push';

// ─── /api/notifications/push (docs/notifications.md N2) ───────────────────────
// This device's push subscription: POST { subscription } keeps it (once per
// device, when the member says yes), DELETE { endpoint } forgets it. The
// member's own session, like the inbox.

async function me() {
  const user = await getCurrentUser();
  if (!user?.id) throw err('سجّل الدخول', 401);
  return user;
}

export async function POST(request) {
  try {
    const user = await me();
    if (!pushConfigured()) return err('التنبيهات على الهاتف غير مفعّلة بعد', 503);
    const { subscription } = await readBody(request, 4_000);
    const sub = cleanSubscription(subscription, request.headers.get('user-agent'));
    if (!sub) return err('اشتراك غير صالح');
    await connectDB();
    const c = await Contributor.findById(user.id).select('+push').lean();
    await Contributor.updateOne({ _id: user.id }, { $set: { push: keepDevices(c?.push, sub) } });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/notifications/push]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function DELETE(request) {
  try {
    const user = await me();
    const { endpoint } = await readBody(request, 2_000);
    if (typeof endpoint !== 'string' || !endpoint) return err('لا جهاز');
    await connectDB();
    await Contributor.updateOne({ _id: user.id }, { $pull: { push: { endpoint } } });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[DELETE /api/notifications/push]', e);
    return err('خطأ في الخادم', 500);
  }
}
