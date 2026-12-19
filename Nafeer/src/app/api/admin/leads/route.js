import { NextResponse, after } from 'next/server';
import { connectDB }         from '@/lib/db';
import { verifyAdminToken, adminLabel }  from '@/lib/adminAuth';
import { Contributor }       from '@/lib/models/Contributor';
import {
  DEFAULT_LEAD_PERMISSIONS, LEAD_PERMISSIONS, MAX_LEADS_PER_SUBJECT,
  normaliseLead, pickLeadPermissions, cleanCovers, MAX_COVERS,
} from '@/lib/leads';
import { notify } from '@/lib/notify';
import { SUBJECTS_BY_ID } from '@/shared/curriculum';
import { AuditError, recordAudit, validateAudit } from '@/lib/audit';
import { AuditEvent } from '@/lib/models/AuditEvent';
import { Appeal } from '@/lib/models/Appeal';
import { tellAppointed, tellRemoved } from '@/lib/leadChanges';

// ─── /api/admin/leads ─────────────────────────────────────────────────────────
// The owner appoints, adjusts and removes team leads (docs/team-leads.md).
// A lead leads the subject on their own record; at most MAX_LEADS_PER_SUBJECT
// active leads per subject. Every change goes to the audit log.
//
//   GET                                   → every active lead, with what each did
//                                           in the last 30 days (audit log) and
//                                           open appeals per subject
//   POST   { contributorId, ...perms }    → appoint (perms default per lib/leads.js)
//   PATCH  { contributorId, ...perms }    → change permissions
//   PATCH  { contributorId, covers: [subjectId] } → subjects this lead reviews
//                                           for when none of theirs can
//   DELETE { contributorId, reason }      → remove; credits and history stay

const LEAD_FIELDS = 'name username avatarUrl subject status lead stats.lastActiveAt';

const fail = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });

const actorOf = (admin) => ({
  id:   admin.id || 'admin',
  name: adminLabel(admin),
  kind: 'admin',
});

// A lead is current only while they are still in the subject they were
// appointed to (lib/leads.js normaliseLead).
const isCurrentLead = (c) => normaliseLead(c?.lead, c?.subject) !== null;

const permsOf = (c) => {
  const n = normaliseLead(c?.lead, c?.subject);
  return n ? Object.fromEntries(LEAD_PERMISSIONS.map((p) => [p, n[p]])) : null;
};

const shape = (c) => ({
  _id:       c._id,
  name:      c.name,
  username:  c.username,
  avatarUrl: c.avatarUrl,
  subject:   c.subject,
  since:     c.lead?.since || null,
  permissions: permsOf(c),
  covers:    normaliseLead(c?.lead, c?.subject)?.covers || [],
});

async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}

async function findContributor(contributorId) {
  if (typeof contributorId !== 'string' || !/^[a-f\d]{24}$/i.test(contributorId)) return null;
  return Contributor.findById(contributorId).select(LEAD_FIELDS).lean();
}

// ─── GET ──────────────────────────────────────────────────────────────────────
export async function GET() {
  const admin = await verifyAdminToken();
  if (!admin) return fail('Unauthorized', 401);

  await connectDB();
  const leads = (await Contributor.find({ 'lead.active': true })
    .select(LEAD_FIELDS).sort({ subject: 1, 'lead.since': 1 }).lean()).filter(isCurrentLead);

  // The overview (docs/team-leads.md L5): two aggregates over the audit log
  // and one over appeals, whatever the number of leads.
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const ids = leads.map((l) => String(l._id));
  const [counts, waits, appeals] = await Promise.all([
    ids.length ? AuditEvent.aggregate([
      { $match: { actorId: { $in: ids }, at: { $gte: since } } },
      { $group: { _id: { actor: '$actorId', action: '$action' }, n: { $sum: 1 } } },
    ]) : [],
    ids.length ? AuditEvent.aggregate([
      { $match: { actorId: { $in: ids }, at: { $gte: since }, action: { $in: ['lesson.approve', 'lesson.return'] }, 'meta.waitedMs': { $type: 'number' } } },
      { $group: { _id: '$actorId', avg: { $avg: '$meta.waitedMs' } } },
    ]) : [],
    Appeal.aggregate([{ $match: { status: 'open' } }, { $group: { _id: '$subjectId', n: { $sum: 1 } } }]),
  ]);

  const stats = Object.fromEntries(ids.map((id) => [id, { counts: {}, avgWaitHours: null }]));
  for (const c of counts) stats[c._id.actor].counts[c._id.action] = c.n;
  for (const w of waits) stats[w._id].avgWaitHours = Math.round(w.avg / 36e5 * 10) / 10;

  return NextResponse.json({
    ok: true,
    maxPerSubject: MAX_LEADS_PER_SUBJECT,
    leads: leads.map((l) => ({ ...shape(l), stats: stats[String(l._id)], lastActiveAt: l.stats?.lastActiveAt || null, awayUntil: l.lead?.awayUntil || null })),
    openAppeals: Object.fromEntries(appeals.map((a) => [a._id, a.n])),
  });
}

