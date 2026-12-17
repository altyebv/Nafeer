import mongoose from 'mongoose';

// ─── Notification (docs/notifications.md N0) ──────────────────────────────────
// One line in a member's inbox: something a person did that concerns them, or
// something waiting on them. Written by lib/notify.js only.
//
// Unread is not stored per row: a row is unread when `at` is newer than the
// recipient's `Contributor.notifSeenAt`, so opening the inbox is one write.
//
// Rows about the same thing collapse: a new one with the same `to + kind + ref`
// while the last is still unread updates that row and bumps `count`
// ("3 ملاحظات على «الخرائط»"), instead of stacking.

export const NOTIFICATION_DAYS = 90;

const NotificationSchema = new mongoose.Schema(
  {
    to:        { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    kind:      { type: String, required: true },
    title:     { type: String, required: true, maxlength: 120 },
    body:      { type: String, default: '', maxlength: 280 },
    link:      { type: String, default: '' },
    actorName: { type: String, default: '' },
    // What it is about (a lesson's contentId, a need's id…). Null: never collapses.
    ref:       { type: String, default: null },
    count:     { type: Number, default: 1 },
    at:        { type: Date, default: Date.now },
  },
  { collection: 'notifications', versionKey: false }
);

NotificationSchema.index({ to: 1, at: -1 });
NotificationSchema.index({ to: 1, kind: 1, ref: 1 });
// Gone after 90 days; `at` moves forward when a row collapses.
NotificationSchema.index({ at: 1 }, { expireAfterSeconds: NOTIFICATION_DAYS * 24 * 60 * 60 });

export const Notification = mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
