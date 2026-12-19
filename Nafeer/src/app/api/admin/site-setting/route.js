import { NextResponse }     from 'next/server';
import { verifyAdminToken } from '@/lib/adminAuth';
import { connectDB }        from '@/lib/db';
import { SiteSettings }     from '@/lib/models/SiteSettings';
import { cleanHqLink }      from '@/lib/hq';

function unauthorized() {
  return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });
}

// ─── GET /api/admin/site-setting ──────────────────────────────────────────────
// Returns full settings including visitsByDay for sparkline display.
export async function GET() {
  if (!(await verifyAdminToken())) return unauthorized();
  await connectDB();
  const settings = await SiteSettings.getGlobal();
  return NextResponse.json({ ok: true, data: settings });
}

// ─── PATCH /api/admin/site-setting ────────────────────────────────────────────
export async function PATCH(request) {
  if (!(await verifyAdminToken())) return unauthorized();

  const body   = await request.json();
  const update = {};

  for (const key of ['showContributorsOnLanding', 'showFriendsOnLanding', 'authoringGuide']) {
    if (typeof body[key] === 'boolean') update[key] = body[key];
  }

  if ('hqWhatsapp' in body) {
    const link = cleanHqLink(body.hqWhatsapp);
    if (link === null) {
      return NextResponse.json({ ok: false, error: 'رابط مجموعة واتساب غير صالح (https://chat.whatsapp.com/…)' }, { status: 400 });
    }
    update.hqWhatsapp = link;
  }

  if (!Object.keys(update).length) {
    return NextResponse.json({ ok: false, error: 'لا يوجد تحديثات' }, { status: 400 });
  }

  await connectDB();
  const settings = await SiteSettings.findOneAndUpdate(
    { key: 'global' },
    { $set: update },
    { upsert: true, new: true }
  );

  return NextResponse.json({ ok: true, data: settings });
}