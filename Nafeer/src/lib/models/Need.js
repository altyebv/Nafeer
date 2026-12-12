import mongoose from 'mongoose';

// ─── Need («نحتاج»): a small, specific ask on the board (docs/together.md C3) ─
// Tied to a lesson (and maybe one block of it), posted by a member or lead of
// its subject, taken by someone from any subject, delivered as a note and a
// link, then accepted by the subject's lead or the lesson's owner, who credits
// the helper on the lesson. Open → taken → delivered → accepted, or closed.
//
// An image request is not stored here until an illustrator takes it: the
// empty image block stays its source (lib/imageRequests.js).

// `image` is not posted: it is made when an illustrator takes an image request
// from the board (C4), and is delivered as an upload to the subject's library.
export const NEED_KINDS = ['language', 'check', 'example', 'widget', 'other', 'image'];
export const NEED_STATUSES = ['open', 'taken', 'delivered', 'accepted', 'closed'];

const NeedSchema = new mongoose.Schema(
  {
    kind:        { type: String, enum: NEED_KINDS, required: true },
    subjectId:   { type: String, required: true, index: true },
    lessonId:    { type: String, required: true, index: true },
    blockId:     { type: String, default: null },
    lessonTitle: { type: String, default: '' },
    text:        { type: String, required: true, maxlength: 400 },
    // A widget request's sketch or example: an http(s) link the author gave (C5).
    sketch:      { type: String, default: '' },
    // The skill that answers it (C4 matches people by it); null for "anyone".
    skill:       { type: String, default: null },
    status:      { type: String, enum: NEED_STATUSES, default: 'open', index: true },

    postedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    postedName:  { type: String, default: '' },
    takenBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null, index: true },
    takenName:   { type: String, default: '' },
    takenAt:     { type: Date, default: null },
    // What was delivered: a few lines and, if any, a link to the work.
    delivery:    { type: String, default: '', maxlength: 1000 },
    link:        { type: String, default: '' },
    // An image need's upload (Media.contentId), waiting in the subject's library.
    mediaId:     { type: String, default: null },
    deliveredAt: { type: Date, default: null },
    // Why it went back from delivered to taken, for the helper to read.
    returnNote:  { type: String, default: '', maxlength: 280 },
    acceptedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null },
    closedAt:    { type: Date, default: null },
    at:          { type: Date, default: Date.now },
  },
  { collection: 'needs', versionKey: false }
);

NeedSchema.index({ status: 1, at: -1 });

export const Need = mongoose.models.Need || mongoose.model('Need', NeedSchema);
