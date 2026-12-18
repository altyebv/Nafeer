import { cleanSkills } from '@/shared/skills';
import { cleanWhatsapp, HELLO_MAX } from '@/lib/buddy';
import { cleanMutes } from '@/shared/inbox';
import { NextResponse } from 'next/server';
import { getCurrentUser, signToken, setAuthCookie, buildTokenPayload } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { readBody } from '@/lib/limits';

// ─── GET /api/contributors/me ─────────────────────────────────────────────────
// Returns the current contributor's full profile (including stats).

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.id) return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });

  await connectDB();
  const contributor = await Contributor.findById(user.id).lean();
  if (!contributor) return NextResponse.json({ ok: false, error: 'المساهم غير موجود' }, { status: 404 });

  const { passwordHash, onboardingToken, avatarPath, ...safe } = contributor;
  return NextResponse.json({ ok: true, data: { ...safe, id: safe._id.toString() } });
}

// ─── PATCH /api/contributors/me ───────────────────────────────────────────────
// Updates mutable profile fields: bio, username (if not taken).
// Also handles action=refresh_token to re-issue the JWT with the latest
// DB state — used when the admin assigns a subject after onboarding so the
// contributor can access the editor without signing out and back in.
// Avatar is handled separately via /api/contributors/me/avatar.

export async function PATCH(request) {
  const user = await getCurrentUser();
  if (!user?.id) return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });

  let body;
  try { body = await readBody(request); } catch (e) { if (e instanceof Response) return e; throw e; }

  // ── Token refresh action ──────────────────────────────────────────────────
  // Re-issues the JWT from the current DB record so any admin-assigned fields
  // (e.g. subject) take effect immediately without requiring a sign-out.
  if (body.action === 'refresh_token') {
    await connectDB();
    const contributor = await Contributor.findById(user.id);
    if (!contributor) return NextResponse.json({ ok: false, error: 'المساهم غير موجود' }, { status: 404 });

    // A rejected or reset contributor still holds a valid JWT until it expires;
    // re-issuing it here would extend that forever.
    if (contributor.status !== 'approved') {
      return NextResponse.json({ ok: false, error: 'غير مصرح' }, { status: 401 });
    }

    const token = await signToken(buildTokenPayload(contributor));
    await setAuthCookie(token);

    return NextResponse.json({
      ok: true,
      contributor: {
        id:        contributor._id,
        name:      contributor.name,
        username:  contributor.username,
        email:     contributor.email,
        subject:   contributor.subject,
        role:      contributor.role,
        avatarUrl: contributor.avatarUrl,
        onboarded: contributor.onboarded,
      },
    });
  }

  // ── Profile field updates ─────────────────────────────────────────────────
  const update = {};

  if (typeof body.bio === 'string') {
    update.bio = body.bio.trim().slice(0, 280);
  }

  // Skills are the member's own to name (docs/together.md C4).
  if (Array.isArray(body.skills)) {
    update.skills = cleanSkills(body.skills);
  }

  // The buddy (docs/together.md C6): volunteering, the WhatsApp number shown
  // to one's buddy or newcomer only, and the line a newcomer reads.
  if (body.buddy && typeof body.buddy === 'object') {
    const b = body.buddy;
    if (typeof b.welcomes === 'boolean') update['buddy.welcomes'] = b.welcomes;
    if (typeof b.hello === 'string') update['buddy.hello'] = b.hello.replace(/\s+/g, ' ').trim().slice(0, HELLO_MAX);
    if (b.whatsapp !== undefined) {
      const wa = cleanWhatsapp(b.whatsapp);
      if (wa === null) {
        return NextResponse.json({ ok: false, error: 'اكتب الرقم كاملاً بمفتاح الدولة، مثل ‎+249912345678' }, { status: 400 });
      }
      update['buddy.whatsapp'] = wa;
    }
  }

  // What they switched off (docs/notifications.md N3).
  if (Array.isArray(body.notifMute)) update.notifMute = cleanMutes(body.notifMute);

  if (typeof body.username === 'string') {
    const USERNAME_RE = /^[\w\u0600-\u06FF._-]{3,20}$/;
    const u = body.username.trim();
    if (!USERNAME_RE.test(u)) {
      return NextResponse.json(
        { ok: false, error: 'اسم المستخدم غير صالح. يجب أن يكون 3-20 حرفاً.' },
        { status: 400 }
      );
    }
    update.username = u;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ ok: false, error: 'لا يوجد تحديثات' }, { status: 400 });
  }

  await connectDB();

  try {
    const contributor = await Contributor.findByIdAndUpdate(
      user.id,
      { $set: update },
      { new: true, runValidators: true }
    );

    if (!contributor) return NextResponse.json({ ok: false, error: 'المساهم غير موجود' }, { status: 404 });

    // Re-issue JWT so the new username/avatar reflects immediately
    const token = await signToken(buildTokenPayload(contributor));
    await setAuthCookie(token);

    return NextResponse.json({ ok: true, data: { username: contributor.username, bio: contributor.bio, skills: contributor.skills || [], buddy: contributor.buddy || {}, notifMute: contributor.notifMute || [] } });
  } catch (err) {
    if (err.code === 11000) {
      return NextResponse.json({ ok: false, error: 'اسم المستخدم مستخدم بالفعل' }, { status: 409 });
    }
    console.error('[PATCH /api/contributors/me]', err);
    return NextResponse.json({ ok: false, error: 'حدث خطأ في الخادم' }, { status: 500 });
  }
}