// ─── POST: appoint ────────────────────────────────────────────────────────────
export async function POST(request) {
  const admin = await verifyAdminToken();
  if (!admin) return fail('Unauthorized', 401);

  const body = await readBody(request);
  await connectDB();

  const c = await findContributor(body.contributorId);
  if (!c) return fail('المساهم غير موجود', 404);
  if (c.status !== 'approved') return fail('يجب أن يكون المساهم معتمداً أولاً');
  if (!c.subject) return fail('المساهم غير مرتبط بمادة');
  if (isCurrentLead(c)) return fail('المساهم قائد فريق بالفعل', 409);

  // Count, write, then check again: two appointments at once (a double click)
  // can both pass the count, and the later one steps back (stress lead-seats).
  // A lead since moved to another subject does not hold a seat here.
  const seated = await Contributor.countDocuments({
    subject: c.subject, 'lead.subject': c.subject, 'lead.active': true,
  });
  if (seated >= MAX_LEADS_PER_SUBJECT) {
    return fail(`لهذه المادة ${MAX_LEADS_PER_SUBJECT} قادة بالفعل — أزل أحدهم أولاً`, 409);
  }

  const perms = { ...DEFAULT_LEAD_PERMISSIONS, ...pickLeadPermissions(body) };
  const lead = {
    active: true,
    subject: c.subject,
    ...perms,
    since: new Date(),
    appointedBy: admin.username || '',
  };

  const updated = await Contributor.findByIdAndUpdate(
    c._id, { $set: { lead } }, { new: true, projection: LEAD_FIELDS },
  ).lean();

  const seats = await Contributor.find({ subject: c.subject, 'lead.subject': c.subject, 'lead.active': true })
    .sort({ 'lead.since': 1, _id: 1 }).select('_id').lean();
  if (!seats.slice(0, MAX_LEADS_PER_SUBJECT).some((s) => String(s._id) === String(c._id))) {
    await Contributor.updateOne({ _id: c._id }, { $set: { 'lead.active': false } });
    return fail(`لهذه المادة ${MAX_LEADS_PER_SUBJECT} قادة بالفعل — أزل أحدهم أولاً`, 409);
  }

  after(() => recordAudit(actorOf(admin), {
    action: 'lead.appoint',
    subjectId: c.subject,
    target: { kind: 'lead', id: c._id, label: c.name },
    meta: { permissions: perms },
  }));
  after(() => tellAppointed(c, perms, adminLabel(admin)).catch((e) => console.warn('[tellAppointed]', e.message)));

  return NextResponse.json({ ok: true, lead: shape(updated) }, { status: 201 });
}

