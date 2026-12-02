import { NextResponse } from 'next/server';
import { connectDB }    from '@/lib/db';
import { SiteSettings } from '@/lib/models/SiteSettings';
import { Contributor }  from '@/lib/models/Contributor';

// ─── GET /api/friends ─────────────────────────────────────────────────────────
// Public — «أصدقاء بشير» for the landing page: rejected applicants who opted in
// from their status page, consenting to their name being listed. Names only,
// oldest friend first. Gated by SiteSettings.showFriendsOnLanding: while it is
// off no names leave the server. One request carries both the gate and the
// list, and the CDN keeps it for a few minutes (free-tier budget).

const HIDDEN = { ok: true, visible: false, friends: [] };
const CACHE  = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };

export async function GET() {
  try {
    await connectDB();
    const settings = await SiteSettings.getGlobal();
    if (!settings.showFriendsOnLanding) return NextResponse.json(HIDDEN, { headers: CACHE });

    const rows = await Contributor.find({ status: 'rejected', friendSince: { $ne: null } })
      .select('name friendSince').sort({ friendSince: 1 }).limit(1000).lean();
    const friends = rows.map((r) => ({ name: String(r.name || '').trim().slice(0, 60) })).filter((f) => f.name);
    return NextResponse.json({ ok: true, visible: true, friends }, { headers: CACHE });
  } catch {
    return NextResponse.json(HIDDEN);
  }
}
