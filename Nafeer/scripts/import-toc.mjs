// Pre-fill a subject's units and lessons from its book's table of contents
// (scripts/toc/<SUBJECT>.txt). One TOC topic is one lesson; a chapter becomes
// the lessons' groupTitle. Lessons are created as drafts, so nothing empty
// reaches the app. Ids follow lib/curriculumIds.js: never a reused number.
//
// The TOC is the source of truth. A unit or lesson already there is renamed to
// the book's title; an untouched placeholder the TOC does not use is deleted,
// and a unit once it is empty. Anything with content is kept and reported. A unit's
// old placeholder lessons («الدرس 3») take the TOC titles in order, keeping
// their ids, before any new lesson is made. Units match by title; when the
// book's wording differs from Nafeer's, `## Title [SUBJECT_U2]` in the TOC ties
// the unit to that id and renames it. Check "In Nafeer but not in the TOC"
// in every dry run: a unit listed there usually needs such a tie.
//
// --apply refuses to run when the Firestore manifest cannot be read, since the
// published ids could then be reused. --no-manifest overrides that, for a
// subject known never to have been published.
//
//   npm run toc:import -- ENGINEERING_SCI              dev database, show the plan
//   npm run toc:import -- ENGINEERING_SCI --apply      dev database, write it
//   npm run toc:import:prod -- ENGINEERING_SCI         live database, show the plan
//   npm run toc:import:prod -- ENGINEERING_SCI --apply live database, write it

import nextEnv from '@next/env';
import { readFileSync } from 'node:fs';

nextEnv.loadEnvConfig(process.cwd());
const apply = process.argv.includes('--apply');
const noManifest = process.argv.includes('--no-manifest');
const subjectId = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!subjectId) { console.error('Usage: toc:import -- <SUBJECT_ID> [--apply]'); process.exit(1); }

const { connectDB } = await import('@/lib/db');
const { Unit } = await import('@/lib/models/Unit');
const { Lesson } = await import('@/lib/models/Lesson');
const { initialChangelog } = await import('@/lib/models/versioning');
const { ensureSystemSeedContributor } = await import('@/lib/SeedActor');
const { openSubject } = await import('@/lib/api/subject');
const { nextUnitNumber, nextLessonNumber, publishedIds } = await import('@/lib/curriculumIds');
const { SUBJECTS_BY_ID } = await import('@/shared/curriculum');
const { getManifest } = await import('@/lib/FirebaseAdmin');
const { default: mongoose } = await import('mongoose');

if (!SUBJECTS_BY_ID[subjectId]) { console.error(`"${subjectId}" is not in the subject list.`); process.exit(1); }

// ── Parse ──────────────────────────────────────────────────────────────────────
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const toc = [];
let unit = null, group = null, book = null;
const withId = (s) => s.match(/^(.*?)\s*(?:\[([A-Z0-9_]+)\])?$/);
for (const [i, raw] of readFileSync(`scripts/toc/${subjectId}.txt`, 'utf8').split(/\r?\n/).entries()) {
  const line = raw.trim();
  if (!line || line.startsWith('# ')) continue;
  if (line.startsWith('@ ')) {
    // `@ الكتاب الأول [SUBJECT_BOOK1]` puts the units after it under a book divider.
    const m = withId(line.slice(2));
    if (!m[2]) throw new Error(`line ${i + 1}: a book needs an id, e.g. @ الكتاب الأول [${subjectId}_BOOK1]`);
    book = { id: m[2], title: norm(m[1]), count: 0 };
  } else if (line.startsWith('## ')) {
    // `## Title [SUBJECT_U2]` ties the unit to an existing one whose title differs.
    const m = withId(line.slice(3));
    toc.push(unit = {
      title: norm(m[1]), bindTo: m[2] || null, groups: [], lessons: [],
      book: book ? { bookId: book.id, bookTitle: book.title, bookOrder: ++book.count } : null,
    });
    group = null;
  }
  else if (line === '###') group = null; // a bare ### ends the group: the lessons after it have none
  else if (line.startsWith('### ')) { if (!unit) throw new Error(`line ${i + 1}: a chapter before any unit`); unit.groups.push(group = norm(line.slice(4))); }
  else if (line.startsWith('- ')) {
    if (!unit) throw new Error(`line ${i + 1}: a lesson before any unit`);
    // `- Title [SUBJECT_U1_L4]` ties the lesson to an existing one and renames it.
    const m = withId(line.slice(2));
    unit.lessons.push({ title: norm(m[1]), bindTo: m[2] || null, groupTitle: group, groupNo: group ? unit.groups.length : null });
  } else throw new Error(`line ${i + 1}: not a unit, chapter or lesson: ${line}`);
}

// ── Plan ───────────────────────────────────────────────────────────────────────
await connectDB();
console.log(`Database: ${mongoose.connection.name} · ${subjectId}\n`);

let manifestOk = true;
try { await getManifest(); } catch (err) {
  manifestOk = false;
  console.log(`!! Firestore manifest unreadable (${err.message}): published ids are not checked.\n`);
}

