/**
 * BASHEER STRING POOLS
 * ─────────────────────────────────────────────────────────────────────────────
 * The app's remote copy (greetings, encouragement, practice insights, reminder
 * notifications), kept in one Firestore document: app_config/string_pools.
 *
 *   { pools: { <pool>: { strings: [ {
 *       id, text, text_male?, text_female?, weight, tags,
 *       title?, title_male?, title_female?, mood?   ← notification pools only
 *   } ] } } }
 *
 * The app reads it on every launch (Basheer: core/data/remote/Stringspool.kt,
 * StringPoolManager.kt). A typo there fails silently — an unknown pool is never
 * read, an unknown tag never matches — so pool names and tags are fixed here,
 * copied from the app, and the editor only offers these. The notification
 * pools follow Basheer's docs/notification-pools.md.
 *
 * `id` is made here when a line is created and never changes after: edits keep
 * it. The app uses it to avoid repeating a line and to count taps per line.
 *
 * Shared by the admin screen and the publish route: both validate with
 * `validatePools`, the route writes what `serializePools` returns.
 */

export const STRING_POOLS_COLLECTION = 'app_config';
export const STRING_POOLS_DOC        = 'string_pools';

// Tags StringPoolManager.matchesTag understands. An entry with no tags is
// always eligible; with tags, it is eligible when any one of them matches.
export const POOL_TAGS = [
  { id: 'morning',     label: 'صباحاً',        hint: 'من 5 إلى 11' },
  { id: 'afternoon',   label: 'ظهراً',         hint: 'من 12 إلى 17' },
  { id: 'evening',     label: 'مساءً',         hint: 'من 18 إلى 23' },
  { id: 'high_streak', label: 'سلسلة طويلة',   hint: '7 أيام فأكثر' },
  { id: 'at_risk',     label: 'متأخر عن الخطة', hint: 'الإيقاع في خطر' },
];
export const POOL_TAG_IDS = POOL_TAGS.map((t) => t.id);

// ─── Notification placeholders ────────────────────────────────────────────────
// What the app fills into a notification line. Values arrive as Arabic words
// with the app's Arabic-Indic digits, so a line writes `فاضل {days_left}`, never
// `فاضل {days_left} يوم`. `sample` fills the editor's preview (`sample_female`
// when the preview is for a girl); `hint` is when the app has a value.

// The site writes 0–9 (lint:design); the app writes Arabic-Indic digits, so
// the samples build theirs from code points.
const appDigits = (n) => String(n).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));

export const NOTIF_PLACEHOLDERS = {
  name:      { label: 'اسم الطالب',       sample: 'أحمد', sample_female: 'مريم',
               hint: 'إن كتب الطالب اسمه: اسم الدلع إن وُجد، وإلا أول كلمة من الاسم.' },
  streak:    { label: 'أيام السلسلة',     sample: `${appDigits(5)} أيام`,
               hint: 'إن كانت السلسلة يوماً فأكثر. مثل: يوم واحد، يومين، 5 أيام.' },
  days_left: { label: 'الباقي للامتحان',  sample: `${appDigits(30)} يوم`,
               hint: 'إن حُدد موعد الامتحان ولم يأتِ بعد. مثل: يوم واحد، يومين، 30 يوم.' },
  days_away: { label: 'مدة الغياب',       sample: 'يومين',
               hint: 'إن غاب يوماً فأكثر. مدةٌ تأتي بعد «ليك» أو «بقالك»: يومين، أسبوع، 30 يوم.' },
  lesson:    { label: 'الدرس التالي',     sample: 'الحركة الدائرية',
               hint: 'إن عُرف الدرس التالي.' },
  subject:   { label: 'المادة',           sample: 'الفيزياء',
               hint: 'مادة الدرس التالي إن عُرف، ومادة المراجعة أو التمرين في إشعاريهما. قد تكون مذكّرة أو مؤنثة، فلا تجعل فعلاً أو صفة تطابقها.' },
};

/**
 * A pool's placeholders as [{ id, label, sample, always, … }]. `always` names
 * the ones the contract marks always: the app sends the pool only when they are
 * known. `samples` overrides the preview value per pool.
 */
function notifPlaceholders(ids, { always = [], samples = {} } = {}) {
  return ids.map((id) => ({
    id, ...NOTIF_PLACEHOLDERS[id],
    ...(samples[id] && { sample: samples[id] }),
    always: always.includes(id),
  }));
}

// A notification pool may use only its own placeholders: the app skips a line
// naming one it cannot fill, so a foreign one hides the line for good. Only
// the `always` ones are sure to be there; a line using no others can always
// be sent.
export const NOTIF_MIN_LINES = 4;   // the app does not repeat a line within 7 days

