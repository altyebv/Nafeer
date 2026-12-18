import { NextResponse }                    from 'next/server';
import { verifyAdminAuth }                from '@/lib/adminAuth';
import { getManifest, updateFeatureFlags } from '@/lib/FirebaseAdmin';

// ─── Allowed flag keys ────────────────────────────────────────────────────────
// Add new flag keys here as the feature set grows. Unknown keys are rejected
// to prevent typos silently writing garbage to Firestore.
const ALLOWED_KEYS = [
  'feedEnabled',
  'examModeEnabled',
  'hotspotEnabled',        // in the app's manifest; gates nothing since marker questions go as FIGURE (docs/contract.md G7)
  'announcementBanner',    // Arabic string or null
  'visibleSubjectIds',     // [] = all visible; ['PHYSICS', 'CHEMISTRY'] = soft-launch
  'newHomeEnabled',        // the redesigned home (comrade, plan ledger, notebook shelf); applies from the next launch
  // Student comms switches — also written by /api/admin/comms/feature-flags.
  // Listed here so the admin's one app-settings panel can save them all.
  'commCenterEnabled',
  'feedbackEnabled',
  'toursEnabled',
];

const DEFAULT_FLAGS = {
  feedEnabled:        true,
  examModeEnabled:    true,
  hotspotEnabled:     false,
  announcementBanner: null,
  visibleSubjectIds:  [],
  newHomeEnabled:     true,
  commCenterEnabled:  false,
  feedbackEnabled:    false,
  toursEnabled:       false,
};

// GET /api/content/flags
// Returns current feature flags from Firestore manifest.
export async function GET() {
  const authErr = await verifyAdminAuth();
  if (authErr) return authErr;

  try {
    const manifest    = await getManifest().catch(() => null);
    // A flag the manifest never stored shows the value the app assumes for it.
    const featureFlags = { ...DEFAULT_FLAGS, ...(manifest?.featureFlags || {}) };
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
  const unknown = Object.keys(updates).filter((k) => !ALLOWED_KEYS.includes(k));
  if (unknown.length > 0) {
    return NextResponse.json(
      { ok: false, error: `مفاتيح غير معروفة: ${unknown.join(', ')}` },
      { status: 400 }
    );
  }

  // Type-check known keys
  if ('feedEnabled'       in updates && typeof updates.feedEnabled       !== 'boolean') return typErr('feedEnabled');
  if ('examModeEnabled'   in updates && typeof updates.examModeEnabled   !== 'boolean') return typErr('examModeEnabled');
  if ('hotspotEnabled'    in updates && typeof updates.hotspotEnabled    !== 'boolean') return typErr('hotspotEnabled');
  for (const key of ['newHomeEnabled', 'commCenterEnabled', 'feedbackEnabled', 'toursEnabled']) {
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
    const existingFlags  = manifest?.featureFlags || DEFAULT_FLAGS;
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