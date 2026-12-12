import { emailLayout, emailHeading, emailParagraph, emailButton, fallbackLink, strong } from './_layout';

/**
 * The goodbye email (docs/leaving.md), sent the moment someone leaves. The one
 * thing they keep: thanks, what they gave, their certificate, how they chose to
 * be remembered (changed by replying), and the link that reopens the account
 * within the return window.
 *
 * @param {{
 *   name?: string;
 *   lessons?: number; questions?: number; guided?: number;
 *   remembered?: 'named' | 'friend';
 *   certificateLink?: string | null;
 *   returnLink: string;
 *   returnUntil: string;
 *   returnDays: number;
 * }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function goodbyeTemplate({
  name, lessons = 0, questions = 0, guided = 0, remembered = 'named',
  certificateLink = null, returnLink, returnUntil, returnDays,
}) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  const thanks = first ? `شكراً يا ${first}` : 'شكراً لك';

  const gave = [
    lessons > 0 && [strong(String(lessons)), lessons === 1 ? ' درس معتمد' : lessons === 2 ? ' درسان معتمدان' : ' دروس معتمدة'],
    questions > 0 && [strong(String(questions)), ' سؤالاً في بنك الأسئلة'],
    guided > 0 && [strong(String(guided)), guided === 1 ? ' عضو جديد رافقته حتى أول درس' : ' أعضاء جدد رافقتهم حتى أول درس'],
  ].filter(Boolean);

  const rememberedLine = remembered === 'friend'
    ? 'اخترت أن تُذكر صديقاً بلا اسم: أخفينا ملفك العام، ودروسك منسوبة إلى «أحد أصدقاء بشير». شهادتك تبقى لك برابطها.'
    : 'اخترت أن تُذكر باسمك: يبقى ملفك العام واسمك على دروسك، وعليه أنك كنت في نفير.';

  return {
    subject: `${thanks}، ورافقتك السلامة`,
    ...emailLayout({
      title:     thanks,
      preheader: 'يعزّ علينا أن تغادر، وما قدّمته باقٍ',
      blocks: [
        emailHeading(thanks),
        emailParagraph('يعزّ علينا أن تغادر، ونحترم قرارك. شكراً على كل ما قدّمته لطلاب بشير، فقد كان له أثر.'),
        ...(gave.length
          ? [emailParagraph('هذا بعض ما تركته في نفير، وسيبقى:'), ...gave.map((g) => emailParagraph(['• ', ...g]))]
          : []),
        emailParagraph('طلاب بشير يتعلمون مما كتبت كل يوم. سنفتقدك، ونتمنى لك كل الخير في ما هو قادم.'),
        ...(certificateLink ? [emailButton({ href: certificateLink, label: 'شهادتك في نفير' })] : []),
        emailParagraph(rememberedLine),
        emailParagraph('تحب أن تغيّر هذا؟ ردّ على هذه الرسالة، ونغيّره لك.', { muted: true }),
        emailParagraph([strong('غيّرت رأيك؟'), ` نحتفظ بحسابك كما هو ${returnDays} يوماً، حتى ${returnUntil}. هذا الرابط يعيد فتحه:`]),
        emailButton({ href: returnLink, label: 'أعد فتح حسابي' }),
        fallbackLink(returnLink),
        emailParagraph(`بعد ${returnDays} يوماً نحذف بياناتك الشخصية، ويكون الرجوع بطلب انضمام جديد. بابنا مفتوح دائماً.`, { muted: true }),
        emailParagraph([strong('نفير.. بالناس وللناس. ❤️')]),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
