import { NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/adminAuth';
import { cleanInvite, inviteContributor, InviteError } from '@/lib/invite';

// ─── POST /api/admin/contributors/invite ──────────────────────────────────────
// The owner invites someone directly: to a subject, to skills
// (docs/together.md C4), or both (lib/invite.js).
export async function POST(request) {
  const admin = await verifyAdminToken();
  if (!admin) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }

  try {
    const invite = cleanInvite(body);
    const { contributor, link, email } = await inviteContributor(invite);
    return NextResponse.json({
      success: true,
      contributor: { id: String(contributor._id), name: invite.name, email: invite.email },
      onboardingLink: link,
      email,
    }, { status: 201 });
  } catch (e) {
    if (e instanceof InviteError) return NextResponse.json({ message: e.message }, { status: e.status });
    throw e;
  }
}
