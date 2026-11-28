import mongoose from 'mongoose';
import { Contributor } from '@/lib/models/Contributor';
import { ContributorActivity } from '@/lib/models/ContributorActivity';
import { PUBLIC_FILTER } from '@/lib/api/contributors';
import { WEEK_TYPES } from '@/lib/subjectWeekText';

// ─── The subject's week, for the dashboard's «نبنيها معاً» card ───────────────
// Who is on the team and what they did in the last seven days, counted from
// the activity log. Rides on the dashboard's one request
// (/api/contributors/activity): two cheap reads, no new endpoint.

const DAY_MS = 86_400_000;
const FACES = 5;
const EVENTS = 5;

export async function subjectWeek(subjectId, meId) {
  if (!subjectId) return null;
  const members = await Contributor
    .find({ ...PUBLIC_FILTER, subject: subjectId }, 'name avatarUrl lead')
    .sort({ createdAt: 1 })
    .lean();
  if (!members.length) return { members: 0, faces: [], lead: null, events: [] };

  const me = meId ? String(meId) : null;
  const byId = new Map(members.map((m) => [String(m._id), m]));
  const since = new Date(Date.now() - 7 * DAY_MS);

  const rows = await ContributorActivity.aggregate([
    { $match: {
      contributorId: { $in: members.map((m) => new mongoose.Types.ObjectId(String(m._id))) },
      createdAt: { $gte: since },
      type: { $in: WEEK_TYPES },
    } },
    { $group: { _id: { c: '$contributorId', t: '$type' }, n: { $sum: 1 }, at: { $max: '$createdAt' } } },
    { $sort: { at: -1 } },
    { $limit: EVENTS },
  ]);

  const lead = members.find((m) => m.lead?.active && m.lead?.subject === subjectId);
  // The member first, then whoever was active this week, then the rest.
  const active = new Set(rows.map((r) => String(r._id.c)));
  const faces = [...members]
    .sort((a, b) => (String(b._id) === me) - (String(a._id) === me)
      || active.has(String(b._id)) - active.has(String(a._id)))
    .slice(0, FACES)
    .map((m) => ({ name: m.name, avatarUrl: m.avatarUrl || null, me: String(m._id) === me }));

  return {
    members: members.length,
    lead: lead ? lead.name : null,
    faces,
    events: rows.map((r) => {
      const id = String(r._id.c);
      return { name: byId.get(id)?.name || '', me: id === me, type: r._id.t, n: r.n, at: r.at };
    }),
  };
}