// The comrade's face beside a notification line (Basheer
// docs/notification-pools.md §1, `mood`). Blank or unknown = the pool's own
// `defaultMood` (§3), so a blank choice is never written.
export const POOL_MOODS = [
  { id: 'hello',    label: 'ترحيب' },
  { id: 'proud',    label: 'فخر' },
  { id: 'cheer',    label: 'تشجيع' },
  { id: 'worried',  label: 'قلق' },
  { id: 'sleepy',   label: 'نعاس' },
  { id: 'thinking', label: 'تفكير' },
  { id: 'nudge',    label: 'تنبيه' },
  { id: 'study',    label: 'مذاكرة' },
  { id: 'cool',     label: 'روقان' },
  { id: 'party',    label: 'احتفال' },
  { id: 'panic',    label: 'فزع' },
  { id: 'sad',      label: 'حزن' },
  { id: 'faint',    label: 'إغماء' },
  { id: 'side_eye', label: 'نظرة جانبية' },
  { id: 'facepalm', label: 'يد على الجبهة' },
  { id: 'wow',      label: 'دهشة' },
  { id: 'flex',     label: 'استعراض قوة' },
];
export const POOL_MOOD_IDS = POOL_MOODS.map((m) => m.id);

// ─── Pools ────────────────────────────────────────────────────────────────────
// StringPoolNames, in the app's order. `fallback` is what the app shows while
// the pool is empty (StringPoolManager.fallback) — one entry, or two when the
// app picks by context. Notification pools (`notification: true`) carry what
// the editor needs to write them: when they are sent, their placeholders, and
// the app's own lines (NotificationLines.kt) with their `app_` IDs, the first
// form being the boy's and the general one.
export const POOL_GROUPS = [
  {
    label: 'التحية',
    pools: [
      { name: 'greetings_morning', label: 'تحية الصباح', fallback: [
        { when: 'سلسلة 7 أيام فأكثر', text: 'صباح الخير! مشعلك مستمر 🔥' },
        { when: 'غير ذلك', text: 'صباح الخير، انطلق اليوم!', text_female: 'صباح الخير، انطلقي اليوم!' },
      ] },
      { name: 'greetings_afternoon', label: 'تحية الظهر', fallback: [{ text: 'مساء الخير، وقت المراجعة' }] },
      { name: 'greetings_evening',   label: 'تحية المساء', fallback: [{ text: 'المساء وقت الدراسة الهادئة' }] },
    ],
  },
  {
    label: 'التشجيع',
    pools: [
      { name: 'encouragement_streak',        label: 'السلسلة',          fallback: [{ text: 'أيام متتالية، عقل متقدم 🔥' }] },
      { name: 'encouragement_goal_complete', label: 'اكتمال الأهداف',    fallback: [{ text: 'أنجزت أهداف اليوم ✓' }] },
      { name: 'encouragement_lesson_done',   label: 'انتهاء درس',        fallback: [{ text: 'درس أقل، أمل أكثر!' }] },
      { name: 'encouragement_rec_complete',  label: 'اكتمال هدف اليوم',  fallback: [{ text: 'هدف اليوم مكتمل ✓' }] },
    ],
  },
  {
    label: 'الدعوة والتنبيه',
    pools: [
      { name: 'cta_idle_prompt', label: 'دعوة للبدء', fallback: [
        { text: 'لم تبدأ بعد؟ دقيقتان تكفيان', text_female: 'لم تبدئي بعد؟ دقيقتان تكفيان' },
      ] },
      { name: 'pace_at_risk_warning', label: 'تنبيه التأخر',   fallback: [{ text: 'الوقت يمضي — درس واحد يحدث فرقًا' }] },
      { name: 'exam_crunch',          label: 'اقتراب الامتحان', fallback: [{ text: 'الامتحان قريب — كل درس يحسب' }] },
    ],
  },
  {
    label: 'قراءات التدريب',
    pools: [
      { name: 'practice_insight_empty_bank', label: 'بنك أسئلة فارغ', fallback: [
        { text: 'لا توجد أسئلة كافية بعد. حدّث المحتوى أو اختر مادة أخرى.', text_female: 'لا توجد أسئلة كافية بعد. حدّثي المحتوى أو اختاري مادة أخرى.' },
      ] },
      { name: 'practice_insight_first_session', label: 'الجلسة الأولى', fallback: [
        { text: 'ابدأ بجلسة قصيرة كي نبني قراءة دقيقة لمستواك.', text_female: 'ابدئي بجلسة قصيرة كي نبني قراءة دقيقة لمستواك.' },
      ] },
      { name: 'practice_insight_focus', label: 'التركيز على الضعف', fallback: [
        { when: 'متأخر عن الخطة', text: 'الأولوية الآن لنقاط الضعف؛ جلسة مركزة ستعطيك أعلى عائد.' },
        { when: 'غير ذلك', text: 'راجع الأسئلة التي تعثّرت فيها قبل أن تتحول إلى عادة.', text_female: 'راجعي الأسئلة التي تعثّرت فيها قبل أن تتحول إلى عادة.' },
      ] },
      { name: 'practice_insight_steady', label: 'تحسّن ثابت', fallback: [{ text: 'مستواك يتحسن. مراجعة قصيرة الآن تثبّت المكاسب.' }] },
      { name: 'practice_insight_strong', label: 'أداء قوي', fallback: [
        { text: 'أداؤك ثابت. نوّع نوع الأسئلة أو ارفع مستوى التحدي.', text_female: 'أداؤك ثابت. نوّعي نوع الأسئلة أو ارفعي مستوى التحدي.' },
      ] },
    ],
  },
  {
    // The teacher's red ink: one short on-screen line, said to either gender.
    // No titles and no emoji (the app's own screens use none). `supplied` are
    // the placeholders the app always passes to that pool.
    label: 'ملاحظات الأستاذ',
    pools: [
      { name: 'remark_streak_milestone', label: 'محطات السلسلة', supplied: ['streak'], fallback: [
        { when: '3 أيام', text: 'تلاتة أيام. البداية صاح.' },
        { when: '7 أيام', text: 'أسبوع كامل! كدا الشغل.' },
        { when: '14 يوماً', text: 'أسبوعين ما وقفت فيهم.' },
        { when: '30 يوماً', text: 'شهر كامل! تسلم إيدك.' },
        { when: '60 يوماً', text: 'شهرين. دا انضباط.' },
        { when: 'غير ذلك (100 يوم)', text: '{streak} يوم! كدا الشطارة.' },
      ] },
      { name: 'remark_plan_done', label: 'اكتمال خطة اليوم', fallback: [{ text: 'يوم كامل. تسلم إيدك.' }] },
      { name: 'remark_month', label: 'شهر فيه أيام كاملة', supplied: ['days', 'count'], fallback: [
        { when: 'يوم كامل واحد', text: 'يوم كامل واحد. البداية صاح.' },
        { when: 'يومان', text: 'يومين كاملين. كدا الشغل.' },
        { when: 'من 3 إلى 7 أيام', text: '{days}. ماشي صاح.' },
        { when: '8 أيام فأكثر', text: '{days}. شهر محترم.' },
      ] },
      { name: 'remark_month_empty', label: 'شهر بلا يوم كامل بعد', fallback: [{ text: 'أول صح أحمر مستنيك.' }] },
    ],
  },
  {
    label: 'الإشعارات',
    pools: [
      {
        name: 'notif_daily', label: 'التذكير اليومي', notification: true, defaultMood: 'nudge',
        sentWhen: 'في وقت التذكير، إن لم يذاكر الطالب شيئاً اليوم.',
        placeholders: notifPlaceholders(['name', 'streak', 'days_left']),
        fallback: [
          { id: 'app_daily_1', title: 'الكراسة فاتحة 📖',
            text: 'الشلة كلها قاعدة، فاضل إنت بس. درس واحد ونقوم.',
            text_female: 'الشلة كلها قاعدة، فاضلة إنتي بس. درس واحد ونقوم.' },
          { id: 'app_daily_2', title: 'عشر دقايق بس ⚡',
            text: 'ما بنطوّل عليك. عشر دقايق قراية وتمشي تشوف حالك.',
            text_female: 'ما بنطوّل عليك. عشر دقايق قراية وتمشي تشوفي حالك.' },
          { id: 'app_daily_3', title: '{streak} وما قصّرت 🔥', title_female: '{streak} وما قصّرتي 🔥',
            text: 'السلسلة شغالة، ما تخليها تقيف الليلة.' },
          { id: 'app_daily_4', title: 'يا {name} 👋',
            text: 'الامتحان ما بيستنى، بس نحنا بنستناك. يلا على درس.' },
          { id: 'app_daily_5', title: 'فاضل {days_left} ⏳',
            text: 'كل يوم بتقرا فيه بيفرق. خلينا نعمل حاجة الليلة.',
            text_female: 'كل يوم بتقري فيه بيفرق. خلينا نعمل حاجة الليلة.' },
          { id: 'app_daily_6', title: 'شنو رأيك؟ 👀',
            text: 'درس خفيف كدا قبل اليوم ما يخلص؟ إنت قدها.',
            text_female: 'درس خفيف كدا قبل اليوم ما يخلص؟ إنتي قدها.' },
        ],
      },
      {
        name: 'notif_next_lesson', label: 'الدرس التالي', notification: true, defaultMood: 'study',
        sentWhen: 'في وقت التذكير، إن لم يذاكر شيئاً اليوم وعُرف درسه التالي. يتناوب مع التذكير اليومي يوماً بيوم، إلا إن بدأت خطة اليوم بمراجعة أو تمرين فيأخذ إشعارهما دوره. والضغط عليه يفتح الدرس.',
        placeholders: notifPlaceholders(['name', 'streak', 'lesson', 'subject'], { always: ['lesson', 'subject'] }),
        fallback: [
          { id: 'app_next_1', title: '{lesson} 📘',
            text: 'دا الدرس الجاي في {subject}. خلينا نخلصو الليلة ونرتاح.' },
          { id: 'app_next_2', title: 'عارف الجاي شنو؟ 🤔', title_female: 'عارفة الجاي شنو؟ 🤔',
            text: '{lesson}. درس واحد وبتلقى نفسك قدّام في {subject}.',
            text_female: '{lesson}. درس واحد وبتلقي نفسك قدّام في {subject}.' },
          { id: 'app_next_3', title: '{subject} الليلة؟ 🌙',
            text: '{lesson} قاعد مستنيك، وما بياخد منك كتير.' },
          { id: 'app_next_4', title: 'خطوة لقدّام 👣',
            text: 'جهزنا ليك {lesson}. أقرا أول جزء بس، والباقي بيجي براهو.',
            text_female: 'جهزنا ليك {lesson}. أقري أول جزء بس، والباقي بيجي براهو.' },
        ],
      },
      {
        name: 'notif_review', label: 'مراجعة خطة اليوم', notification: true, defaultMood: 'cool',
        sentWhen: 'في دور «الدرس التالي»، إن كانت خطة اليوم تبدأ بمراجعة ولم يذاكر شيئاً اليوم. الضغط عليه يفتح المراجعة في مادتها.',
        placeholders: notifPlaceholders(['name', 'streak', 'subject'], { always: ['subject'] }),
        fallback: [
          { id: 'app_review_1', title: 'كم كرت في {subject}؟ ✨',
            text: 'مراجعة خفيفة، عشر دقايق بس، والحاجات الفاتت بتثبت.' },
          { id: 'app_review_2', title: 'الحاجات دي بتتنسى 👀',
            text: 'راجعها هسع قبل ما تطير. كروت {subject} جاهزة ليك.',
            text_female: 'راجعيها هسع قبل ما تطير. كروت {subject} جاهزة ليك.' },
          { id: 'app_review_3', title: '{streak} وماشي صاح 🔥', title_female: '{streak} وماشة صاح 🔥',
            text: 'مراجعة صغيرة في {subject} بتحفظ السلسلة وتثبّت الحاجات القديمة.' },
          { id: 'app_review_4', title: 'دقايق قليلة بس ⏳',
            text: 'ما محتاج تقرا جديد الليلة. لف على كروت {subject} وخلاص.',
            text_female: 'ما محتاجة تقري جديد الليلة. لفي على كروت {subject} وخلاص.' },
        ],
      },
      {
        name: 'notif_practice', label: 'تمرين خطة اليوم', notification: true, defaultMood: 'flex',
        sentWhen: 'في دور «الدرس التالي»، إن كانت خطة اليوم تبدأ بتمرين (على المادة أو على نقاط الضعف) ولم يذاكر شيئاً اليوم. الضغط عليه يفتح التمرين.',
        placeholders: notifPlaceholders(['name', 'streak', 'subject'], { always: ['subject'] }),
        fallback: [
          { id: 'app_practice_1', title: 'تمرين في {subject} ✍️',
            text: 'كم سؤال بس، يوريك وين واقف. يلا نجرّب.',
            text_female: 'كم سؤال بس، يوريك وين واقفة. يلا نجرّب.' },
          { id: 'app_practice_2', title: 'جاهز للتحدي؟ 💪', title_female: 'جاهزة للتحدي؟ 💪',
            text: 'جهزنا ليك أسئلة من {subject}. حل كم واحد وشوف حالك.',
            text_female: 'جهزنا ليك أسئلة من {subject}. حلي كم واحد وشوفي حالك.' },
          { id: 'app_practice_3', title: 'الحاجات الما ثبتت 🎯',
            text: 'في {subject} في كم حاجة محتاجة تمرين. نقفلها الليلة؟' },
          { id: 'app_practice_4', title: 'يا {name} 👋',
            text: 'سؤال زي دا ممكن يجيك في الامتحان. أحسن تتدرّب عليهو معانا هسع.',
            text_female: 'سؤال زي دا ممكن يجيك في الامتحان. أحسن تتدرّبي عليهو معانا هسع.' },
        ],
      },
      {
        name: 'notif_streak_risk', label: 'السلسلة في خطر', notification: true, defaultMood: 'worried',
        sentWhen: 'آخر المساء (بعد وقت التذكير بساعتين، بين 9 و11 ليلاً)، والسلسلة قائمة ولم يذاكر اليوم.',
        placeholders: notifPlaceholders(['name', 'streak'], { always: ['streak'] }),
        fallback: [
          { id: 'app_risk_1', title: 'السلسلة قرّبت تنقطع 🔥',
            text: '{streak} من الشغل، ما تضيّعها في آخر ساعة. مراجعة صغيرة بتكفي.',
            text_female: '{streak} من الشغل، ما تضيّعيها في آخر ساعة. مراجعة صغيرة بتكفي.' },
          { id: 'app_risk_2', title: 'إلحق! ⏰', title_female: 'إلحقي! ⏰',
            text: 'اليوم قرّب يخلص والسلسلة لسه ما اتسجلت. افتح أي حاجة وراجع شوية.',
            text_female: 'اليوم قرّب يخلص والسلسلة لسه ما اتسجلت. افتحي أي حاجة وراجعي شوية.' },
          { id: 'app_risk_3', title: '{streak} يا زول! 💪', title_female: '{streak} يا زولة! 💪',
            text: 'ما بنخلي التعب دا يمشي ساكت. كم كرت في المراجعة وبتكون أمّنتها.',
            text_female: 'ما بنخلي التعب دا يمشي ساكت. كم كرت في المراجعة وبتكوني أمّنتيها.' },
          { id: 'app_risk_4', title: 'لسه في وقت ⏳',
            text: 'مراجعة صغيرة بتحفظ ليك السلسلة الليلة. نحنا هنا.' },
        ],
      },
      {
        // Not notif_last_call (the away back-off's day-30 message): this is the
        // streak's own last call, in place of the evening warning.
        name: 'notif_streak_last_call', label: 'النداء الأخير للسلسلة', notification: true, defaultMood: 'panic',
        sentWhen: 'الساعة 11:30 ليلاً، قبل أن ينتهي يوم السلسلة عند منتصف الليل، والسلسلة قائمة ولم يذاكر اليوم. عاجل، ويحلّ محل تنبيه المساء.',
        placeholders: notifPlaceholders(['name', 'streak'], { always: ['streak'] }),
        fallback: [
          { id: 'app_lastcall_1', title: 'نص ساعة وتنقطع ⏰',
            text: `{streak} بتروح الساعة ${appDigits(12)}. كرت واحد في المراجعة بيلحقها.` },
          { id: 'app_lastcall_2', title: 'آخر نداء 🚨',
            text: 'قبل نص الليل، افتح المراجعة دقيقتين. السلسلة لسه في إيدك.',
            text_female: 'قبل نص الليل، افتحي المراجعة دقيقتين. السلسلة لسه في إيدك.' },
          { id: 'app_lastcall_3', title: '{streak} على المحك 🔥',
            text: 'ما تخليها تقيف الليلة. حاجة صغيرة هسع وبتكون أمّنتها.',
            text_female: 'ما تخليها تقيف الليلة. حاجة صغيرة هسع وبتكوني أمّنتيها.' },
        ],
      },
      {
        name: 'notif_away_short', label: 'غياب قصير', notification: true, defaultMood: 'side_eye',
        sentWhen: 'في وقت التذكير، بعد يومين أو ثلاثة من الغياب.',
        placeholders: notifPlaceholders(['name', 'days_away', 'lesson', 'subject'], { always: ['days_away'] }),
        fallback: [
          { id: 'app_short_1', title: 'وينك؟ 👀',
            text: 'ليك {days_away} ما ظهرت. نحنا لسه في نفس الصفحة، تعال نكمّل.',
            text_female: 'ليك {days_away} ما ظهرتي. نحنا لسه في نفس الصفحة، تعالي نكمّل.' },
          { id: 'app_short_2', title: 'الشلة سألت منك 👋',
            text: 'درس واحد وترجع في الجو.',
            text_female: 'درس واحد وترجعي في الجو.' },
          { id: 'app_short_3', title: '{lesson} لسه هناك 📖',
            text: 'وقفنا عنده. ارجع ليهو عشرة دقايق بس.',
            text_female: 'وقفنا عنده. ارجعي ليهو عشرة دقايق بس.' },
          { id: 'app_short_4', title: 'عادي، بتحصل 🤝',
            text: 'الأيام دي بتحصل لأي زول. المهم ترجع الليلة، ونحنا معاك.',
            text_female: 'الأيام دي بتحصل لأي زول. المهم ترجعي الليلة، ونحنا معاك.' },
        ],
      },
      {
        name: 'notif_away_long', label: 'غياب طويل', notification: true, defaultMood: 'sad',
        sentWhen: 'في وقت التذكير، في اليوم 5 و7 و14 من الغياب.',
        placeholders: notifPlaceholders(['name', 'days_away', 'days_left'], { always: ['days_away'], samples: { days_away: 'أسبوع' } }),
        fallback: [
          { id: 'app_long_1', title: 'ليك {days_away} 😅',
            text: 'ما بنلومك، بس الكراسة اتغبّرت. تعال نفتحها سوا.',
            text_female: 'ما بنلومك، بس الكراسة اتغبّرت. تعالي نفتحها سوا.' },
          { id: 'app_long_2', title: 'فاضل {days_left} للامتحان ⏳',
            text: 'لسه بتلحق، والله بتلحق. نبدا بحاجة صغيرة؟',
            text_female: 'لسه بتلحقي، والله بتلحقي. نبدا بحاجة صغيرة؟' },
          { id: 'app_long_3', title: 'نبدا من جديد؟ 🌱',
            text: 'ما محتاج ترجع لكل الفات. درس واحد الليلة وبس.',
            text_female: 'ما محتاجة ترجعي لكل الفات. درس واحد الليلة وبس.' },
          { id: 'app_long_4', title: 'يا {name}، لسه معانا؟ 💙',
            text: 'مكانك في الشلة محجوز. تعال متين ما جهزت.',
            text_female: 'مكانك في الشلة محجوز. تعالي متين ما جهزتي.' },
        ],
      },
      {
        name: 'notif_last_call', label: 'الرسالة الأخيرة', notification: true, defaultMood: 'faint',
        sentWhen: 'في وقت التذكير، في اليوم 30 من الغياب. بعدها يسكت التطبيق حتى يعود الطالب.',
        placeholders: notifPlaceholders(['name']),
        fallback: [
          { id: 'app_last_1', title: 'دي آخر مرة نزعجك 👋',
            text: 'ما بنرسل ليك تاني لحدي ما ترجع براك. لما تجهز، نحنا هنا.',
            text_female: 'ما بنرسل ليك تاني لحدي ما ترجعي براك. لما تجهزي، نحنا هنا.' },
          { id: 'app_last_2', title: 'بنسكت هسع 🤐',
            text: 'كفاية رسائل مننا. الباب فاتح، وكراستك زي ما خليتها.',
            text_female: 'كفاية رسائل مننا. الباب فاتح، وكراستك زي ما خليتيها.' },
          { id: 'app_last_3', title: 'يا {name} 💙',
            text: 'ما حنرسل تاني. بس لو قررت ترجع، بنكون قاعدين في نفس المكان.',
            text_female: 'ما حنرسل تاني. بس لو قررتي ترجعي، بنكون قاعدين في نفس المكان.' },
        ],
      },
      {
        name: 'notif_exam_countdown', label: 'العد التنازلي للامتحان', notification: true, defaultMood: 'flex',
        sentWhen: 'في وقت التذكير، قبل الامتحان بـ100 و60 و30 و14 و7 و3 أيام وبيوم واحد، إن لم يذاكر اليوم. يحلّ محل غيره ذلك اليوم، إلا في فترة السكوت.',
        placeholders: notifPlaceholders(['name', 'days_left'], { always: ['days_left'] }),
        fallback: [
          { id: 'app_exam_1', title: 'فاضل {days_left} 📅',
            text: 'العد التنازلي شغال. كل درس الليلة بيقربك خطوة.' },
          { id: 'app_exam_2', title: '{days_left} للامتحان 💪',
            text: 'ما وقت خوف، دا وقت شغل. خلينا نبدا بأضعف حاجة عندك.' },
          { id: 'app_exam_3', title: 'قرّبنا 🏁',
            text: '{days_left} وبنكون في القاعة. إنت جاهز أكتر مما تفتكر.',
            text_female: '{days_left} وبنكون في القاعة. إنتي جاهزة أكتر مما تفتكري.' },
        ],
      },
    ],
  },
];

