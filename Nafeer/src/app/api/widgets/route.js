import { requireContributor, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import { minVersionCode, readCode, saveCode, waitingForBasheer, markAdded } from '@/lib/widgets';

// ─── /api/widgets (docs/together.md C5) ───────────────────────────────────────
// GET ?min=1            the manifest's minVersionCode, for the picker's warning
//                       (read once per session by the editor; cached on the server)
// GET ?code=<needId>    a widget need's code and what this viewer may do with it
// GET ?waiting=1        the owner: widgets accepted and waiting for Basheer
// POST { action, … }
//   save   { need, name, files: { html, js, json, svg } }   the developer saves
//   added  { need }                                         the owner added it to Basheer
//
// The catalogue itself is a file in the editor's bundle; the kit and widgets
// are static files (/assets/widgets/). Nothing here is polled.

const MAX_SAVE_BYTES = 450_000;   // four files of at most 100 KB, and the JSON around them

function refuse(r) {
  return Response.json({ ok: false, error: r.error, code: r.code || null }, { status: r.status || 400 });
}

export async function GET(request) {
  try {
    const user = await requireContributor();
    const q = new URL(request.url).searchParams;
    if (q.get('min')) return ok({ minVersionCode: await minVersionCode() });
    if (q.get('code')) {
      const r = await readCode(user, q.get('code'));
      if (!r.ok) return refuse(r);
      const { ok: _ok, ...data } = r;
      return ok(data);
    }
    if (q.get('waiting')) {
      if (user.role !== 'admin') return err('للمشرف', 403);
      return ok({ widgets: await waitingForBasheer() });
    }
    return err('طلب غير معروف', 400);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/widgets]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function POST(request) {
  try {
    const body = await readBody(request, MAX_SAVE_BYTES);
    const user = await requireContributor({ write: body.action === 'save' });
    let r;
    switch (body.action) {
      case 'save':  r = await saveCode(user, body.need, body); break;
      case 'added': r = await markAdded(user, body.need); break;
      default:      return err('إجراء غير معروف', 400);
    }
    return r.ok ? ok({}) : refuse(r);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/widgets]', e);
    return err('خطأ في الخادم', 500);
  }
}
