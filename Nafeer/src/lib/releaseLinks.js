// ─── Only links that resolve ──────────────────────────────────────────────────
// Basheer's database refuses a link to something it does not have, and one bad
// link rejects a whole subject (concepts, tags, lessons, sections and questions
// are foreign keys there). So a release carries a link only when its target is
// in the same release. What cannot do without its target waits for it:
//   a feed card for its concept, a lesson for its unit, a checkpoint question
//   for its section.
//
// A document that had a link taken out gets a different version token, so it is
// sent again, link and all, by the release that first includes the target.
//
// Pure. Takes and returns database documents.

import { metadataObject, questionGoesToApp } from '@/lib/appExport';
import { listWithKnownConcepts } from '@/lib/listItems';

const ids = (docs) => new Set(docs.map((d) => d.contentId));
const stamp = (d) => new Date(d.updatedAt || d.createdAt || 0).toISOString();

// `doc` with each named link field cut to the targets that exist. What was cut is
// recorded in `report` under `kind` and `label`.
function trim(doc, links, report, kind, label) {
  const changes = {};
  const dropped = [];
  for (const [field, targets] of Object.entries(links)) {
    const value = doc[field];
    if (Array.isArray(value)) {
      const kept = value.filter((id) => targets.has(id));
      if (kept.length === value.length) continue;
      changes[field] = kept;
      dropped.push(...value.filter((id) => !targets.has(id)));
    } else if (value && !targets.has(value)) {
      changes[field] = null;
      dropped.push(value);
    }
  }
  if (!dropped.length) return doc;
  report.push({ kind, id: doc.contentId, label, missing: dropped });
  return { ...doc, ...changes, updatedAt: `${stamp(doc)}|-${dropped.join(',')}` };
}

// A list's items carry their concept links inside its content (lib/listItems.js).
// The app does not refuse an unknown one, but the item would be underlined and
// open nothing, so it goes out without the link, reported like any other.
function trimListItems(block, conceptIds, report, label) {
  if (block.type !== 'LIST') return block;
  const { content, dropped } = listWithKnownConcepts(block.content, metadataObject(block.metadata), conceptIds);
  if (!dropped.length) return block;
  report.push({ kind: 'block', id: block.contentId, label, missing: dropped });
  return { ...block, content, updatedAt: `${stamp(block)}|-${dropped.join(',')}` };
}

export function closeReferences({
  units = [], lessons = [], sections = [], blocks = [], concepts = [], tags = [],
  questions = [], exams = [], feedItems = [],
}) {
  const unitIds = ids(units);
  const tagIds = ids(tags);
  const conceptIds = ids(concepts);
  const omitted = [];
  const short = (text) => String(text || '').slice(0, 60);
  const holdBack = (kind, doc, label, missing) => omitted.push({ kind, id: doc.contentId, label, missing: [missing], held: true });

  const keptLessons = lessons.filter((l) => unitIds.has(l.unitContentId));
  lessons.filter((l) => !unitIds.has(l.unitContentId)).forEach((l) => holdBack('lesson', l, l.title, l.unitContentId));
  const lessonIds = ids(keptLessons);
  const keptSections = sections
    .filter((s) => lessonIds.has(s.lessonContentId))
    .map((s) => trim(s, { conceptIds }, omitted, 'section', s.title));
  const sectionIds = ids(keptSections);
  const sectionTitle = new Map(keptSections.map((s) => [s.contentId, s.title]));

  const keptQuestions = questions
    // A checkpoint ships unapproved only as part of its section.
    .filter((q) => !q.isCheckpoint || !q.sectionContentId || sectionIds.has(q.sectionContentId))
    // A pool question keeps its unit, lesson and section as written: the app
    // holds them as soft links, and the question joins its lesson when that
    // lesson reaches the device. The pool publish (lib/publishPool.js) sends
    // them the same way, so both publishes agree on each question.
    .map((q) => trim(q, q.isCheckpoint
      ? { conceptIds, unitContentId: unitIds, lessonContentId: lessonIds, sectionContentId: sectionIds }
      : { conceptIds },
    omitted, 'question', short(q.textAr)));
  const questionIds = ids(keptQuestions.filter(
    (q) => (q.status === 'approved' || q.isCheckpoint) && questionGoesToApp(q),
  ));

  feedItems.filter((f) => !conceptIds.has(f.conceptContentId))
    .forEach((f) => holdBack('feedItem', f, short(f.contentAr), f.conceptContentId));

  return {
    units,
    tags,
    lessons: keptLessons,
    sections: keptSections,
    blocks: blocks.filter((b) => sectionIds.has(b.sectionContentId))
      .map((b) => trim(b, { conceptRef: conceptIds }, omitted, 'block', sectionTitle.get(b.sectionContentId)))
      .map((b) => trimListItems(b, conceptIds, omitted, sectionTitle.get(b.sectionContentId))),
    concepts: concepts.map((c) => trim(c, { tagIds }, omitted, 'concept', c.titleAr)),
    questions: keptQuestions,
    exams: exams.map((e) => trim(e, { questionContentIds: questionIds }, omitted, 'exam', e.titleAr)),
    feedItems: feedItems.filter((f) => conceptIds.has(f.conceptContentId)),
    omitted,
  };
}
