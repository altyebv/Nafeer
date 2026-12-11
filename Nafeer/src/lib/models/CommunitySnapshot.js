import mongoose from 'mongoose';

// ─── The shared picture (docs/together.md C1) ─────────────────────────────────
// One document, rebuilt by lib/community.js: on the daily cron, after a lesson
// is approved, and when a reader finds it older than an hour. Dashboards and
// «المسيرة» read it whole; nothing counts on a page load.

export const SNAPSHOT_ID = 'community';

const CommunitySnapshotSchema = new mongoose.Schema(
  {
    _id: { type: String, default: SNAPSHOT_ID },
    builtAt: { type: Date, default: null },
    // Book order (shared/curriculum.js), only subjects with a plan.
    subjects: [{ _id: false, id: String, name: String, approved: Number, planned: Number }],
    week: {
      lessons:  { type: Number, default: 0 },
      subjects: { type: Number, default: 0 },
      joined:   { type: Number, default: 0 },
    },
    // Last 30 days, newest first. `people` are who a 👏 reaches.
    moments: [{
      _id: false,
      id: String, kind: String, text: String, subjectId: String,
      at: Date, people: [String], claps: { type: Number, default: 0 },
    }],
    // A lead's one line about their team (an announcement marked for here).
    leadLines: [{ _id: false, id: String, text: String, by: String, subjectId: String, at: Date }],
  },
  { collection: 'community_snapshot', versionKey: false }
);

export const CommunitySnapshot =
  mongoose.models.CommunitySnapshot || mongoose.model('CommunitySnapshot', CommunitySnapshotSchema);
