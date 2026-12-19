import mongoose from 'mongoose';

// ─── Appeal ───────────────────────────────────────────────────────────────────
// A member contesting a lead's decision about them (docs/team-leads.md L5,
// lib/appeals.js): a lesson returned with comments, an intervention in their
// lesson, or a pause. The owner resolves it. Also a lead's request to the
// founder (kind 'request', walk 2026-12-18): what a lead can't settle alone,
// answered in the same place.

const AppealSchema = new mongoose.Schema(
  {
    subjectId:   { type: String, required: true, index: true },
    byId:        { type: String, required: true, index: true },
    byName:      { type: String, default: '' },
    kind:        { type: String, enum: ['return', 'intervention', 'pause', 'request'], required: true },
    targetId:    { type: String, default: '' },     // lesson contentId; the member for a pause; a request's topic
    targetLabel: { type: String, default: '' },
    againstName: { type: String, default: '' },     // the lead whose decision it is
    againstId:   { type: String, default: '' },     // and their id, to tell them (walk 2026-12-18)
    text:        { type: String, required: true, maxlength: 1000 },
    // Co-lead first (decided 2026-12-19): the subject's other lead decides,
    // and the founder only after APPEAL_LEAD_DAYS, on a second appeal, or
    // when there is no other lead. '' means the founder's.
    deciderId:   { type: String, default: '', index: true },
    deciderName: { type: String, default: '' },

    status:         { type: String, enum: ['open', 'upheld', 'dismissed'], default: 'open', index: true },
    resolution:     { type: String, default: '', maxlength: 1000 },
    resolvedByName: { type: String, default: '' },
    resolvedAt:     { type: Date, default: null },
  },
  { timestamps: true }
);

// One open appeal per member and thing, even on a double submit (stress race
// 'appeal'); lib/appeals.js turns the duplicate into its 409.
AppealSchema.index(
  { byId: 1, kind: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } },
);

export const Appeal = mongoose.models.Appeal || mongoose.model('Appeal', AppealSchema);
