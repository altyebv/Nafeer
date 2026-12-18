/**
 * BASHEER FEATURE FLAGS
 * ─────────────────────────────────────────────────────────────────────────────
 * The one place Nafeer knows the app's switches. They live in the manifest
 * (content_config/manifest → featureFlags); the app reads them on every launch
 * (Basheer: core/data/remote/ContentManifest.kt, `FeatureFlags`).
 *
 * `default` is what the APP assumes when the manifest does not store a key,
 * copied from FeatureFlags. Keep the two in step: a default that differs here
 * makes the dashboard show a switch as off while phones behave as if it is on.
 *
 * To add a flag: add it to FeatureFlags in the app, then one entry here. Every
 * route and screen below reads this list.
 */

/** Switches, in the order the dashboard shows them. `group` null = not shown. */
export const BOOLEAN_FLAGS = [
  { key: 'feedEnabled',       default: true,  group: 'content', label: 'بطاقات التغذية',     desc: 'المراجعة بالتكرار المتباعد' },
  { key: 'examModeEnabled',   default: true,  group: 'content', label: 'وضع الاختبار',        desc: 'محاكاة الامتحان كاملاً' },
  { key: 'newHomeEnabled',    default: true,  group: 'content', label: 'الرئيسية الجديدة',    desc: 'الرفيق وخطة اليوم ورف الكراسات' },
  // Gates nothing since marker questions go as FIGURE (docs/contract.md G7).
  { key: 'hotspotEnabled',    default: false, group: null,      label: 'أسئلة النقاط',         desc: '' },
  { key: 'commCenterEnabled', default: false, group: 'comms',   label: 'مركز التواصل',        desc: 'الإعلانات والاستطلاعات في التطبيق' },
  { key: 'feedbackEnabled',   default: false, group: 'comms',   label: 'نموذج الملاحظات',     desc: 'يرسل الطالب رأيه' },
  { key: 'toursEnabled',      default: false, group: 'comms',   label: 'الجولات التعريفية',   desc: 'للمستخدم الجديد' },
];

/** Settings that are not switches. */
export const OTHER_FLAGS = {
  announcementBanner: null, // Arabic string, or null for no banner
  visibleSubjectIds:  [],   // [] = all subjects shown; ['PHYSICS'] = soft launch
};

export const DEFAULT_FLAGS = {
  ...Object.fromEntries(BOOLEAN_FLAGS.map((f) => [f.key, f.default])),
  ...OTHER_FLAGS,
};

export const BOOLEAN_FLAG_KEYS = BOOLEAN_FLAGS.map((f) => f.key);
export const ALLOWED_FLAG_KEYS = [...BOOLEAN_FLAG_KEYS, ...Object.keys(OTHER_FLAGS)];
export const COMMS_FLAG_KEYS   = BOOLEAN_FLAGS.filter((f) => f.group === 'comms').map((f) => f.key);

export const FLAG_GROUPS = [
  { id: 'content', title: 'المحتوى في التطبيق' },
  { id: 'comms',   title: 'التواصل مع الطلاب' },
].map((g) => ({ ...g, flags: BOOLEAN_FLAGS.filter((f) => f.group === g.id) }));

/** The flags as the app sees them: what the manifest stores, the app's default for the rest. */
export function withDefaults(stored) {
  return { ...DEFAULT_FLAGS, ...(stored || {}) };
}

/** Only [keys] of [flags], each with the app's default when unset. */
export function pickFlags(flags, keys) {
  const all = withDefaults(flags);
  return Object.fromEntries(keys.map((k) => [k, all[k]]));
}
