import mongoose from 'mongoose';

// ─── A buddy pairing (docs/together.md C6) ────────────────────────────────────
// A newcomer and a volunteer from another subject, until the newcomer's first
// approved lesson. One open pairing per newcomer (`endedAt` null). Ended
// pairings stay: they are the «مرافق» seal's story and the moment's «بمرافقة».
//
//   endReason  first-lesson  the newcomer's first lesson was approved
//              ended         one of them ended it
//              replaced      the lead changed it, or the buddy was paused or left

const BuddySchema = new mongoose.Schema(
  {
    newcomerId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    buddyId:         { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    newcomerSubject: { type: String, default: '' },
    buddySubject:    { type: String, default: '' },
    startedAt:       { type: Date, default: Date.now },
    // Who paired them: null when matched automatically, else the lead.
    pairedBy:        { type: String, default: null },
    endedAt:         { type: Date, default: null },
    endReason:       { type: String, enum: ['', 'first-lesson', 'ended', 'replaced'], default: '' },
    endedBy:         { type: String, default: null },
    // The approved lesson that ended it, for the moment and the seal.
    lessonId:        { type: String, default: null },
    // The newcomer put the invitation to write about their buddy away.
    inviteDone:      { type: Boolean, default: false },
  },
  { collection: 'buddies', versionKey: false },
);

BuddySchema.index({ newcomerId: 1, endedAt: 1 });
BuddySchema.index({ buddyId: 1, endedAt: 1 });
BuddySchema.index({ endReason: 1, endedAt: -1 });

export const Buddy = mongoose.models.Buddy || mongoose.model('Buddy', BuddySchema);
