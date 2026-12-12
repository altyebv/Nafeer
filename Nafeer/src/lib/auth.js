import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { getJwtSecret } from '@/lib/jwtSecret';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';

const COOKIE_NAME = 'nafeer_token';
const EXPIRES_IN  = '7d';

export async function signToken(payload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(EXPIRES_IN)
    .sign(getJwtSecret());
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload;
  } catch {
    return null;
  }
}

export async function setAuthCookie(token) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   60 * 60 * 24 * 7, // 7 days
    path:     '/',
  });
}

export async function getAuthCookie() {
  const cookieStore = await cookies();
  return cookieStore.get(COOKIE_NAME)?.value || null;
}

export async function clearAuthCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

// Signed in means approved: a contributor the owner rejects or sends back to
// pending loses every page and route on their next request, not when the
// 7-day token runs out (stress check rejected-*). The same single read.
export async function getCurrentUser({ skipSessionVersionCheck = false } = {}) {
  const token = await getAuthCookie();
  if (!token) return null;
  const user = await verifyToken(token);
  if (!user || skipSessionVersionCheck) return user;

  await connectDB();
  const contributor = await Contributor.findById(user.id).select('sessionVersion status').lean();
  if (!contributor || contributor.status !== 'approved' || (user.sessionVersion ?? 0) !== (contributor.sessionVersion ?? 0)) return null;
  return user;
}

// ─── buildTokenPayload ────────────────────────────────────────────────────────
// Canonical JWT payload shape — used by signin + onboard routes.

export function buildTokenPayload(contributor) {
  return {
    id:             contributor._id.toString(),
    sessionVersion: contributor.sessionVersion ?? 0,
    email:          contributor.email,
    username:       contributor.username || null,
    name:           contributor.name,
    subject:        contributor.subject,
    role:           contributor.role,
    avatarUrl:      contributor.avatarUrl || null,
    lastSignedInAt: new Date().toISOString(),
  };
}
