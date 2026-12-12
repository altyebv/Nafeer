import { NextResponse } from 'next/server';
import { getCurrentUser, clearAuthCookie } from '@/lib/auth';
import { readBody } from '@/lib/limits';
import { LeaveError, leave, leavePreview } from '@/lib/leaving';

// ─── /api/contributors/me/leave (docs/leaving.md) ─────────────────────────────
// GET: what the leave dialog shows, read when it opens.
// POST: they leave. The session ends here; the cookie goes with it.

const fail = (e, where) => {
  if (e instanceof Response) return e;
  if (e instanceof LeaveError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
  console.error(`[${where} /api/contributors/me/leave]`, e);
  return NextResponse.json({ ok: false, error: 'خطأ في الخادم' }, { status: 500 });
};

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.id) return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, data: await leavePreview(user.id) });
  } catch (e) {
    return fail(e, 'GET');
  }
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user?.id) return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });
  try {
    const body = await readBody(request);
    const data = await leave(user, body);
    await clearAuthCookie();
    return NextResponse.json({ ok: true, data: { firstName: data.firstName, returnDays: data.returnDays } });
  } catch (e) {
    return fail(e, 'POST');
  }
}
