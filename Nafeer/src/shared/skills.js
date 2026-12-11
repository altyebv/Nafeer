// ─── Skills (docs/together.md C4) ─────────────────────────────────────────────
// What someone can do for any team, beside or instead of a subject. A member
// without a subject is a specialist: they work from the board («اللوحة»),
// taking the needs that match their skills. An author can have skills too.

export const SKILLS = [
  { id: 'illustration', label: 'رسم وتصميم',     about: 'رسوم الدروس وصورها' },
  { id: 'language',     label: 'تدقيق لغوي',     about: 'لغة الدروس وأسلوبها' },
  { id: 'teaching',     label: 'تدقيق علمي',     about: 'دقة المحتوى ومطابقته للمنهج' },
  { id: 'development',  label: 'برمجة',          about: 'التجارب التفاعلية في تطبيق بشير' },
  { id: 'testing',      label: 'تجربة التطبيق',  about: 'تجربة بشير والإبلاغ عمّا ينكسر' },
  { id: 'outreach',     label: 'نشر الفكرة',     about: 'إيصال بشير إلى الطلاب والمدارس' },
];

export const SKILL_IDS = SKILLS.map((s) => s.id);
export const SKILL_LABEL = Object.fromEntries(SKILLS.map((s) => [s.id, s.label]));

/** The skill a non-subject role on /join stands for (ContributorRole.category). */
export const ROLE_CATEGORY_SKILL = {
  development: 'development',
  core:        'development',
  design:      'illustration',
  growth:      'outreach',
  community:   'outreach',
  operations:  'testing',
  content:     'language',
};

/** A clean skills list: known ids, once each. */
export const cleanSkills = (list) =>
  (Array.isArray(list) ? [...new Set(list.filter((s) => SKILL_IDS.includes(s)))] : []);
