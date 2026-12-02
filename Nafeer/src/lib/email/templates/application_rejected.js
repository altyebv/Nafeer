import { emailLayout, emailParagraph, emailButton, fallbackLink, bodyBlocks, strong } from './_layout';
import { appUrl } from '../../appUrl';

/**
 * Application rejected — sent when an applicant is turned down: by the owner
 * from the dashboard (who can edit it first, or not send it), or by a lead
 * once the decision's undo window has passed. It never carries the reason;
 * that stays internal.
 *
 * It also invites them to «أصدقاء بشير» (Friends of Basheer): the button opens
 * their status page, where they opt in and agree to their name being listed.
 */
export function applicationRejectedDefaults({ gender } = {}) {
  // Masculine unless the applicant said female (Contributor.gender).
  const g = (m, f) => (gender === 'female' ? f : m);
  return {
    subject: 'بخصوص طلب انضمامك إلى نفير',
    body: [
      'بدايةً، بنشكرك شديد على اهتمامك بنفير، وعلى رغبتك في الانضمام لينا والمساهمة في خدمة التعليم والمجتمع.',
      'بعد مراجعة طلبات الانضمام، للأسف ما حنقدر ننتقل بطلبك للمرحلة الجاية من عملية الاختيار في الوقت الحالي.',
      `عارفين إنو الخبر ممكن ما يكون زي ما ${g('كنت بتتمنى', 'كنتي بتتمني')}، لكن حابين نأكد ${g('ليك', 'ليكي')} إنو القرار دا ما تقليل من قدراتك أو إمكانياتك. اختيار المساهمين بيعتمد على احتياجات الفريق ومتطلبات المرحلة الحالية، ونتمنى ${g('ليك', 'ليكي')} كل التوفيق في خطواتك الجاية.`,
      [strong('لكن دا ما معناه إنو رحلتك مع نفير لازم تقيف هنا. ❤️')],
      'نحن بنؤمن إنو نفير أكبر من مجرد فريق مساهمين، وإنو كل زول آمن بالفكرة أو عبّر عن رغبته في المساهمة هو جزء من الحكاية.',
      [`عشان كدا، يسعدنا نديك فرصة ${g('تكون', 'تكوني')} من `, strong('أصدقاء بشير'), '؛ وهي مساحة بنحتفي فيها بالناس البشاركوا اهتمامنا بالفكرة وبدعموا رسالتنا، حتى لو ما كانت عندهم فرصة للانضمام للفريق حالياً.'],
      `لو ${g('حابب تكون', 'حابة تكوني')} جزء من أصدقاء بشير، ${g('وتوافق', 'وتوافقي')} على ظهور اسمك ضمن قائمة أصدقائنا على منصات المبادرة، ${g('تقدر تختار', 'تقدري تختاري')} الانضمام من خلال الرابط أدناه:`,
    ],
    button:  g('انضم إلى أصدقاء بشير', 'انضمي إلى أصدقاء بشير'),
    closing: `شكراً لأنك ${g('خصصت', 'خصصتي')} من وقتك ${g('وشاركتنا', 'وشاركتينا')} اهتمامك. ونتمنى إنو تتلاقى طرقنا في فرص جاية.`,
  };
}

/**
 * @param {{ name?: string; gender?: string; body?: string; friendsLink?: string }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function applicationRejectedTemplate({ name, gender, body, friendsLink }) {
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';
  const d = applicationRejectedDefaults({ gender });
  const link = friendsLink || appUrl('/join/status');

  return {
    subject: d.subject,
    ...emailLayout({
      title:     'بخصوص طلبك',
      preheader: 'شكراً لاهتمامك بالانضمام إلى نفير',
      blocks: [
        emailParagraph(greeting),
        ...bodyBlocks(body, d.body),
        emailButton({ href: link, label: d.button }),
        fallbackLink(link),
        emailParagraph(d.closing),
        emailParagraph([strong('نفير.. بالناس وللناس. 🌿')]),
        emailParagraph('مع خالص التقدير،', { muted: true }),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