export const POOLS = POOL_GROUPS.flatMap((g) => g.pools);
export const POOL_NAMES = POOLS.map((p) => p.name);
const POOL_BY_NAME = Object.fromEntries(POOLS.map((p) => [p.name, p]));

export const isNotificationPool = (name) => !!POOL_BY_NAME[name]?.notification;

// Placeholders every call site supplies, outside the notification pools.
// Today none, so a placeholder is a warning unless its pool lists it in
// `supplied`: the app skips an entry whose form names one it was not given.
export const SUPPLIED_PLACEHOLDERS = [];

const PLACEHOLDER = /\{(\w+)\}/g;

export function placeholdersIn(text) {
  return [...new Set([...(text || '').matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

// ─── Entry IDs ────────────────────────────────────────────────────────────────
// 8 random base-36 characters: short, URL-safe, and never starting with the
// `app_` the app's own lines use.
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_SHAPE = /^[\w-]{1,64}$/;

/** A fresh entry ID, not in `taken` (a Set of IDs already in the pool). */
export function newEntryId(taken) {
  const bytes = new Uint8Array(8);
  for (;;) {
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const id = Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
    if (!taken?.has(id)) return id;
  }
}

const TEXT_FIELDS  = ['text', 'text_male', 'text_female'];
const TITLE_FIELDS = ['title', 'title_male', 'title_female'];

export function emptyEntry(taken) {
  return {
    id: newEntryId(taken),
    title: '', title_male: '', title_female: '', mood: '',
    text: '', text_male: '', text_female: '',
    weight: 1, tags: [],
  };
}

/**
 * One of the app's own notification lines (a pool's `fallback`) as an editable
 * entry. It keeps its `app_` ID: it is the same line, so the app's no-repeat
 * window and its tap counts carry on when the pool goes live.
 */
export function entryFromFallback(f) {
  return {
    ...emptyEntry(),
    id: f.id,
    title: f.title || '', title_female: f.title_female || '',
    text: f.text || '', text_female: f.text_female || '',
  };
}

/**
 * Firestore document → editor state: every known pool present (empty when
 * absent), each entry with all fields filled. An entry with no usable ID, or
 * one already used earlier in its pool, gets a new one — written on the next
 * publish. Pools the app does not know are returned apart, so publishing can
 * keep them untouched.
 */
export function parsePoolsDoc(doc) {
  const raw = doc?.pools && typeof doc.pools === 'object' ? doc.pools : {};
  const str = (v) => (typeof v === 'string' ? v : '');
  const pools = {};
  for (const name of POOL_NAMES) {
    const strings = Array.isArray(raw[name]?.strings) ? raw[name].strings : [];
    const taken = new Set(strings.map((s) => s?.id).filter((id) => typeof id === 'string'));
    const seen = new Set();
    pools[name] = strings.map((s) => {
      let id = typeof s?.id === 'string' ? s.id.trim() : '';
      if (!ID_SHAPE.test(id) || seen.has(id)) id = newEntryId(taken);
      seen.add(id);
      taken.add(id);
      return {
        id,
        title:        str(s?.title),
        title_male:   str(s?.title_male),
        title_female: str(s?.title_female),
        mood:         str(s?.mood).trim(),
        text:         str(s?.text),
        text_male:    str(s?.text_male),
        text_female:  str(s?.text_female),
        weight:       typeof s?.weight === 'number' ? s.weight : 1,
        tags:         Array.isArray(s?.tags) ? s.tags.filter((t) => typeof t === 'string') : [],
      };
    });
  }
  const unknown = Object.fromEntries(Object.entries(raw).filter(([name]) => !POOL_NAMES.includes(name)));
  return { pools, unknown };
}

/** Every placeholder an entry names, in the fields its pool publishes. */
function entryPlaceholders(entry, pool) {
  const fields = pool?.notification ? [...TITLE_FIELDS, ...TEXT_FIELDS] : TEXT_FIELDS;
  return placeholdersIn(fields.map((f) => entry[f] || '').join(' '));
}

/**
 * Problems in one entry of `pool` (a POOLS item; optional). `errors` block
 * publishing (the app would drop the entry); `warnings` do not.
 */
export function checkEntry(entry, pool) {
  const errors = [];
  const warnings = [];
  if (!entry.text?.trim()) errors.push('النص العام مطلوب.');
  const w = Number(entry.weight);
  if (!Number.isFinite(w) || w <= 0) errors.push('الوزن يجب أن يكون أكبر من صفر.');
  const badTags = (entry.tags || []).filter((t) => !POOL_TAG_IDS.includes(t));
  if (badTags.length) errors.push(`وسوم لا يعرفها التطبيق: ${badTags.join('، ')}`);

  const used = entryPlaceholders(entry, pool);
  if (pool?.notification && entry.mood && !POOL_MOOD_IDS.includes(entry.mood)) {
    warnings.push(`الوجه «${entry.mood}» لا يعرفه التطبيق، فيعرض وجه المجموعة.`);
  }
  if (pool?.notification) {
    const allowed = pool.placeholders.map((p) => p.id);
    const foreign = used.filter((p) => !allowed.includes(p));
    if (foreign.length === 1) {
      warnings.push(`المتغير {${foreign[0]}} لا يملؤه التطبيق في هذه المجموعة، فلن يُرسل هذا النص ما دام فيه.`);
    } else if (foreign.length) {
      warnings.push(`المتغيرات {${foreign.join('}، {')}} لا يملؤها التطبيق في هذه المجموعة، فلن يُرسل هذا النص ما دامت فيه.`);
    }
  } else {
    const missing = used.filter((p) => !SUPPLIED_PLACEHOLDERS.includes(p) && !pool?.supplied?.includes(p));
    if (missing.length) {
      warnings.push(`المتغيرات {${missing.join('}، {')}} لا يمررها التطبيق بعد، فيتخطّى هذا النص ما دامت فيه.`);
    }
  }
  return { errors, warnings };
}

/** Problems in a pool as a whole (not in one entry). */
export function checkPool(entries, pool) {
  const errors = [];
  const warnings = [];
  const ids = entries.map((e) => e.id);
  const repeated = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (repeated.length) errors.push(`معرّفات مكررة في المجموعة: ${repeated.join('، ')}`);

  if (pool?.notification && entries.length) {
    const n = entries.length;
    if (n < NOTIF_MIN_LINES) {
      const count = n === 1 ? 'نص واحد' : n === 2 ? 'نصان' : `${n} نصوص`;
      warnings.push(`في المجموعة ${count} فقط. التطبيق لا يكرر النص الواحد خلال 7 أيام، فالمجموعة الأقل من ${NOTIF_MIN_LINES} نصوص تتكرر كثيراً.`);
    }
    const sure = pool.placeholders.filter((p) => p.always).map((p) => p.id);
    const safe = entries.some((e) => entryPlaceholders(e, pool).every((p) => sure.includes(p)));
    if (!safe) {
      const only = sure.length ? ` أو بالمتغيرات الثابتة وحدها ({${sure.join('}، {')}})` : '';
      warnings.push(`كل النصوص فيها متغيرات قد تغيب (حتى الاسم)، فقد لا يجد التطبيق ما يرسله لطالب لا يعرف عنه هذه القيم. أضف نصاً واحداً على الأقل بلا متغيرات${only}.`);
    }
  }
  return { errors, warnings };
}

/**
 * Every problem, keyed `${pool}:${index}` per entry and by pool name for the
 * pool as a whole, plus totals.
 */
export function validatePools(pools) {
  const byEntry = {};
  const byPool = {};
  let errors = 0;
  let warnings = 0;
  for (const pool of POOLS) {
    const entries = pools[pool.name] || [];
    entries.forEach((entry, i) => {
      const r = checkEntry(entry, pool);
      if (r.errors.length || r.warnings.length) byEntry[`${pool.name}:${i}`] = r;
      errors += r.errors.length;
      warnings += r.warnings.length;
    });
    const r = checkPool(entries, pool);
    if (r.errors.length || r.warnings.length) byPool[pool.name] = r;
    errors += r.errors.length;
    warnings += r.warnings.length;
  }
  return { byEntry, byPool, errors, warnings };
}

/**
 * Editor state → the `pools` map the app reads. Blank gendered forms and
 * blank titles are left out (the app falls back to `text` / `title`, and a
 * notification with no title shows the body alone); titles are written for
 * notification pools only; text is trimmed. Unknown pools from the live
 * document are carried over as they were.
 */
export function serializePools(pools, unknown = {}) {
  const out = { ...unknown };
  for (const pool of POOLS) {
    out[pool.name] = {
      strings: (pools[pool.name] || []).map((e) => {
        const s = { id: e.id, text: e.text.trim(), weight: Number(e.weight), tags: [...(e.tags || [])] };
        if (e.text_male?.trim())   s.text_male   = e.text_male.trim();
        if (e.text_female?.trim()) s.text_female = e.text_female.trim();
        if (pool.notification) {
          for (const f of TITLE_FIELDS) if (e[f]?.trim()) s[f] = e[f].trim();
          if (e.mood?.trim()) s.mood = e.mood.trim();
        }
        return s;
      }),
    };
  }
  return out;
}