// ─── PATCH: change permissions ────────────────────────────────────────────────
export async function PATCH(request) {
  const admin = await verifyAdminToken();
  if (!admin) return fail('Unauthorized', 401);

  const body = await readBody(request);
  if (Array.isArray(body.covers)) return setCovers(admin, body);
  const changes = pickLeadPermissions(body);
  if (!Object.keys(changes).length) return fail('لا توجد صلاحيات لتعديلها');

  await connectDB();
  const c = await findContributor(body.contributorId);
  if (!isCurrentLead(c)) return fail('هذا المساهم ليس قائد فريق', 404);

  const before = permsOf(c);
  const $set = Object.fromEntries(Object.entries(changes).map(([p, v]) => [`lead.${p}`, v]));
  const updated = await Contributor.findByIdAndUpdate(
    c._id, { $set }, { new: true, projection: LEAD_FIELDS },
  ).lean();

  after(() => recordAudit(actorOf(admin), {
    action: 'lead.update',
    subjectId: c.subject,
    target: { kind: 'lead', id: c._id, label: c.name },
    meta: { from: before, to: permsOf(updated) },
  }));

  return NextResponse.json({ ok: true, lead: shape(updated) });
}

// ─── PATCH covers: who reviews for whom (decided 2026-12-19) ──────────────────
// The founder decides which subjects a lead covers. Nothing is covered by
// default. The lead hears of a subject added or taken away.
async function setCovers(admin, body) {
  await connectDB();
  const c = await findContributor(body.contributorId);
  if (!isCurrentLead(c)) return fail('هذا المساهم ليس قائد فريق', 404);
  if (body.covers.some((s) => !SUBJECTS_BY_ID[s])) return fail('مادة غير معروفة');
  if (body.covers.length > MAX_COVERS) return fail(`يغطي القائد ${MAX_COVERS} مواد على الأكثر`);
  const covers = cleanCovers(body.covers, c.subject);
  const before = normaliseLead(c.lead, c.subject).covers;
  const updated = await Contributor.findByIdAndUpdate(
    c._id, { $set: { 'lead.covers': covers } }, { new: true, projection: LEAD_FIELDS },
  ).lean();

  const added = covers.filter((s) => !before.includes(s));
  const removed = before.filter((s) => !covers.includes(s));
  const name = (s) => SUBJECTS_BY_ID[s]?.nameAr || s;
  after(() => Promise.all([
    recordAudit(actorOf(admin), {
      action: 'lead.update', subjectId: c.subject,
      target: { kind: 'lead', id: c._id, label: c.name },
      meta: { covers: { from: before, to: covers } },
    }),
    (added.length || removed.length) && notify([c._id], {
      kind: 'lead.notice',
      title: added.length ? `المراجعة بالنيابة عن ${added.map(name).join(' و')} لك الآن` : `انتهت المراجعة بالنيابة عن ${removed.map(name).join(' و')}`,
      body: added.length
        ? 'حين لا يكون في المادة قائد متاح للمراجعة، تصلك دروسها في صندوق المراجعة موسومةً «بالنيابة». المراجعة فقط، لا إدارة الفريق.'
        : 'لن تصلك دروسها بعد الآن.',
      link: '/editor/lead', ref: `cover:${c._id}`, actorName: adminLabel(admin),
    }).catch((e) => console.warn('[cover notice]', e.message)),
  ]));

  return NextResponse.json({ ok: true, lead: shape(updated) });
}

// ─── DELETE: remove ───────────────────────────────────────────────────────────
// Turns the lead off. Their credits, stats and audit history stay.
export async function DELETE(request) {
  const admin = await verifyAdminToken();
  if (!admin) return fail('Unauthorized', 401);

  const body = await readBody(request);
  let reason;
  try {
    reason = validateAudit({ action: 'lead.remove', reason: body.reason });
  } catch (e) {
    if (e instanceof AuditError) return fail(e.message);
    throw e;
  }

  await connectDB();
  const c = await findContributor(body.contributorId);
  // Any active lead record can be turned off, including one left over from a
  // subject the contributor has since been moved away from.
  if (!c?.lead?.active) return fail('هذا المساهم ليس قائد فريق', 404);

  await Contributor.updateOne({ _id: c._id }, { $set: { 'lead.active': false } });

  after(() => recordAudit(actorOf(admin), {
    action: 'lead.remove',
    subjectId: c.subject,
    target: { kind: 'lead', id: c._id, label: c.name },
    reason,
    meta: { permissions: permsOf(c), subject: c.lead.subject },
  }));
  after(() => tellRemoved(c, adminLabel(admin)).catch((e) => console.warn('[tellRemoved]', e.message)));

  return NextResponse.json({ ok: true });
}
