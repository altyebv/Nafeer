import { getCurrentUser } from '@/lib/auth';
import { getAdminAsUser } from '@/lib/adminAuth';
import { connectDB } from '@/lib/db';
import { Contributor } from '@/lib/models/Contributor';
import { isPaused, leadCan, normaliseLead, canCover } from '@/lib/leads';
import { reviewersFor } from '@/lib/notify';
import { lessonOwnerId } from '@/lib/credits';

const unauthorized = () =>
  Response.json({ ok: false, error: 'غير مصرح' }, { status: 401 });

const forbidden = () =>
  Response.json(
    { ok: false, error: 'ليس لديك صلاحية الوصول إلى هذه المادة' },
    { status: 403 }
  );

const leadForbidden = () =>
  Response.json(
    { ok: false, error: 'هذا الإجراء لقائد فريق المادة فقط' },
    { status: 403 }
  );

const pausedRefusal = (paused) =>
  Response.json(
    {
      ok: false,
      code: 'PAUSED',
      error: `أوقف قائد الفريق صلاحية التعديل لديك مؤقتاً${paused.reason ? `: ${paused.reason}` : ''}`,
      until: paused.until || null,
    },
    { status: 403 }
  );

// A cover lead whose cover ended (the subject's lead is back) mid-review.
const coverEnded = () =>
  Response.json(
    { ok: false, error: 'عاد إلى المادة قائد يراجعها — المراجعة بالنيابة انتهت' },
    { status: 403 }
  );

const notFound = () =>
  Response.json({ ok: false, error: 'غير موجود' }, { status: 404 });

// Use at the top of any content API route handler.
// Returns the contributor/admin JWT payload, or throws a Response if unauthorized.
//
// A contributor's JWT lives for 7 days and carries their subject, so on its own
// it outlives a rejection and keeps a subject the admin has since changed. The
// record is read back on every call: anyone no longer approved is signed out,
// and `subject` is always the one on file.
//
// Pass `{ write: true }` from every handler that changes content: a member a
// lead has paused (docs/team-leads.md L2) can still read, but not write.
// tests/writeGuard.test.js fails if a write handler under /api/content
// forgets it.
export async function requireContributor({ write = false } = {}) {
  const admin = await getAdminAsUser();
  if (admin) return admin;

  const user = await getCurrentUser({ skipSessionVersionCheck: true });
  if (!user?.id) throw unauthorized();

  await connectDB();
  const contributor = await Contributor.findById(user.id).select('status subject skills lead paused sessionVersion').lean();
  if (
    !contributor
    || contributor.status !== 'approved'
    || (user.sessionVersion ?? 0) !== (contributor.sessionVersion ?? 0)
  ) throw unauthorized();
  if (write && isPaused(contributor.paused)) throw pausedRefusal(contributor.paused);

  // `lead` comes from the same read, so lead checks cost no extra query and a
  // lead removed by the owner loses the powers on their next request.
  return { ...user, subject: contributor.subject || null, skills: contributor.skills || [], lead: normaliseLead(contributor.lead, contributor.subject) };
}

// For lead-only routes on a subject (docs/team-leads.md). Passes the owner,
// and a lead of exactly this subject who holds `perm` (lib/leads.js).
export async function requireLead(subjectId, perm, opts = {}) {
  if (!subjectId) {
    throw Response.json({ ok: false, error: 'subjectId مطلوب' }, { status: 400 });
  }
  const user = await requireContributor(opts);
  if (!leadCan(user, perm, subjectId)) throw leadForbidden();
  return user;
}

// requireLead for the lead's own pages (the inbox): the subject is the
// caller's own. The owner has no subject of their own, so they name one with
// `subjectId`; a lead's `subjectId` is ignored.
export async function requireLeadOfOwnSubject(perm, subjectId = null) {
  const user = await requireContributor();
  const subject = user.role === 'admin' ? subjectId : user.subject;
  if (!subject) {
    throw Response.json({ ok: false, error: 'subjectId مطلوب' }, { status: 400 });
  }
  if (!leadCan(user, perm, subject)) throw leadForbidden();
  return { user, subjectId: subject };
}

