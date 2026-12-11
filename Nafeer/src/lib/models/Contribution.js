import mongoose from 'mongoose';

// ─── Contribution: work not tied to a lesson (docs/together.md C4) ───────────
// Outreach, testing the app, something else that helped: logged by the
// person in a few lines, confirmed by a lead or the owner, then shown on the
// profile and the certificate. Never edited after it is confirmed.

export const WORK_KINDS = ['outreach', 'testing', 'other'];

const ContributionSchema = new mongoose.Schema(
  {
    who:           { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true, index: true },
    whoName:       { type: String, default: '' },
    kind:          { type: String, enum: WORK_KINDS, required: true },
    text:          { type: String, required: true, maxlength: 400 },
    link:          { type: String, default: '' },
    status:        { type: String, enum: ['pending', 'confirmed', 'declined'], default: 'pending', index: true },
    decidedBy:     { type: String, default: '' },
    decidedByName: { type: String, default: '' },
    decidedAt:     { type: Date, default: null },
    at:            { type: Date, default: Date.now },
  },
  { collection: 'contributions', versionKey: false }
);

export const Contribution = mongoose.models.Contribution || mongoose.model('Contribution', ContributionSchema);
