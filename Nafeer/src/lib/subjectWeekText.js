import { arCount } from '@/lib/format';

// ─── Wording for the subject's week (lib/subjectWeek.js) ──────────────────────
// Each line names the person and what they added, without a verb, so it reads
// the same for anyone: «منى · درسان اعتُمدا». Client-safe: no database here.

const FORMS = {
  publishedLessons: { one: 'درس اعتُمد',   two: 'درسان اعتُمدا',   few: 'دروس اعتُمدت', many: 'درساً اعتُمد' },
  lessonsCreated:   { one: 'درس جديد',     two: 'درسان جديدان',   few: 'دروس جديدة',   many: 'درساً جديداً' },
  questionsAdded:   { one: 'سؤال جديد',    two: 'سؤالان جديدان',  few: 'أسئلة جديدة',  many: 'سؤالاً جديداً' },
  feedItemsCreated: { one: 'بطاقة جديدة',  two: 'بطاقتان جديدتان', few: 'بطاقات جديدة', many: 'بطاقة جديدة' },
  reviewsSubmitted: { one: 'مراجعة',       two: 'مراجعتان',       few: 'مراجعات',      many: 'مراجعة' },
};

/** The activity types the week counts, most telling first. */
export const WEEK_TYPES = Object.keys(FORMS);

export function weekEventText({ type, n }) {
  const forms = FORMS[type];
  return forms ? arCount(n, forms) : '';
}

/** The first name, or «أنت» for the member reading it. */
export function weekWho({ name, me }) {
  if (me) return 'أنت';
  return String(name || '').trim().split(/\s+/)[0] || 'عضو';
}

/** «فريق الفيزياء 7، وأنت منهم.» — with the reader counted in. */
export function teamLine(subjectName, members) {
  if (!members) return '';
  if (members === 1) return `أنت أول من انضم لفريق ${subjectName}.`;
  return `فريق ${subjectName} ${members}، وأنت منهم.`;
}
