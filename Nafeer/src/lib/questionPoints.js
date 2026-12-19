// ─── Question marks («الدرجة») ────────────────────────────────────────────────
// The mark a question starts with: its level times a weight for its type. The
// same rule as the app's QuestionPointsMatrix (QuestionClassification.kt).
// It is only a starting value: a writer can type another mark, such as the one
// a past paper gave the question, and from then on the mark is theirs.
//
// Difficulty is stored 1–5 and picked as 2, 3 or 4 (QuestionForm's LEVELS), so
// it is read here as three levels: easy 1, medium 2, hard 3.

const WEIGHT = {
  // Picking an answer
  TRUE_FALSE: 1,
  MCQ: 1,
  // Recalling a set or an order
  FILL_BLANK: 1.5,
  ORDER: 1.5,
  LIST: 1.5,
  MATCH: 1.5,
  // Writing or reasoning
  SHORT_ANSWER: 2,
  EXPLAIN: 2,
  COMPARE: 2,
  TABLE: 2,
  FIGURE: 2,
  // Goes to the app as a FIGURE question (lib/appExport.js), so weighs the same.
  IMAGE_MARKER: 2,
};

const levelOf = (difficulty) => {
  const d = Number(difficulty) || 1;
  return d <= 2 ? 1 : d === 3 ? 2 : 3;
};

/** The formula's mark for a question of this difficulty and type. */
export const pointsFor = (difficulty, type) =>
  Math.ceil(levelOf(difficulty) * (WEIGHT[type] ?? 1));

/** Whether the question's mark is still the formula's, not one the writer typed. */
export const followsFormula = (question) =>
  (Number(question.points) || 1) === pointsFor(question.difficulty, question.type);

/**
 * The next draft, with its mark moved along when the difficulty or type changed
 * and the mark was still the formula's. A mark the writer typed stays.
 */
export const withFormulaPoints = (previous, next) =>
  followsFormula(previous) ? { ...next, points: pointsFor(next.difficulty, next.type) } : next;
