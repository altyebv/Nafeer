// ─── Question drafts ──────────────────────────────────────────────────────────
// The empty question every editor starts from, and the clean-up before a
// question is saved: shared by the quiz bank (QuizBankPage) and the lesson
// editor's quick add (LessonQuestionsPanel), so both save the same shape.
import { sanitiseMarkers } from '@/lib/markerUtils';
import { MARKER_SENTINEL, distractorsOf, markerIssues } from '@/lib/markerQuestion';
import { wordBank, wrongWords } from '@/lib/fillBlank';
import { optionList } from '@/lib/checkpoints';
import { withFormulaPoints } from '@/lib/questionPoints';

export const emptyQuestion = () => ({
  type: 'MCQ',
  textAr: '',
  textEn: null,
  correctAnswer: '',
  options: ['', '', '', ''],
  explanation: null,
  mistakeNote: null,
  optionNotes: [],
  acceptedAnswers: [],
  imageUrl: null,
  tableData: null,
  difficulty: 1,
  points: 1,
  estimatedSeconds: 60,
  cognitiveLevel: 'RECALL',
  source: 'ORIGINAL',
  sourceExamId: null,
  sourceDetails: null,
  sourceYear: null,
  feedEligible: true,
  unitId: null,
  lessonId: null,
  sectionId: null,
  isCheckpoint: false,
  conceptIds: [],
  markers: [],
  markerMode: null,
  image: null,
});

const cleanOptional = (value) => {
  if (typeof value !== 'string') return value ?? null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

export const normaliseQuestion = (draft) => {
  const normalised = {
    ...draft,
    textAr: draft.textAr.trim(),
    textEn: cleanOptional(draft.textEn),
    explanation: cleanOptional(draft.explanation),
    mistakeNote: cleanOptional(draft.mistakeNote || ''),
    acceptedAnswers: ['FILL_BLANK', 'SHORT_ANSWER'].includes(draft.type)
      ? (draft.acceptedAnswers || []).map((answer) => answer.trim()).filter(Boolean)
      : [],
    imageUrl: cleanOptional(draft.imageUrl),
    sourceDetails: cleanOptional(draft.sourceDetails),
    correctAnswer: draft.correctAnswer?.trim() || '',
    difficulty: Number(draft.difficulty) || 1,
    points: Number(draft.points) || 1,
    estimatedSeconds: Number(draft.estimatedSeconds) || 60,
  };

  // Pins belong to the two picture types; the answer of a marker question is
  // in its pins, so correctAnswer is the mode's sentinel (like MATCH_PAIRS).
  if (normalised.type === 'IMAGE_MARKER') {
    const mode = draft.markerMode === 'locate' ? 'locate' : 'label';
    normalised.markerMode = mode;
    normalised.correctAnswer = MARKER_SENTINEL[mode];
    normalised.options = mode === 'label' ? distractorsOf(draft) : null;
    normalised.markers = sanitiseMarkers(draft.markers).map((m) => ({
      ...m, label: m.label.trim(), answer: (m.answer || '').trim(),
    }));
  } else {
    normalised.markerMode = null;
    normalised.markers = normalised.type === 'FIGURE' ? sanitiseMarkers(draft.markers) : [];
  }
  if (!['IMAGE_MARKER', 'FIGURE'].includes(normalised.type)) normalised.image = null;

  if (normalised.type === 'MCQ' && Array.isArray(normalised.options)) {
    // A choice and its note travel together, so dropping a blank choice drops its note too.
    const kept = normalised.options
      .map((option, index) => ({ option: option.trim(), note: (draft.optionNotes?.[index] || '').trim() }))
      .filter((entry) => entry.option);
    normalised.options = kept.map((entry) => entry.option);
    // The right choice needs no note on why it is wrong.
    const notes = kept.map((entry) => (entry.option === normalised.correctAnswer ? '' : entry.note));
    normalised.optionNotes = notes.some(Boolean) ? notes : [];
  } else {
    normalised.optionNotes = [];
  }
  if (normalised.type === 'MATCH' && Array.isArray(normalised.options)) {
    normalised.options = normalised.options.filter((pair) => pair.right?.trim() && pair.left?.trim());
    normalised.correctAnswer = 'MATCH_PAIRS';
  }
  if (normalised.type === 'FILL_BLANK') {
    // The bank as the app shows it, the right word placed among the wrong ones (lib/fillBlank.js).
    const answer = normalised.correctAnswer;
    // A restored bank may still be the app's JSON string; optionList reads either.
    normalised.options = wordBank(answer, wrongWords(optionList(draft.options), answer));
  }
  if (normalised.type === 'ORDER' && Array.isArray(normalised.options)) {
    normalised.options = normalised.options.map((item) => item.trim()).filter(Boolean);
    normalised.correctAnswer = normalised.options.join(' | ');
  }

  return normalised;
};

// Whether the draft says what the right answer is, by its type.
export const hasAnswer = (form) => {
  if (form.type === 'IMAGE_MARKER') return markerIssues({ ...form, markers: sanitiseMarkers(form.markers) }).length === 0;
  if (form.type === 'MATCH') return Array.isArray(form.options) && form.options.some((pair) => pair.right?.trim() && pair.left?.trim());
  if (form.type === 'ORDER') return Array.isArray(form.options) && form.options.filter((item) => item?.trim()).length > 1;
  return form.correctAnswer?.trim().length > 0;
};

// A fresh draft of another type: keeps the text and the picture; pins only
// survive between the two picture types when they mean the same thing. The mark
// follows the new type unless the writer typed their own (lib/questionPoints.js).
export const draftForType = (form, type, cfg) => withFormulaPoints(form, {
  ...form,
  type,
  correctAnswer: type === 'IMAGE_MARKER' ? MARKER_SENTINEL.label : '',
  options: type === 'MCQ' ? ['', '', '', '']
    : type === 'MATCH' ? [{ right: '', left: '' }, { right: '', left: '' }]
      : type === 'ORDER' ? ['', '', '']
        : type === 'IMAGE_MARKER' ? [] : null,
  optionNotes: [],
  tableData: null,
  markerMode: type === 'IMAGE_MARKER' ? 'label' : null,
  markers: type === form.type ? form.markers : [],
  feedEligible: cfg?.feedEligible ?? form.feedEligible,
});
