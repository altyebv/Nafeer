import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { readBody } from '@/lib/limits';
import { LeaveError, reopen } from '@/lib/leaving';

// ─── POST /api/leave/return (docs/leaving.md) ─────────────────────────────────
// The goodbye email's «أعد فتح حسابي». No sign-in: the token is the proof. It
// arrives in the page's #fragment and is posted here, so it never sits in a
// server log or a Referer.

export async function POST(request) {
  const limited = await rateLimit(request, 'leaveReturn');
  if (limited) return limited;
  try {
    const body = await readBody(request);
    return NextResponse.json({ ok: true, data: await reopen(body?.token) });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof LeaveError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    console.error('[POST /api/leave/return]', e);
    return NextResponse.json({ ok: false, error: 'خطأ في الخادم' }, { status: 500 });
  }
}