// requireLead for routes addressed by a document's contentId: the subject is
// the document's, never one the caller names. Returns { user, doc } where doc
// carries contentId, subjectId, status and the authorship fields the
// four-eyes rule reads (createdBy, ownerId).
export async function requireLeadOfContent(Model, contentId, perm) {
  const user = await requireContributor();

  if (typeof contentId !== 'string' || !contentId) throw notFound();

  await connectDB();
  const doc = await Model.findOne({ contentId })
    .select('contentId subjectId status createdBy ownerId reviewState.submittedAt reviewState.returned').lean();
  if (!doc) throw notFound();

  if (!leadCan(user, perm, doc.subjectId)) {
    // Cover (lib/leads.js canCover): a lead the founder assigned reviews
    // while nobody of this subject can. Checked now, not remembered, so cover
    // ends the moment a lead of the subject is back. One read, only here.
    if (perm !== 'canReview' || !canCover(user, doc.subjectId)) throw leadForbidden();
    const { ids, cover } = await reviewersFor(doc.subjectId, lessonOwnerId(doc));
    if (!cover || !ids.includes(String(user.id))) throw coverEnded();
    return { user, doc, cover: true };
  }

  return { user, doc };
}

// Like requireContributor, but also checks the user is assigned
// to the requested subjectId (or is an admin).
//
// Admins always pass — they are not bound to a single subject and must
// be able to access all subjects, including test/remote subjects created
// outside the main curriculum catalog.
export async function requireSubjectAccess(subjectId, opts = {}) {
  if (!subjectId) {
    throw Response.json(
      { ok: false, error: 'subjectId مطلوب' },
      { status: 400 }
    );
  }

  const user = await requireContributor(opts);

  // Admins bypass the subject assignment check entirely.
  if (user.role === 'admin') return user;

  // Contributors must be assigned to exactly this subject.
  if (!user.subject || user.subject !== subjectId) throw forbidden();

  return user;
}

// For routes addressed by a document's contentId ([id] routes). Loads the
// document's subject and applies the same rule as requireSubjectAccess, so a
// contributor can't reach another subject's content just by knowing its id.
// Returns { user, doc } where doc carries only contentId and subjectId.
export async function requireContentAccess(Model, contentId, opts = {}) {
  const user = await requireContributor(opts);

  if (typeof contentId !== 'string' || !contentId) throw notFound();

  await connectDB();
  const doc = await Model.findOne({ contentId }).select('contentId subjectId').lean();
  if (!doc) throw notFound();

  if (user.role !== 'admin' && (!user.subject || doc.subjectId !== user.subject)) {
    throw forbidden();
  }

  return { user, doc };
}

// For batch writes. Throws 403 unless every existing document of Model whose
// contentId is in `ids` belongs to the user's subject. Ids with no document
// yet pass — the caller checks the subject a new document is created under.
// Every id must be a string: they go into a Mongo $in filter.
export async function assertInSubject(user, Model, ids) {
  if (ids.some((id) => id != null && typeof id !== 'string')) {
    throw Response.json({ ok: false, error: 'معرّف غير صالح' }, { status: 400 });
  }
  if (user.role === 'admin') return;
  if (!user.subject) throw forbidden();

  const wanted = [...new Set(ids.filter(Boolean))];
  if (wanted.length === 0) return;

  await connectDB();
  const outside = await Model.exists({
    contentId: { $in: wanted },
    subjectId: { $ne: user.subject },
  });
  if (outside) throw forbidden();
}

// Standard response helpers - keeps route handlers clean.
export const ok = (data, extra = {}) =>
  Response.json({ ok: true, ...extra, data });

export const err = (message, status = 400) =>
  Response.json({ ok: false, error: message }, { status });
