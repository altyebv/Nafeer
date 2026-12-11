import mongoose from 'mongoose';

// ─── Seal (أختام): an honour on a profile (docs/together.md C2) ───────────────
// Three kinds (lib/honours.js):
//   marks of the work   automatic, from facts; `auto: true`, `fromId: null`
//   seals from people   a colleague's «وسام…» with a line on why
//   marks of service    «من المؤسسين»; automatic too
// and the ijazah, a lead's word for a member's work in their subject.
// Never taken back; the person it is for can hide one.

const SealSchema = new mongoose.Schema(
  {
    kind:      { type: String, required: true },
    toId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true, index: true },
    fromId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null },
    fromName:  { type: String, default: '' },
    subjectId: { type: String, default: null },
    // Why: a giver's line, a lead's words, or the story of an automatic mark
    // («الخريطة ومقياس الرسم»).
    reason:    { type: String, default: '', maxlength: 280 },
    // What it is for: a lesson, a unit, a subject. Automatic marks are unique
    // per (kind, person, ref), so awarding them twice changes nothing.
    ref:       { type: String, default: '' },
    auto:      { type: Boolean, default: false },
    hidden:    { type: Boolean, default: false },
    at:        { type: Date, default: Date.now },
  },
  { collection: 'seals', versionKey: false }
);

SealSchema.index({ kind: 1, toId: 1, ref: 1 }, { unique: true, partialFilterExpression: { auto: true } });
SealSchema.index({ fromId: 1, at: -1 });

export const Seal = mongoose.models.Seal || mongoose.model('Seal', SealSchema);
