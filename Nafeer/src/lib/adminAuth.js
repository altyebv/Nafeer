import { jwtVerify, SignJWT } from 'jose';
import { cookies }            from 'next/headers';
import { NextResponse }       from 'next/server';
import { getJwtSecret }      from '@/lib/jwtSecret';

const COOKIE_NAME  = 'nafeer_admin';
const COOKIE_MAX_AGE = 60 * 60 * 12; // 12 hours

// ─── Issue a JWT for a verified admin ────────────────────────────────────────

// ─── How an admin is named to members and leads (decided 2026-12-19) ─────────
// The founder is «المؤسس». Another admin goes by their own name, and the UI
// sets it apart with a «الإدارة» badge (components/ui PersonName). A token
// from before `founder` existed is the founder's: there was no other admin.
export const FOUNDER_LABEL = 'المؤسس';
export const isFounderToken = (admin) => admin?.founder !== false;
export function adminLabel(admin) {
  if (!admin || isFounderToken(admin)) return FOUNDER_LABEL;
  return admin.displayName || admin.username || 'الإدارة';
}

// `founder` comes from lib/admins.js isFounder, read at sign-in.
export async function issueAdminToken(admin, { founder = true } = {}) {
  return new SignJWT({
    founder:     !!founder,
    role:        'admin',
    id:          admin._id.toString(),
    username:    admin.username,
    displayName: admin.displayName || admin.username,
    email:       admin.email,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getJwtSecret());
}

// ─── Set admin cookie ─────────────────────────────────────────────────────────

export async function setAdminCookie(token) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   COOKIE_MAX_AGE,
    path:     '/',
  });
}

// ─── Verify admin cookie → payload | null ─────────────────────────────────────

export async function verifyAdminToken() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload.role === 'admin' ? payload : null;
  } catch {
    return null;
  }
}

// ─── Admin session helper — returns a normalized admin object or null ──────────

export async function getAdminSession() {
  const admin = await verifyAdminToken();
  if (!admin) return null;
  return {
    id: admin.id,
    username: admin.username,
    name: admin.displayName || admin.username || admin.email,
    email: admin.email,
    role: admin.role,
    founder: isFounderToken(admin),
    // What members and leads read as this admin's name.
    label: adminLabel(admin),
  };
}

// ─── Guard helper — returns 401 response if not admin, null if OK ─────────────
// Usage: const authErr = await verifyAdminAuth(request); if (authErr) return authErr;

export async function verifyAdminAuth() {
  const admin = await verifyAdminToken();
  if (!admin) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  return null;
}

// ─── Compatibility shim — admin presented as a user-shaped object ─────────────

export async function getAdminAsUser() {
  const admin = await verifyAdminToken();
  if (!admin) return null;
  return {
    id:      admin.id || 'admin',
    role:    'admin',
    subject: null,
    email:   admin.email || admin.username,
    // What members and leads read as this admin's name (adminLabel).
    name:    adminLabel(admin),
    founder: isFounderToken(admin),
  };
}
