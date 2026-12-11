import { revalidatePath } from 'next/cache';
import { requireContributor, ok, err } from '@/lib/api/guard';
import { readBody } from '@/lib/limits';
import {
  decideTestimonial, giveSeal, grantIjazah, makeCertificate, myHonours, revokeCertificate,
  setPartHidden, setSealHidden, viewerAllowances, writeTestimonial,
} from '@/lib/honours';

// ─── /api/honours (docs/together.md C2) ───────────────────────────────────────
// GET  ?to=<username>   what the signed-in visitor may give on that profile
// GET  ?mine=1          the owner's honours, testimonials, hidden parts, certificate
// POST { action, ... }
//   seal         { to, kind: help|mastery|patience, reason }   3 a month
//   ijazah       { to, words }                                 a lead, their subject
//   testimonial  { to, text }                                  one per writer
//   decide       { id, decision: approved|declined }           the person it is about
//   hide-seal    { id, hidden }
//   hide-part    { part: stats|thanks|honours|testimonials, hidden }
//   certificate  {}  make a new link (the old one stops working)
//   revoke       {}  no link
//
// The public profile is cached for an hour; a change to it revalidates it.

async function signedIn() {
  const user = await requireContributor();
  if (user.role === 'admin') throw err('سجّل الدخول كعضو', 403);
  return user;
}

function answer(r, extra = {}) {
  if (r.ok) return ok({ ...r, ok: undefined, ...extra });
  return Response.json({ ok: false, error: r.error, code: r.code || null }, { status: r.status || 400 });
}

const refresh = (username) => {
  if (!username) return;
  try { revalidatePath(`/contributor/${username}`); } catch { /* outside a request */ }
};

export async function GET(request) {
  try {
    const user = await signedIn();
    const { searchParams } = new URL(request.url);
    if (searchParams.get('mine')) return ok(await myHonours(user.id));
    const to = searchParams.get('to');
    if (!to) return err('من؟');
    return ok(await viewerAllowances(user, to));
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[GET /api/honours]', e);
    return err('خطأ في الخادم', 500);
  }
}

export async function POST(request) {
  try {
    const user = await signedIn();
    const body = await readBody(request, 4_000);
    const own = async () => (await myHonours(user.id)).username;

    switch (body.action) {
      case 'seal': {
        const r = await giveSeal(user, body);
        if (r.ok) refresh(r.username);
        return answer(r);
      }
      case 'ijazah': {
        const r = await grantIjazah(user, body);
        if (r.ok) refresh(r.username);
        return answer(r);
      }
      case 'testimonial':
        return answer(await writeTestimonial(user, body));
      case 'decide': {
        const r = await decideTestimonial(user, body.id, body.decision);
        if (r.ok) refresh(await own());
        return answer(r);
      }
      case 'hide-seal': {
        const r = await setSealHidden(user, body.id, body.hidden === true);
        if (r.ok) refresh(await own());
        return answer(r);
      }
      case 'hide-part': {
        const r = await setPartHidden(user, body.part, body.hidden === true);
        if (r.ok) refresh(await own());
        return answer(r);
      }
      case 'certificate':
        return answer(await makeCertificate(user));
      case 'revoke':
        return answer(await revokeCertificate(user));
      default:
        return err('إجراء غير معروف');
    }
  } catch (e) {
    if (e instanceof Response) return e;
    console.error('[POST /api/honours]', e);
    return err('خطأ في الخادم', 500);
  }
}
