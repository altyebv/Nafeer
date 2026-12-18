import { NextResponse }                    from 'next/server';
import { verifyAdminAuth }                from '@/lib/adminAuth';
import { getManifest, updateFeatureFlags } from '@/lib/FirebaseAdmin';
import { ALLOWED_FLAG_KEYS, BOOLEAN_FLAG_KEYS, withDefaults } from '@/shared/featureFlags';


// GET /api/content/flags
// Returns current feature flags from Firestore manifest.
export async function GET() {
  const authErr = await verifyAdminAuth();
  if (authErr) return authErr;

  try {
    const manifest    = await getManifest().catch(() => null);
    // A flag the manifest never stored shows the value the app assumes for it.
    const featureFlags = withDefaults(manifest?.featureFlags);
    return NextResponse.json({ ok: true, featureFlags });
  } catch (e) {
    console.error('[GET /api/content/flags]', e);
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

// POST /api/content/flags
// Body: partial featureFlags object — only provided keys are updated (merge).
// Example: { "hotspotEnabled": true, "announcementBanner": "رسالة ترحيبية" }
export async function POST(request) {
  const authErr = await verifyAdminAuth();
  if (authErr) return authErr;

  let updates;
  try {
    updates = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  // Reject unknown keys
  const unknown = Object.keys(updates).filter((k) => !ALLOWED_FLAG_KEYS.includes(k));
  if (unknown.length > 0) {
    return NextResponse.json(
      { ok: false, error: `مفاتيح غير معروفة: ${unknown.join(', ')}` },
      { status: 400 }
    );
  }

  // Type-check known keys
  for (const key of BOOLEAN_FLAG_KEYS) {
    if (key in updates && typeof updates[key] !== 'boolean') return typErr(key);
  }
  if ('visibleSubjectIds' in updates && !Array.isArray(updates.visibleSubjectIds))      return typErr('visibleSubjectIds');
  if ('announcementBanner' in updates) {
    const v = updates.announcementBanner;
    if (v !== null && typeof v !== 'string') return typErr('announcementBanner');
  }

  try {
    // Merge with existing flags so a partial POST doesn't reset unmentioned keys
    const manifest       = await getManifest().catch(() => null);
    const existingFlags  = withDefaults(manifest?.featureFlags);
    const mergedFlags    = { ...existingFlags, ...updates };

    await updateFeatureFlags(mergedFlags);

    return NextResponse.json({ ok: true, featureFlags: mergedFlags });
  } catch (e) {
    console.error('[POST /api/content/flags]', e);
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

const typErr = (key) =>
  NextResponse.json({ ok: false, error: `نوع بيانات خاطئ للمفتاح: ${key}` }, { status: 400 });