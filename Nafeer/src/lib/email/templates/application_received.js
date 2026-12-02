import { emailLayout, emailParagraph, emailButton, fallbackLink, strong } from './_layout';

/**
 * Application received — sent when someone applies. Review comes first: there
 * is no interview link here; the interview invite follows if the application
 * passes. It carries the status page link, the applicant's one lasting link.
 *
 * isResend: the short letter for «أرسل الرابط» on the status page (someone
 * lost their link) — the link and nothing else.
 *
 * Masculine unless the applicant said female (Contributor.gender). Not
 * editable: it is sent automatically.
 *
 * @param {{ name?: string; gender?: string; statusLink?: string; isResend?: boolean }} data
 * @returns {{ subject: string; html: string; text: string }}
 */
export function applicationReceivedTemplate({ name, gender, statusLink, isResend = false }) {
  const g = (m, f) => (gender === 'female' ? f : m);
  const greeting = name ? `مرحباً ${name}،` : 'مرحباً،';
  const link = statusLink ? [
    emailButton({ href: statusLink, label: g('تابع طلبك', 'تابعي طلبك') }),
    fallbackLink(statusLink),
  ] : [];
  const signOff = [
    emailParagraph([strong('نفير.. بالناس وللناس. 🌿')]),
    emailParagraph('مع خالص الود،', { muted: true }),
    emailParagraph('فريق نفير', { muted: true }),
  ];
  const notYou = emailParagraph('إذا لم تتقدّم بطلب إلى نفير، يمكنك تجاهل هذه الرسالة.', { muted: true });

  if (isResend) {
    return {
      subject: 'رابط طلبك في نفير',
      ...emailLayout({
        title:     'رابط طلبك',
        preheader: 'الرابط البتتابع منه طلبك',
        blocks: [
          emailParagraph(greeting),
          emailParagraph(`دا رابط طلبك في نفير، زي ما ${g('طلبت', 'طلبتي')}. منه ${g('تقدر تتابع', 'تقدري تتابعي')} وين وصل طلبك، وتلاقي خطوتك الجاية لو في.`),
          ...link,
          notYou,
          ...signOff,
        ],
      }),
    };
  }

  return {
    subject: 'وصلنا طلب انضمامك إلى نفير ❤️',
    ...emailLayout({
      title:     'وصلنا طلبك',
      preheader: 'حنراجع طلبك ونتواصل معاك بالخطوة الجاية',
      blocks: [
        emailParagraph(greeting),
        emailParagraph(`سعداء جداً باهتمامك بنفير ورغبتك في ${g('تكون', 'تكوني')} جزءاً من رحلتنا! ❤️`),
        emailParagraph(`بنأكد ${g('ليك', 'ليكي')} إنو طلب انضمامك وصلنا بنجاح، وبنشكرك على الوقت والمجهود ${g('الخصصتهم', 'الخصصتيهم')} عشان ${g('تشاركنا', 'تشاركينا')} رغبتك في المساهمة.`),
        emailParagraph([strong('شنو الحاصل بعد دا؟')]),
        emailParagraph(`حنراجع طلبك ونتعرف على إجاباتك واهتماماتك، وبعدها حنتواصل ${g('معاك', 'معاكي')} عبر البريد الإلكتروني لإبلاغك بالخطوة الجاية.`),
        emailParagraph(`${g('ما محتاج تعمل', 'ما محتاجة تعملي')} أي حاجة إضافية في الوقت الحالي، بس ${g('خليك متابع', 'خليكي متابعة')} لبريدك عشان ما تفوتك رسائلنا.`),
        ...(statusLink ? [emailParagraph(`وفي أي وقت، ${g('تقدر تتابع', 'تقدري تتابعي')} طلبك من الرابط دا — ${g('احتفظ', 'احتفظي')} بيهو:`)] : []),
        ...link,
        emailParagraph('وخلال فترة الانتظار، حابين نشاركك حاجة: نفير ما مجرد مبادرة بتبحث عن مساهمين، بل مساحة بتجمع الناس البآمنوا إنو التعليم والعمل الجماعي ممكن يصنعوا فرقاً حقيقياً.'),
        emailParagraph(`وسعداء إنك ${g('اخترت تكون', 'اخترتي تكوني')} جزءاً من البداية دي.`),
        ...signOff,
        notYou,
      ],
    }),
  };
}
