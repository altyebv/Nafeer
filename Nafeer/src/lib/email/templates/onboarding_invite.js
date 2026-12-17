import { emailLayout, emailHeading, emailParagraph, emailButton, fallbackLink, strong, bodyBlocks } from './_layout';
import { ONBOARDING_PERIOD } from '../../applicationWindows';

/**
 * Onboarding invite — two senders, two letters:
 *   approved applicant  the acceptance: welcome, what Nafeer is, what comes
 *                       next, and the link to finish joining. Masculine
 *                       unless the applicant said female (Contributor.gender).
 *   direct invite       the owner invites someone who never applied
 *                       (isDirectInvite) — a short invitation.
 * The deadline counts from delivery (lib/linkClock.js) and, like the link and
 * the closing, sits outside the editable body.
 *
 * @param {{ gender?: string; isDirectInvite?: boolean; expiresIn?: string }} data
 */
export function onboardingInviteDefaults({ gender, isDirectInvite = false, expiresIn, invitedBy, skills } = {}) {
  const g = (m, f) => (gender === 'female' ? f : m);
  if (isDirectInvite) {
    // A lead's specialist invite names who asked and for what (docs/together.md C4).
    // «دعوة من …» needs no verb, so the inviter's gender never has to be guessed.
    const who = invitedBy ? `دعوة من ${invitedBy}` : 'ندعوك';
    const what = skills
      ? `للانضمام إلى نفير في ${skills}: لا مادة لك، بل تساعد كل الفرق مما يُطلب على اللوحة، ويُذكر اسمك على الدرس الذي ساعدت فيه.`
      : 'للانضمام كمساهم في منصة نفير التعليمية والمشاركة في بناء مستقبل التعليم العربي.';
    return {
      subject: invitedBy ? `دعوة من ${invitedBy} إلى نفير` : 'دعوة للانضمام إلى منصة نفير',
      body: [
        `${who} ${what}`,
        ['انقر على الزر أدناه لإعداد حسابك. الرابط صالح لمدة ', strong(expiresIn || ONBOARDING_PERIOD), ' من استلام الرسالة.'],
      ],
    };
  }
  return {
    subject: 'طلب انضمامك إلى نفير: تم القبول ❤️',
    body: [
      `عندنا ${g('ليك', 'ليكي')} خبر جميل! ❤️`,
      `بعد مراجعة طلبك والتعرف عليك خلال مراحل الاختيار، يسعدنا نبلغك إنك ${g('اتقبلت', 'اتقبلتي')} للانضمام إلى فريق مساهمي نفير!`,
      `بنرحب ${g('بيك', 'بيكي')} بكل حفاوة، وسعداء إنك ${g('اخترت تكون', 'اخترتي تكوني')} جزءاً من الرحلة دي، ${g('وتشاركنا', 'وتشاركينا')} الرغبة في إحداث أثر حقيقي في مجال التعليم.`,
      'لكن قبل أي حاجة، حابين نشاركك فكرة مهمة:',
      'نفير ما مجرد فريق بيجمع أشخاص عندهم مهارات مختلفة؛ نفير مساحة للعمل الجماعي، وتبادل المعرفة، والإيمان بإنو كل زول ممكن يساهم في صناعة تغيير حقيقي، مهما كان حجم مساهمته.',
      [strong('شنو الخطوة الجاية؟')],
      `حنبدأ ${g('معاك', 'معاكي')} مرحلة التهيئة والانضمام للفريق، واللي حنتعرف فيها على آلية العمل، والأدوات المستخدمة، وطبيعة المساهمة والمسؤوليات المرتبطة بدورك.`,
    ],
    button:   g('استكمل الانضمام', 'استكملي الانضمام'),
    deadline: (period) => `نتمنى منك إكمال خطوات الانضمام خلال ${period} من استلام الرسالة، عشان نقدر نجهز حسابك ونرتب بداية مساهمتك مع الفريق.`,
    closing: [
      `وأخيراً، حابين نقول ${g('ليك', 'ليكي')} إنو وجودك معانا ما مجرد إضافة للفريق، بل خطوة جديدة في طريق بنحاول نمشيهو مع بعض.`,
      `أهلاً ${g('بيك', 'بيكي')} في نفير، ونتمنى تكون بداية رحلة مليانة تعلّم، تعاون، وإنجازات نفتخر بيها كلنا.`,
    ],
  };
}

/**
 * @param {{ name?: string; gender?: string; link: string; expiresIn?: string; body?: string; isDirectInvite?: boolean }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function onboardingInviteTemplate({ name, gender, link, expiresIn, body, isDirectInvite, invitedBy, skills }) {
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';
  const d = onboardingInviteDefaults({ gender, isDirectInvite, expiresIn, invitedBy, skills });

  if (isDirectInvite) {
    return {
      subject: d.subject,
      ...emailLayout({
        title:     'دعوة المساهم',
        preheader: 'مرحباً بك في نفير — أكمل إعداد حسابك',
        blocks: [
          emailHeading('أهلاً بك في نفير 🎉'),
          emailParagraph(greeting),
          ...bodyBlocks(body, d.body),
          emailButton({ href: link, label: 'إعداد الحساب' }),
          emailParagraph('إذا كان لديك أي استفسار، يكفي أن ترد على هذه الرسالة.', { muted: true }),
          fallbackLink(link),
        ],
      }),
    };
  }

  return {
    subject: d.subject,
    ...emailLayout({
      title:     'أهلاً بك في نفير',
      preheader: gender === 'female' ? 'عندنا ليكي خبر جميل!' : 'عندنا ليك خبر جميل!',
      blocks: [
        emailParagraph(greeting),
        ...bodyBlocks(body, d.body),
        emailParagraph(['📌 ', strong('لبداية رحلتك معانا:')]),
        emailButton({ href: link, label: d.button }),
        fallbackLink(link),
        emailParagraph(d.deadline(expiresIn || ONBOARDING_PERIOD)),
        ...d.closing.map((p) => emailParagraph(p)),
        emailParagraph([strong('نفير.. بالناس وللناس. ❤️🌿')]),
        emailParagraph('بكل الود،', { muted: true }),
        emailParagraph('فريق نفير', { muted: true }),
      ],
    }),
  };
}
