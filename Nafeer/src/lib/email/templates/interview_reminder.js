import { emailLayout, emailParagraph, emailButton, fallbackLink, strong } from './_layout';

/**
 * Interview reminder — scheduled at Resend when the interview invite goes out
 * and sent 48h after it was delivered, unless they answer first (then it is
 * cancelled; lib/linkClock.js). It names no date, so moving it to match
 * the delivery time never makes it wrong. Masculine unless gender is female.
 * Not editable: it is written once, at scheduling time.
 *
 * @param {{ name?: string; gender?: string; link: string }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function interviewReminderTemplate({ name, gender, link }) {
  const g = (m, f) => (gender === 'female' ? f : m);
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';

  return {
    subject: 'تذكير: المقابلة الكتابية لسه في انتظارك',
    ...emailLayout({
      title:     'تذكير بالمقابلة',
      preheader: 'فاضل حوالي يوم على موعد إكمال المقابلة',
      blocks: [
        emailParagraph(greeting),
        emailParagraph('حبينا نذكّرك بلطف إنو المقابلة الكتابية لسه في انتظارك، وفاضل حوالي يوم واحد (24 ساعة) على موعد إكمالها.'),
        emailParagraph(`لو ${g('بدأت', 'بدأتي')} فيها، إجاباتك محفوظة على جهازك ${g('وتقدر تكمل', 'وتقدري تكملي')} من حيث ${g('وقفت', 'وقفتي')}.`),
        emailParagraph(`ولو واجهتك أي مشكلة أو ${g('محتاج', 'محتاجة')} وقت إضافي، ${g('رد', 'ردي')} على الرسالة دي وبنشوف ${g('معاك', 'معاكي')}.`),
        emailButton({ href: link, label: g('أكمل المقابلة', 'أكملي المقابلة') }),
        fallbackLink(link),
        emailParagraph([strong('نفير.. بالناس وللناس. ❤️')]),
        emailParagraph('مع خالص التقدير،', { muted: true }),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
