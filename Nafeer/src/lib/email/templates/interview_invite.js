import { emailLayout, emailParagraph, emailButton, fallbackLink, strong, bodyBlocks } from './_layout';
import { INTERVIEW_PERIOD } from '../../applicationWindows';

/**
 * Interview invite — sent to a pending applicant who passed the initial review,
 * with their written-interview link. Masculine unless the applicant said
 * female (Contributor.gender). The deadline is the link's real lifetime
 * (lib/applicationWindows.js) and sits outside the editable body, with the
 * line that leads into the button, so an edit can't drop either.
 *
 * @param {{ expiresIn?: string; gender?: string }} data
 */
export function interviewInviteDefaults({ gender } = {}) {
  const g = (m, f) => (gender === 'female' ? f : m);
  return {
    subject: 'الخطوة التالية في طلب انضمامك إلى نفير',
    body: [
      `أولاً، بنشكرك على اهتمامك بنفير وعلى الوقت ${g('البذلتو', 'البذلتيهو')} في تقديم طلبك. سعداء بالتعرف عليك وعلى رغبتك في المساهمة معانا في رسالتنا.`,
      `بعد مراجعة طلبك، يسعدنا نبلغك إنك ${g('اجتزت', 'اجتزتي')} مرحلة المراجعة الأولية، وإننا حابين ننتقل ${g('معاك', 'معاكي')} للخطوة الجاية من عملية الاختيار! 🎉`,
      ['الخطوة الجاية هي ', strong('المقابلة الكتابية'), `، والهدف منها نتعرف عليك بصورة أعمق، نفهم اهتماماتك وطريقة تفكيرك، ونتعرف على الجوانب الممكن ${g('تضيفها', 'تضيفيها')} لفريق نفير.`],
      `${g('ما محتاج', 'ما محتاجة')} تكون عندك إجابات مثالية أو ${g('تحاول تقدم', 'تحاولي تقدمي')} نفسك بصورة مختلفة؛ الأهم بالنسبة لينا إننا نتعرف عليك بصدق، ونسمع منك بطريقتك.`,
    ],
    deadline: (period) => `نتمنى ${g('تكمل', 'تكملي')} المقابلة ${g('وترسل', 'وترسلي')} إجاباتك خلال ${period} من استلام الرسالة، عشان نقدر نمشي في إجراءات الاختيار بصورة منظمة.`,
    start:   `${g('تقدر تبدأ', 'تقدري تبدئي')} المقابلة من خلال الرابط أدناه:`,
    button:  g('ابدأ المقابلة', 'ابدئي المقابلة'),
    closing: `متحمسين نعرف عنك أكتر، ونتمنى ${g('ليك', 'ليكي')} تجربة موفقة!`,
  };
}

/**
 * @param {{ name?: string; gender?: string; link: string; expiresIn?: string; body?: string }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function interviewInviteTemplate({ name, gender, link, expiresIn, body }) {
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';
  const d = interviewInviteDefaults({ gender });

  return {
    subject: d.subject,
    ...emailLayout({
      title:     'المقابلة الكتابية',
      preheader: 'الخطوة الجاية: المقابلة الكتابية',
      blocks: [
        emailParagraph(greeting),
        ...bodyBlocks(body, d.body),
        emailParagraph(['📌 ', strong('موعد إكمال المقابلة:')]),
        emailParagraph(d.deadline(expiresIn || INTERVIEW_PERIOD)),
        emailParagraph(d.start),
        emailButton({ href: link, label: d.button }),
        fallbackLink(link),
        emailParagraph(d.closing),
        emailParagraph([strong('نفير.. بالناس وللناس. ❤️')]),
        emailParagraph('مع خالص التقدير،', { muted: true }),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
