import mongoose from 'mongoose';

// ─── Bridge («جسر»): two concepts of two subjects that meet (C3) ──────────────
// Anyone proposes one with a line on how they meet; it stands only once the
// lead of the other subject (`to`) accepts. Kept in Nafeer: nothing of it
// ships to the app until the contract carries related concepts.

const BridgeSchema = new mongoose.Schema(
  {
    fromSubject:  { type: String, required: true },
    fromConcept:  { type: String, required: true },
    fromTitle:    { type: String, default: '' },
    toSubject:    { type: String, required: true, index: true },
    toConcept:    { type: String, required: true },
    toTitle:      { type: String, default: '' },
    note:         { type: String, default: '', maxlength: 280 },
    status:       { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending', index: true },
    proposedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    proposedName: { type: String, default: '' },
    decidedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null },
    decidedAt:    { type: Date, default: null },
    at:           { type: Date, default: Date.now },
  },
  { collection: 'bridges', versionKey: false }
);

// One proposal per pair, whichever way round it was put.
BridgeSchema.index({ fromConcept: 1, toConcept: 1 }, { unique: true });

export const Bridge = mongoose.models.Bridge || mongoose.model('Bridge', BridgeSchema);
