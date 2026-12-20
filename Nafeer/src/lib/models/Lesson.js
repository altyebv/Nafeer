import mongoose from 'mongoose';
import { versioningFields } from './versioning';

// ─── Lesson ───────────────────────────────────────────────────────────────────
// Core content unit. Full versioning — lessons go through draft → review → approved.
// Sections and blocks are stored as separate documents, linked by lessonContentId.

const LessonSchema = new mongoose.Schema(
  {
    // Stable ID — e.g. 'PHYSICS_U1_L2' — never changes, referenced by Android
    contentId: {
      type: String,
      required: true,
      unique: true,
    },

    metadata: { type: mongoose.Schema.Types.Mixed, default: null },

    subjectId: {
      type: String,
      required: true,
      index: true,
    },

    unitContentId: {
      type: String,
      required: true,
      index: true,
    },

    title:            { type: String, required: true },
    order:            { type: Number, required: true },
    estimatedMinutes: { type: Number, default: 15 },
    // The fields the author set, of those Nafeer suggests (lib/basheerRules.js).
    chosen:           { type: [String], default: undefined },
    summary:          { type: String, default: null },

    // ── Contributor notes / review feedback ───────────────────────────────
    // Stored as subdocuments so they travel with the lesson.
    // notesCount is a denormalized total for fast list-view indicators.
    notesCount: { type: Number, default: 0 },
    notes: [
      {
        // text of the note
        text:       { type: String, required: true, trim: true },
        // author fields are denormalized so display never needs a lookup
        authorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null },
        authorName: { type: String, default: '' },
        authorRole: { type: String, enum: ['contributor', 'lead', 'admin'], default: 'contributor' },
        // 'comment'        — general note from any contributor
        // 'review_feedback'— written by admin when approving/rejecting
        // 'flag'           — marks something that needs attention
        // 'message'        — a word in the review conversation that is about
        //                    no one place (docs/review-conversation.md)
        noteType:   { type: String, enum: ['comment', 'review_feedback', 'flag', 'message'], default: 'comment' },
        // open → fixed (by the author) or dropped (by the reviewer, review
        // comments only). Who moved it last, and when (lib/review.js).
        state:       { type: String, enum: ['open', 'fixed', 'dropped'], default: 'open' },
        stateAt:     { type: Date, default: null },
        stateByName: { type: String, default: '' },
        createdAt:  { type: Date, default: Date.now },

        // ── Review comments (lib/review.js) ──
        // Where the comment applies, so the editor can take the contributor
        // straight there. `label` is a snapshot ("القسم 2 · النموذج") that
        // still reads correctly if the section is later renamed or removed.
        anchor: {
          kind:  { type: String, enum: ['lesson', 'meta', 'section', 'block', 'question', 'feed'], default: 'lesson' },
          id:    { type: String, default: null },
          label: { type: String, default: '' },
        },
        // The review round the comment belongs to; 0 for ordinary notes.
        round:          { type: Number, default: 0 },
        // The conversation under a review comment: the author answers instead
        // of (or as well as) fixing, the reviewer answers back.
        replies: [
          {
            authorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null },
            authorName: { type: String, default: '' },
            authorRole: { type: String, enum: ['contributor', 'lead', 'admin'], default: 'contributor' },
            text:       { type: String, required: true, trim: true },
            at:         { type: Date, default: Date.now },
          },
        ],
        // A disputed comment the reviewer handed to the platform owner.
        escalated: {
          at:     { type: Date, default: null },
          byName: { type: String, default: '' },
          byId:   { type: String, default: '' },
          // The founder answered or dropped it: no longer theirs to settle
          // (lib/review.js awaitsOwner).
          settledAt: { type: Date, default: null },
        },
      },
    ],

    // ── Review round trip (lib/review.js) ─────────────────────────────────
    // `status` keeps its four values; "returned" is a draft with
    // reviewState.returned set, so the export and the queue need no new state.
    reviewState: {
      returned:       { type: Boolean, default: false },
      round:          { type: Number,  default: 0 },
      returnedAt:     { type: Date,    default: null },
      returnedByName: { type: String,  default: '' },
      // The author's first touch after the return (lib/lessonAccess.js
      // markAnswered), for the founder's return-to-edit number.
      answeredAt:     { type: Date,    default: null },
      submittedAt:    { type: Date,    default: null },
    },

    // True while an approved lesson is being changed: releases ship its saved
    // approved version until the change is approved (lib/publishedCopy.js).
    revising: { type: Boolean, default: false },

    // Moves when content changes while the lesson waits for review
    // (lib/reviewStamp.js).
    contentRev: { type: Number, default: 0 },

    // When the current owner took it (lib/lessonAccess.js), so a fresh claim is
    // not reported as stuck (lib/api/leadInbox.js).
    claimedAt: { type: Date, default: null },

    // ── Lesson Variations ─────────────────────────────────────────────────
    // A variation is a lesson that is linked to another lesson (its parent).
    // The parent field is a contentId string (not an ObjectId ref) so it stays
    // stable and never needs populate — same pattern as unitContentId / sectionContentId.
    //
    // variation types:
    //   'alternative'  — different author or pedagogical approach
    //   'prerequisite' — foundation content to study before the parent
    //   'extension'    — deeper / more advanced content after the parent
    //   'simplified'   — easier version for struggling students
    parentLesson: {
      type:    String,
      default: null,
      index:   true,
    },
    variationType: {
      type:    String,
      enum:    ['alternative', 'prerequisite', 'extension', 'simplified', null],
      default: null,
    },
    variationNote: {
      type:    String,
      default: null,
      maxlength: 200,
    },

    // ── Within-unit lesson grouping (optional) ────────────────────────────
    // Presentational only — no effect on progress, analytics, or quiz logic.
    // All lessons sharing the same groupId within a unit are rendered under
    // a shared groupTitle sub-header in the Android app.
    groupId: {
      type:    String,
      default: null,
      index:   true,         // indexed so we can query all lessons of a group
    },
    groupTitle: {
      type:    String,
      default: null,
    },
    // JSON blob — reserved for future group-level data (description, icon, color…)
    // Currently stores { description: string } when set by contributors.
    groupMetadata: {
      type:    String,
      default: null,
    },

    // Who last opened the lesson in the editor, so the next person can be
    // told someone may be working on it. Written by the lesson GET, without
    // touching updatedAt or the version; never exported to the app.
    openedBy: {
      id:   { type: String, default: null },
      name: { type: String, default: null },
    },
    openedAt: { type: Date, default: null },

    // ── Ownership and credit (docs/team-leads.md, lib/credits.js) ─────────
    // `createdBy` stays the author forever. `ownerId` is who is responsible
    // for the lesson now — null means the author; it changes only on an
    // assignment or a lead's takeover. `credits` keeps everyone else who
    // worked on it, one entry per (contributor, kind).
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', default: null, index: true },

    // A lead's intervention (docs/team-leads.md L4, lib/lessonAccess.js):
    // while open, that lead may change this lesson as if it were theirs.
    // `startVersion` lets the close tell whether they changed anything.
    intervention: {
      type: new mongoose.Schema(
        {
          byId:         { type: String, required: true },
          byName:       { type: String, default: '' },
          category:     { type: String, enum: ['urgent', 'factual', 'inactive', 'other'], required: true },
          reason:       { type: String, required: true, maxlength: 500 },
          startedAt:    { type: Date, default: Date.now },
          until:        { type: Date, required: true },
          startVersion: { type: Number, default: 1 },
        },
        { _id: false }
      ),
      default: null,
    },
    credits: [
      {
        contributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
        name:          { type: String, default: '' },
        kind:          { type: String, enum: ['author', 'editor', 'reviewer', 'helper', 'developer'], required: true },
        at:            { type: Date, default: Date.now },
        _id: false,
      },
    ],

    ...versioningFields,
  },
  { timestamps: true }
);

LessonSchema.index({ subjectId: 1, unitContentId: 1, order: 1 });
LessonSchema.index({ subjectId: 1, status: 1 });
// «شارك في» on public profiles (lib/api/contributors.js getProfileLessons).
LessonSchema.index({ 'credits.contributorId': 1 });

export const Lesson =
  mongoose.models.Lesson || mongoose.model('Lesson', LessonSchema);