const [units, lessons, pubUnits, pubLessons] = await Promise.all([
  Unit.find({ subjectId }).select('contentId title order bookId bookTitle bookOrder').sort({ order: 1 }).lean(),
  Lesson.find({ subjectId }).select('contentId title unitContentId order status').sort({ order: 1 }).lean(),
  publishedIds(subjectId, 'UNIT'),
  publishedIds(subjectId, 'LESSON'),
]);
// Loose key for matching titles: «الدوال و النهايات» = «الدوال والنهايات»,
// «الإحتمالات» = «الاحتمالات», diacritics and tatweel ignored.
const key = (s) => norm(s)
  .replace(/[ً-ْـ]/g, '')
  .replace(/[إأآ]/g, 'ا')
  .replace(/[()[\]«»"'.,:،؛–-]/g, ' ')   // punctuation: «(مشكلات عالمية)» = «مشكلات عالمية»
  .replace(/\s+/g, ' ').trim()
  .replace(/(^|\s)و\s+/g, '$1و');

// Which existing unit each TOC unit is: an explicit [ID], else the same title,
// else the unclaimed unit at the same position (placeholders follow the book).
const claimed = new Set();
for (const u of toc) {
  if (!u.bindTo) continue;
  u.match = units.find((x) => x.contentId === u.bindTo);
  if (!u.match) throw new Error(`[${u.bindTo}] is not a unit of ${subjectId}`);
  claimed.add(u.match.contentId);
}
for (const u of toc) {
  if (u.match) continue;
  u.match = units.find((x) => !claimed.has(x.contentId) && key(x.title) === key(u.title));
  if (u.match) claimed.add(u.match.contentId);
}
toc.forEach((u, i) => {
  const same = units[i];
  if (u.match || !same || claimed.has(same.contentId)) return;
  u.match = same; u.byPosition = true;
  claimed.add(same.contentId);
});
let unitNo = nextUnitNumber(subjectId, units.map((u) => u.contentId), pubUnits);
let lessonNo = nextLessonNumber(subjectId, lessons.map((l) => l.contentId), pubLessons);

const PLACEHOLDER = /^الدرس \d+$/;
const newUnits = [], newLessons = [], renames = [], unitRenames = [], seenUnits = new Set(), seenLessons = new Set();
for (const u of toc) {
  const bound = u.match;
  let unitId = bound?.contentId;
  const inBook = u.book ? `  [${u.book.bookTitle} ${u.book.bookOrder}]` : '';
  const set = {};
  if (bound && norm(bound.title) !== u.title) set.title = u.title;
  if (bound && u.book) for (const [k, v] of Object.entries(u.book)) if (bound[k] !== v) set[k] = v;
  if (bound && Object.keys(set).length) {
    unitRenames.push({ contentId: unitId, set });
    const what = set.title ? `${bound.title} → ${u.title}` : u.title;
    console.log(`~ ${unitId}  ${what}${inBook}${u.byPosition ? '  (matched by position)' : ''}`);
  } else if (unitId) console.log(`= ${unitId}  ${u.title}${inBook}  (already there)`);
  else {
    unitId = `${subjectId}_U${unitNo}`;
    newUnits.push({ contentId: unitId, subjectId, title: u.title, order: unitNo, targetLessons: u.lessons.length, ...u.book });
    console.log(`+ ${unitId}  ${u.title}${inBook}  (${u.lessons.length} lessons)`);
    unitNo += 1;
  }
  seenUnits.add(unitId);
  const placeholders = lessons.filter((l) => l.unitContentId === unitId && PLACEHOLDER.test(norm(l.title)));
  let lastGroup;
  for (const l of u.lessons) {
    if (l.groupTitle !== lastGroup) { if (l.groupTitle) console.log(`    · ${l.groupTitle}`); lastGroup = l.groupTitle; }
    // Same title in this unit first (books repeat «تمهيد»), then anywhere; each once.
    const free = (x) => !seenLessons.has(x.contentId) && key(x.title) === key(l.title);
    if (l.bindTo) {
      const tied = lessons.find((x) => x.contentId === l.bindTo);
      if (!tied) throw new Error(`[${l.bindTo}] is not a lesson of ${subjectId}`);
      seenLessons.add(tied.contentId);
      if (norm(tied.title) === l.title) console.log(`    = ${tied.contentId}  ${l.title}  (already there)`);
      else {
        renames.push({ contentId: tied.contentId, from: tied.title, title: l.title, groupId: l.groupNo ? `G${l.groupNo}` : null, groupTitle: l.groupTitle });
        console.log(`    ~ ${tied.contentId}  ${tied.title} → ${l.title}  (${tied.status})`);
      }
      continue;
    }
    const found = lessons.find((x) => x.unitContentId === unitId && free(x)) || lessons.find(free);
    if (found) {
      seenLessons.add(found.contentId);
      const where = found.unitContentId === unitId ? '' : `, in ${found.unitContentId}`;
      console.log(`    = ${found.contentId}  ${l.title}  (already there${where})`);
      continue;
    }
    const groupId = l.groupNo ? `G${l.groupNo}` : null;
    const slot = placeholders.shift();
    if (slot) {
      seenLessons.add(slot.contentId);
      renames.push({ contentId: slot.contentId, from: slot.title, title: l.title, groupId, groupTitle: l.groupTitle });
      console.log(`    ~ ${slot.contentId}  ${slot.title} → ${l.title}  (${slot.status})`);
      continue;
    }
    const contentId = `${unitId}_L${lessonNo}`;
    newLessons.push({
      contentId, subjectId, unitContentId: unitId, title: l.title, order: lessonNo,
      groupId, groupTitle: l.groupTitle, status: 'draft',
    });
    console.log(`    + ${contentId}  ${l.title}`);
    lessonNo += 1;
  }
}

// The TOC is the source of truth: what it lacks goes, but only an untouched
// placeholder (a «الدرس N» draft with no sections or questions), and a unit
// only once nothing is left in it. Anything with content is reported instead.
const extraUnits = units.filter((u) => !seenUnits.has(u.contentId));
const extraLessons = lessons.filter((l) => !seenLessons.has(l.contentId));
const { Section } = await import('@/lib/models/Section');
const { Question } = await import('@/lib/models/Question');
const ids = extraLessons.map((l) => l.contentId);
const [withSections, withQuestions] = await Promise.all([
  Section.distinct('lessonContentId', { lessonContentId: { $in: ids } }),
  Question.distinct('lessonContentId', { lessonContentId: { $in: ids } }),
]);
const used = new Set([...withSections, ...withQuestions]);
const dropLessons = extraLessons.filter((l) => PLACEHOLDER.test(norm(l.title)) && l.status === 'draft' && !used.has(l.contentId));
const kept = extraLessons.filter((l) => !dropLessons.includes(l));
const dropUnits = extraUnits.filter((u) => !kept.some((l) => l.unitContentId === u.contentId));
for (const u of dropUnits) console.log(`- ${u.contentId}  ${u.title}  (not in the TOC)`);
for (const l of dropLessons) console.log(`- ${l.contentId}  ${l.title}  (unused placeholder)`);
const keptUnits = extraUnits.filter((u) => !dropUnits.includes(u));
if (keptUnits.length || kept.length) {
  console.log('\nNot in the TOC but has content (kept; move or delete by hand):');
  for (const u of keptUnits) console.log(`  ${u.contentId}  ${u.title}`);
  for (const l of kept) console.log(`  ${l.contentId}  ${l.title}`);
}

console.log(`\nAdd ${newUnits.length} unit(s), ${newLessons.length} draft lesson(s); rename ${renames.length} placeholder(s); update ${unitRenames.length} unit(s); delete ${dropLessons.length} placeholder(s), ${dropUnits.length} unit(s).`);

// ── Write ──────────────────────────────────────────────────────────────────────
const anything = newUnits.length || newLessons.length || renames.length || unitRenames.length || dropLessons.length || dropUnits.length;
if (apply && !manifestOk && !noManifest) {
  console.log('Not written: the manifest is unreadable. Fix the Firebase env, or pass --no-manifest if this subject was never published.');
} else if (apply && anything) {
  await openSubject(subjectId);
  const actorId = await ensureSystemSeedContributor();
  const stamp = (d, note) => ({ ...d, createdBy: actorId, changelog: initialChangelog(actorId, note) });
  if (newUnits.length) await Unit.insertMany(newUnits.map((u) => stamp({ ...u, status: 'approved' }, 'from the book\'s table of contents')));
  if (newLessons.length) await Lesson.insertMany(newLessons.map((l) => stamp(l, 'from the book\'s table of contents')));
  if (unitRenames.length) await Unit.bulkWrite(unitRenames.map((r) => ({
    updateOne: { filter: { contentId: r.contentId }, update: { $set: r.set } },
  })));
  // Only while the title is still the placeholder, so an edit made since is kept.
  if (renames.length) await Lesson.bulkWrite(renames.map((r) => ({
    updateOne: { filter: { contentId: r.contentId, title: r.from }, update: { $set: { title: r.title, groupId: r.groupId, groupTitle: r.groupTitle } } },
  })));
  // Re-checked in the filter, so a placeholder edited since the plan is kept.
  if (dropLessons.length) await Lesson.deleteMany({
    contentId: { $in: dropLessons.map((l) => l.contentId) }, title: PLACEHOLDER, status: 'draft',
  });
  if (dropUnits.length) {
    const left = await Lesson.distinct('unitContentId', { unitContentId: { $in: dropUnits.map((u) => u.contentId) } });
    await Unit.deleteMany({ contentId: { $in: dropUnits.map((u) => u.contentId).filter((id) => !left.includes(id)) } });
  }
  console.log('Written.');
} else if (!apply) {
  console.log('Dry run. Add --apply to write.');
}

await mongoose.disconnect();
process.exit(0);
