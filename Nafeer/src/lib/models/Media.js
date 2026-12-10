import mongoose from 'mongoose';
import { SUBJECT_IDS } from '@/shared/curriculum';

const MEDIA_TYPES = ['IMAGE', 'GIF'];

const MediaSchema = new mongoose.Schema(
  {
    contentId: { type: String, required: true, unique: true, index: true },
    subjectId: {
      type: String, required: true,
      validate: {
        validator: (v) => [...SUBJECT_IDS, 'common'].includes(v),
        message:   (props) => `${props.value} is not a valid subjectId`,
      },
      index: true,
    },
    filename:     { type: String, required: true, trim: true },
    path:         { type: String, required: true },
    url:          { type: String, required: true },
    mimeType:     { type: String, required: true },

    // Size after optimization (what's stored in Supabase)
    size:         { type: Number, required: true },
    // Size of the original upload before optimization (for analytics)
    originalSize: { type: Number, default: null },

    type:        { type: String, enum: MEDIA_TYPES, required: true },
    alt:         { type: String, default: '', trim: true },
    uploadedBy:  { type: String, required: true },

    // ── Upload requests (UI pass U6) ─────────────────────────────────────────
    // A contributor's upload waits as `pending` until a lead of the subject
    // (canReview) accepts it into the library or rejects it with a reason.
    // The library and the picker show only `approved`; records from before
    // requests existed have no status and count as approved.
    status:          { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
    title:           { type: String, default: '', trim: true, maxlength: 120 },   // a readable name
    lessonContentId: { type: String, default: null },                            // «لأي درس؟»
    note:            { type: String, default: '', trim: true, maxlength: 500 },   // a word for the lead
    submittedAt:     { type: Date, default: null },                               // set on (re)send; null = not a request
    review: {
      type: new mongoose.Schema({
        by:     { type: String, required: true },
        byName: { type: String, default: '' },
        at:     { type: Date, required: true },
        reason: { type: String, default: '' },
      }, { _id: false }),
      default: null,
    },
  },
  { timestamps: true }
);

MediaSchema.index({ subjectId: 1, type: 1, createdAt: -1 });
MediaSchema.index({ subjectId: 1, status: 1, submittedAt: 1 });
MediaSchema.index({ uploadedBy: 1, submittedAt: -1 });

export const Media =
  mongoose.models.Media || mongoose.model('Media', MediaSchema);
