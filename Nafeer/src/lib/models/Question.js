import mongoose from 'mongoose';
import { versioningFields } from './versioning';

// ─── Question ─────────────────────────────────────────────────────────────────
// An exam/quiz question in Basheer's Question Bank.
// Cross-referenced by lessonContentId, unitContentId, and conceptIds.
// Full versioning.

const QUESTION_TYPES = [
  'TRUE_FALSE', 'MCQ', 'FILL_BLANK', 'MATCH',
  'SHORT_ANSWER', 'EXPLAIN', 'LIST', 'TABLE',
  'FIGURE', 'COMPARE', 'ORDER', 'IMAGE_MARKER',
];

const QUESTION_SOURCES = [
  'MINISTRY_FINAL', 'MINISTRY_SEMIFINAL', 'SCHOOL_EXAM',
  'REVISION_SHEET', 'TEACHER_CONTRIB', 'ORIGINAL',
];

const COGNITIVE_LEVELS = ['RECALL', 'UNDERSTAND', 'APPLY', 'ANALYZE'];

const QuestionSchema = new mongoose.Schema(
  {
    contentId: {
      type: String,
      required: true,
      unique: true,
    },

    subjectId: {
      type: String,
      required: true,
      index: true,
    },

    type: {
      type: String,
      enum: QUESTION_TYPES,
      required: true,
      default: 'MCQ',
    },

    textAr:           { type: String, required: true },
    textEn:           { type: String, default: null },
    correctAnswer:    { type: String, required: true },
    options:          { type: mongoose.Schema.Types.Mixed, default: null },
    explanation:      { type: String, default: null },

    // ── Optional feedback and grading extras ────────────────────────────────
    // All three may be absent; the app falls back to the explanation alone.
    //   mistakeNote     — the usual mistake on this question ("الغلط وين؟" in
    //                     the app), shown after a wrong answer.
    //   optionNotes     — MCQ only: one note per choice, in the same order as
    //                     options, saying why that choice is wrong. '' = no note.
    //   acceptedAnswers — other spellings or forms that also count as right
    //                     (FILL_BLANK and SHORT_ANSWER), e.g. "331" and "٣٣١".
    mistakeNote:      { type: String, default: null },
    optionNotes:      { type: [String], default: [] },
    acceptedAnswers:  { type: [String], default: [] },
    imageUrl:         { type: String, default: null },
    tableData:        { type: mongoose.Schema.Types.Mixed, default: null },
    difficulty:       { type: Number, default: 1, min: 1, max: 5 },
    points:           { type: Number, default: 1 },
    estimatedSeconds: { type: Number, default: 60 },

    cognitiveLevel: {
      type: String,
      enum: COGNITIVE_LEVELS,
      default: 'RECALL',
    },

    source: {
      type: String,
      enum: QUESTION_SOURCES,
      default: 'ORIGINAL',
    },

    sourceExamContentId: { type: String, default: null },
    sourceDetails:       { type: String, default: null },
    sourceYear:          { type: Number, default: null },
    feedEligible:        { type: Boolean, default: false },
    // The fields the author set, of those Nafeer suggests (lib/basheerRules.js).
    // Absent on questions from before the authoring guide.
    chosen:              { type: [String], default: undefined },

    // Location links (contentIds)
    unitContentId:    { type: String, default: null, index: true },
    lessonContentId:  { type: String, default: null, index: true },
    conceptIds:       [{ type: String }],

    // ── Checkpoint fields ──────────────────────────────────────────────────
    // When isCheckpoint is true, this question guards a specific section gate
    // inside the lesson reader. sectionContentId is the section it belongs to.
    // Must mirror app QuestionEntity.sectionId / QuestionEntity.isCheckpoint.
    sectionContentId: { type: String, default: null, index: true },
    isCheckpoint:     { type: Boolean, default: false },

    // ── Interactive media markers (docs/question-markers.md) ───────────────
    // IMAGE_MARKER questions: markerMode says how they are answered —
    //   label   each pin's `answer` is picked from a bank (answers + options)
    //   locate  one pin, the target; a tap within `radius` is right
    // FIGURE questions may carry pins too, as labels only (no answer).
    // x, y: fractions of the image from its top-left, at the dot's centre.
    // radius: a fraction of the image's width. `image` keeps the picture's
    // size so that distance means the same across and down.
    markerMode: { type: String, enum: ['label', 'locate', null], default: null },
    image: {
      type: new mongoose.Schema({
        mediaId: { type: String, default: null },
        width:   { type: Number, default: null },
        height:  { type: Number, default: null },
      }, { _id: false }),
      default: null,
    },
    markers: {
      type: [
        {
          id:          { type: String, required: true },
          x:           { type: Number, required: true, min: 0, max: 1 },
          y:           { type: Number, required: true, min: 0, max: 1 },
          label:       { type: String, default: '' },
          description: { type: String, default: '' },
          answer:      { type: String, default: '' },
          radius:      { type: Number, default: null, min: 0, max: 1 },
        },
      ],
      default: [],
    },

    ...versioningFields,
  },
  { timestamps: true }
);

QuestionSchema.index({ subjectId: 1, type: 1 });
QuestionSchema.index({ subjectId: 1, lessonContentId: 1 });
QuestionSchema.index({ subjectId: 1, status: 1 });
QuestionSchema.index({ subjectId: 1, feedEligible: 1 });

export const Question =
  mongoose.models.Question || mongoose.model('Question', QuestionSchema);
