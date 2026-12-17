import { getCurrentUser } from '@/lib/auth';
import { buddyAction } from '@/lib/buddy';
import { readBody } from '@/lib/limits';

// ─── /api/buddy (docs/together.md C6) ─────────────────────────────────────────
//   POST { action: 'end', pairId }          either of them ends the pairing
//   POST { action: 'invite-done', pairId }  the newcomer puts the invitation away
//   POST { action: 'welcome' | 'not-now' }  the answer to «تحب ترحّب بالجدد؟»
// What the dashboard shows comes with /api/contributors/activity.

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user?.id) return Response.json({ ok: false, error: 'غير مصرح' }, { status: 401 });
  try {
    const body = await readBody(request);
    const r = await buddyAction(user, body);
    if (!r.ok) return Response.json({ ok: false, error: r.error, code: r.code }, { status: r.status || 400 });
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/buddy]', e);
    return Response.json({ ok: false, error: 'خطأ في الخادم' }, { status: 500 });
  }
}
