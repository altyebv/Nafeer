import { requireContributor, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import { AppealError, REQUEST_TOPICS, fileLeadRequest, leadRequests } from '@/lib/appeals';

// ─── /api/lead/requests (walk 2026-12-18) ─────────────────────────────────────
// A lead asks the founder for what they can't settle alone, and sees the
// answers. Any active lead, whatever their permissions. Loaded only when the
// lead opens «اطلب من المؤسس», never with the page.
//   GET                              → { topics, requests }
//   POST { topic, text, memberId? }  → the request

async function leadOnly() {
  const user = await requireContributor();
  if (user.role === 'admin') throw err('المؤسس لا يطلب من نفسه', 400);
  if (!user.lead?.active) throw err('الطلبات لقادة الفرق', 403);
  return user;
}

export async function GET() {
  try {
    const user = await leadOnly();
    return ok({ topics: REQUEST_TOPICS, requests: await leadRequests(user.id) });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/lead/requests]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function POST(request) {
  try {
    const user = await leadOnly();
    const body = await readBody(request);
    return ok(await fileLeadRequest(user, body));
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof AppealError) return err(e.message, e.status);
    console.error('[POST /api/lead/requests]', e);
    return err('خطأ في الخادم', 500);
  }
}
