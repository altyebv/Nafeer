import { Block } from '@/lib/models/Block';
import { Section } from '@/lib/models/Section';
import { Lesson } from '@/lib/models/Lesson';

// ─── mediaUsage ───────────────────────────────────────────────────────────────
// Which lessons show each library picture: image blocks carry the picture's
// contentId in metadata.mediaId (BlockEditor's picker). Three reads, made only
// when the media page asks (?usage=1), never by the picker.
//
// → { [mediaContentId]: [{ lessonId, title, section }] }

export async function mediaUsage(subjectIds) {
  const blocks = await Block.find({ subjectId: { $in: subjectIds }, 'metadata.mediaId': { $type: 'string' } })
    .select('sectionContentId metadata.mediaId').lean();
  if (!blocks.length) return {};

  const sections = await Section.find({ contentId: { $in: [...new Set(blocks.map((b) => b.sectionContentId))] } })
    .select('contentId lessonContentId order').lean();
  const sectionById = Object.fromEntries(sections.map((s) => [s.contentId, s]));
  const lessons = await Lesson.find({ contentId: { $in: [...new Set(sections.map((s) => s.lessonContentId))] } })
    .select('contentId title').lean();
  const titleOf = Object.fromEntries(lessons.map((l) => [l.contentId, l.title]));

  const out = {};
  for (const b of blocks) {
    const s = sectionById[b.sectionContentId];
    if (!s || !titleOf[s.lessonContentId]) continue;
    const list = (out[b.metadata.mediaId] ||= []);
    if (!list.some((u) => u.lessonId === s.lessonContentId && u.section === s.order + 1)) {
      list.push({ lessonId: s.lessonContentId, title: titleOf[s.lessonContentId], section: s.order + 1 });
    }
  }
  return out;
}
