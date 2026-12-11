import { requireContributor, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import { giveThanks, setThanksHidden } from '@/lib/thanks';

// ─── /api/thanks (docs/together.md C0) ────────────────────────────────────────
// POST  { kind: 'block'|'section'|'moment', id, text? }  leave a thanks
// PATCH { id, hidden }                                   hide one you received
//
// Received thanks are read with the dashboard's own request
// (/api/contributors/activity), so there is no GET. A paused member may
// still thank: it changes no content.

function refuse(r) {
  return Response.json({ ok: false, error: r.error, code: r.code || null }, { status: r.status || 400 });
}

async function signedIn() {
  const user = await requireContributor();
  // The owner's admin session has no Contributor behind it to thank as.
  if (user.role === 'admin') throw err('سجّل الدخول كعضو لتشكر', 403);
  return user;
}

export async function POST(request) {
  try {
    const user = await signedIn();
    const body = await readBody(request, 4_000);
    const r = await giveThanks(user, { kind: body.kind, id: body.id, text: body.text });
    return r.ok ? ok({ to: r.to }) : refuse(r);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/thanks]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function PATCH(request) {
  try {
    const user = await signedIn();
    const body = await readBody(request, 1_000);
    const r = await setThanksHidden(user, body.id, body.hidden === true);
    return r.ok ? ok({}) : refuse(r);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[PATCH /api/thanks]', e);
    return err('خطأ في الخادم', 500);
  }
}
