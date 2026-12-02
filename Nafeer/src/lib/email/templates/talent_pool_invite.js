import { emailLayout, emailParagraph, emailButton, fallbackLink, bodyBlocks, strong } from './_layout';
import { appUrl } from '../../appUrl';

/**
 * Talent pool invite — sent instead of the plain rejection when the owner
 * judges an applicant qualified but the current cohort has no room. It offers
 * two independent choices, both made on their status page (#options):
 * «مجموعة المواهب» (kept on file, contacted when a fitting place opens) and
 * «أصدقاء بشير» (listed publicly). Either, both, or neither. Like the
 * rejection, it never carries the evaluation note.
 */
export function talentPoolInviteDefaults({ gender } = {}) {
  // Masculine unless the applicant said female (Contributor.gender).
  const g = (m, f) => (gender === 'female' ? f : m);
  return {
    subject: 'بخصوص طلب انضمامك إلى نفير',
    body: [
      `بدايةً، بنشكرك شديد على اهتمامك بنفير، وعلى الوقت والمجهود ${g('البذلتهم', 'البذلتيهم')} في تقديم طلبك. سعداء إنك ${g('اخترت تكون', 'اخترتي تكوني')} جزءاً من رحلتنا ${g('وتشاركنا', 'وتشاركينا')} الرغبة في المساهمة في خدمة التعليم والمجتمع.`,
      `بعد مراجعة طلبك، حابين نقول ${g('ليك', 'ليكي')} بوضوح: طلبك استوفى معايير الاختيار، ولمسنا فيك اهتماماً وإمكانيات بنقدّرها، وكان من دواعي سرورنا نتعرف على رغبتك في المساهمة معانا.`,
      `لكن نظراً لعدد الطلبات واحتياجات الفريق حالياً، ما حنقدر نضمك لفريق المساهمين في المجموعة الحالية.`,
      [strong('لكن بالنسبة لينا، دي ما بالضرورة تكون نهاية الطريق. ❤️')],
      `بنحب نديك خيارين لو ${g('حابب تواصل', 'حابة تواصلي')} علاقتك بنفير:`,
      ['🌱 ', strong('مجموعة المواهب (Talent Pool)')],
      `لو لسه عندك رغبة في المساهمة معانا مستقبلاً، ممكن ${g('تنضم', 'تنضمي')} لمجموعة المواهب، ونحتفظ ببياناتك واهتماماتك بموافقتك، عشان نقدر نتواصل ${g('معاك', 'معاكي')} لما تظهر فرص جديدة بتناسب مهاراتك واحتياجات الفريق. ${g('وتقدر تطلع', 'وتقدري تطلعي')} منها في أي وقت.`,
      ['🌿 ', strong('أصدقاء بشير (Friends of Basheer)')],
      `ولو ${g('حابب تكون قريب', 'حابة تكوني قريبة')} من المبادرة ${g('وتشاركنا', 'وتشاركينا')} الإيمان برسالتها، يسعدنا ${g('تكون واحداً', 'تكوني واحدة')} من أصدقاء بشير، ونحتفي ${g('بيك', 'بيكي')} ضمن الناس البشاركوا اهتمامنا بالفكرة وبدعموا رسالتها، ونعرض اسمك ضمن قائمة أصدقاء بشير.`,
      `${g('تقدر تختار', 'تقدري تختاري')} أي من الخيارين، أو الاتنين مع بعض، أو تكتفي بتجربتك معانا دون الانضمام لأي منهما. القرار راجع ${g('ليك', 'ليكي')} تماماً.`,
    ],
    button: g('اختر ما يناسبك', 'اختاري ما يناسبك'),
  };
}

/**
 * @param {{ name?: string; gender?: string; body?: string; optionsLink?: string }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function talentPoolInviteTemplate({ name, gender, body, optionsLink }) {
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';
  const d = talentPoolInviteDefaults({ gender });
  const link = optionsLink || appUrl('/join/status');

  return {
    subject: d.subject,
    ...emailLayout({
      title:     'بخصوص طلبك',
      preheader: 'دي ما بالضرورة تكون نهاية الطريق',
      blocks: [
        emailParagraph(greeting),
        ...bodyBlocks(body, d.body),
        emailButton({ href: link, label: d.button }),
        fallbackLink(link),
        emailParagraph('بنشكرك مرة تانية على ثقتك واهتمامك، ونتمنى تكون دي مجرد محطة من محطات كتيرة ممكن تجمعنا في المستقبل.'),
        emailParagraph([strong('نفير.. بالناس وللناس. ❤️')]),
        emailParagraph('مع خالص التقدير،', { muted: true }),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
