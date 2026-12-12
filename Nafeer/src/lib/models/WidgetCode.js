import mongoose from 'mongoose';

// ─── WidgetCode: a new widget's files, held in Nafeer (docs/together.md C5) ──
// One per widget need. The developer who took the need writes the widget's
// four files here and runs them in the editor's sandboxed preview; the
// lesson's owner or the subject's lead tries it and accepts it (Need
// `decideNeed`). Nafeer never ships it: the owner downloads accepted widgets
// and adds them to Basheer by hand, then marks them added. Once a build
// carries it and `widgets:sync` brings it into the catalogue, lessons naming
// it may publish (docs/widgets.md §4).
//
//   draft     the developer is writing it (the need is taken)
//   submitted sent for review (the need is delivered)
//   accepted  the need was accepted: waiting for the owner to add it to Basheer
//   added     the owner added it to Basheer

export const CODE_STATUSES = ['draft', 'submitted', 'accepted', 'added'];

const Files = {
  html: { type: String, default: '' },
  js:   { type: String, default: '' },
  json: { type: String, default: '' },
  svg:  { type: String, default: '' },
};

const WidgetCodeSchema = new mongoose.Schema(
  {
    needId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Need', required: true, unique: true },
    name:      { type: String, required: true, index: true },
    subjectId: { type: String, required: true },
    lessonId:  { type: String, required: true, index: true },
    blockId:   { type: String, default: null },
    by:        { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    byName:    { type: String, default: '' },
    files:     Files,
    // What was sent for review each time, newest last (at most five), so a
    // reviewer sees what changed since the last round.
    submissions: [{ _id: false, at: { type: Date, default: Date.now }, files: Files }],
    status:    { type: String, enum: CODE_STATUSES, default: 'draft', index: true },
    acceptedAt: { type: Date, default: null },
    addedAt:   { type: Date, default: null },
    savedAt:   { type: Date, default: Date.now },
  },
  { collection: 'widget_code', versionKey: false }
);

export const WidgetCode = mongoose.models.WidgetCode || mongoose.model('WidgetCode', WidgetCodeSchema);
