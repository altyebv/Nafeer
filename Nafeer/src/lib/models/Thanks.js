import mongoose from 'mongoose';

// ─── Thanks (docs/together.md C0) ─────────────────────────────────────────────
// A colleague's «شكراً على هذا» on a piece of work: a block, a section, or a
// moment in «المسيرة» (C1). One per person per target, no replies. It reaches
// whoever made the piece (`toIds`, never the sender), who can hide it.
//
// `target.id` is the block's or section's contentId, or the moment's id in
// the community snapshot (lib/community.js).

const ThanksSchema = new mongoose.Schema(
  {
    fromId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    fromName: { type: String, default: '' },
    fromSubject: { type: String, default: null },
    toIds:    { type: [mongoose.Schema.Types.ObjectId], default: [], index: true },
    target: {
      kind:      { type: String, enum: ['block', 'section', 'moment'], required: true },
      id:        { type: String, required: true },
      lessonId:  { type: String, default: null },
      subjectId: { type: String, default: null },
      // A few words of what was thanked, so the card can quote it without
      // reading the block back.
      label:     { type: String, default: '' },
    },
    text:   { type: String, default: '', maxlength: 140 },
    hidden: { type: Boolean, default: false },
    at:     { type: Date, default: Date.now },
  },
  { collection: 'thanks', versionKey: false }
);

ThanksSchema.index({ fromId: 1, 'target.kind': 1, 'target.id': 1 }, { unique: true });
ThanksSchema.index({ toIds: 1, at: -1 });
ThanksSchema.index({ 'target.kind': 1, 'target.id': 1 });

export const Thanks = mongoose.models.Thanks || mongoose.model('Thanks', ThanksSchema);
