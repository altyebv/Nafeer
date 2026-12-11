import mongoose from 'mongoose';

// ─── Testimonial (docs/together.md C2) ────────────────────────────────────────
// One sentence a colleague writes about another. It shows on the profile only
// once the person it is about approves it. One per writer per person; no
// ratings, no replies.

const TestimonialSchema = new mongoose.Schema(
  {
    fromId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    fromName:    { type: String, default: '' },
    fromSubject: { type: String, default: null },
    toId:        { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true, index: true },
    text:        { type: String, required: true, maxlength: 200 },
    status:      { type: String, enum: ['pending', 'approved', 'declined'], default: 'pending' },
    at:          { type: Date, default: Date.now },
    decidedAt:   { type: Date, default: null },
  },
  { collection: 'testimonials', versionKey: false }
);

TestimonialSchema.index({ fromId: 1, toId: 1 }, { unique: true });

export const Testimonial = mongoose.models.Testimonial || mongoose.model('Testimonial', TestimonialSchema);
