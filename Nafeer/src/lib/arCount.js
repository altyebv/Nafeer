// ─── arCount ──────────────────────────────────────────────────────────────────
// A number with its noun, as Arabic counts it: «سؤال واحد», «سؤالان»,
// «5 أسئلة», «14 سؤالاً», «100 سؤال». Western digits (design system).
//
//   arCount(n, NOUNS.question)            → '5 أسئلة'
//   arCount(0, NOUNS.question, 'بلا أسئلة') → 'بلا أسئلة'

export const NOUNS = {
  question: { one: 'سؤال واحد',   two: 'سؤالان',   few: 'أسئلة',  many: 'سؤالاً',  unit: 'سؤال' },
  lesson:   { one: 'درس واحد',    two: 'درسان',    few: 'دروس',   many: 'درساً',   unit: 'درس' },
  concept:  { one: 'مفهوم واحد',  two: 'مفهومان',  few: 'مفاهيم', many: 'مفهوماً', unit: 'مفهوم' },
  card:     { one: 'بطاقة واحدة', two: 'بطاقتان',  few: 'بطاقات', many: 'بطاقة',   unit: 'بطاقة' },
  image:    { one: 'صورة واحدة',  two: 'صورتان',   few: 'صور',    many: 'صورة',    unit: 'صورة' },
};

export function arCount(n, noun, zero) {
  if (!n) return zero ?? `0 ${noun.few}`;
  if (n === 1) return noun.one;
  if (n === 2) return noun.two;
  const tail = n % 100;
  if (tail >= 3 && tail <= 10) return `${n} ${noun.few}`;
  if (tail >= 11) return `${n} ${noun.many}`;
  return `${n} ${noun.unit}`;   // 100, 101, 102, 200…
}
