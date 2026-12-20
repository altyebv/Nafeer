'use client';
import { useEffect, useState } from 'react';
import { Button, Card } from '@/components/ui';
import FollowYourLesson from '@/components/editor/guide/FollowYourLesson';
import { CARD_CHARS, SURFACES, WHY } from '@/lib/basheerRules';
import { recentLessons } from '@/lib/lessonReadiness';
import { useDataStore } from '@/store/dataStore';
import { useShallow } from 'zustand/react/shallow';

// ─── «كيف يستخدم بشير عملك» (docs/authoring-guide.md G5) ──────────────────────
// The whole guideline, a tab of «دليل المادة». Each «ليه؟» line's «اعرف أكثر»
// lands on its paragraph here (referenceAnchor). The lines themselves are the
// ones under the fields, from lib/basheerRules.js, so the two cannot disagree.

const SURFACE_RULES = {
  practice: 'كل سؤال يمكن التدرّب عليه.',
  exams: 'حين يُضاف إلى امتحان.',
  inline: 'نقطة تحقق في قسم: اختيار، صح وخطأ، ترتيب، توصيل، أو إكمال فراغ، وإجابتها مكتملة.',
  bridge: 'سؤال وزارة (اختيار أو صح وخطأ) مربوط بالدرس، وليس نقطة تحقق. الأحدث أولاً، وسؤال لكل جزء.',
  feed: 'اختيار أو صح وخطأ، مفعّل للمراجعة السريعة، ومربوط بمفهوم.',
};

function Section({ id, title, intro, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-3 scroll-mt-24">
      <h2 id={`${id}-title`} className="t-h2 text-fg-strong">{title}</h2>
      {intro && <p className="read t-body text-fg">{intro}</p>}
      {children}
    </section>
  );
}

function Rules({ rows }) {
  return (
    <Card>
      <dl className="flex flex-col gap-2.5">
        {rows.map(([name, text]) => (
          <div key={name} className="flex flex-col sm:flex-row gap-0.5 sm:gap-3">
            <dt className="t-label font-semibold text-fg-strong sm:w-40 shrink-0">{name}</dt>
            <dd className="t-label text-fg-muted leading-relaxed">{text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export default function BasheerReference() {
  const stores = useDataStore(useShallow((s) => ({
    lessons: s.lessons, sections: s.sections, blocks: s.blocks, questions: s.questions, feedItems: s.feedItems, concepts: s.concepts,
  })));
  const [walking, setWalking] = useState(false);
  const [recentId, setRecentId] = useState(null);
  useEffect(() => {
    setRecentId(recentLessons()[0]?.id ?? null);
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, []);

  const lesson = stores.lessons.find((l) => l.id === recentId);
  const sectionIds = new Set(stores.sections.filter((s) => s.lessonId === recentId).map((s) => s.id));

  return (
    <div className="flex flex-col gap-10">
      <Section id="concepts" title="1 · المفهوم يربط كل شيء"
        intro="تكتب درساً، لكن بشير يفكّر بالمفاهيم. القسم يشرح مفهوماً، والسؤال يختبره، والبطاقة تذكّر به. منها يعرف ما نسيه الطالب، ومتى يعيده له.">
        <Rules rows={[
          ['مفاهيم القسم', WHY['section.conceptIds']],
          ['مفهوم السؤال', WHY['question.conceptIds']],
          ['اسم المفهوم', WHY['concept.titleAr']],
          ['مفهوم بلا سؤال', 'يُشرح ولا يُختبر.'],
          ['مفهوم مكرّر', 'يراه التطبيق مفهومين، فتنقسم المراجعة بينهما.'],
        ]} />
      </Section>

      <Section id="questions" title="2 · السؤال الواحد في خمسة أماكن" intro="ما تكتبه مرة يظهر حيث تسمح حقوله.">
        <Rules rows={SURFACES.map((s) => [s.label, SURFACE_RULES[s.id]])} />
        <Rules rows={[
          ['المستوى المعرفي', WHY['question.cognitiveLevel']],
          ['الصعوبة', WHY['question.difficulty']],
          ['المصدر', WHY['question.source']],
          ['الشرح', WHY['question.explanation']],
          ['ملاحظة الخيار', WHY['question.optionNotes']],
          ['المراجعة السريعة', WHY['question.feedEligible']],
        ]} />
      </Section>

      <Section id="frame" title="3 · إطار الدرس" intro="ما يراه الطالب قبل المحتوى وبعده. اختياري للتحميل، لكنه ما يجعل الدرس درساً.">
        <Rules rows={[
          ['سؤال البداية', WHY['lesson.hook']],
          ['إجابته', WHY['lesson.hookAnswer']],
          ['ستتعلم في هذا الدرس', WHY['lesson.orientation']],
          ['جملة الخاتمة', WHY['lesson.forwardPull']],
          ['الوقت المقدّر', WHY['lesson.estimatedMinutes']],
          ['الأجزاء', WHY['section.partIndex']],
          ['الملخص', 'لا يظهر للطالب في بشير حالياً.'],
        ]} />
      </Section>

      <Section id="cards" title="4 · البطاقة في التغذية" intro="البطاقة لمفهوم واحد، وسطرها الأخير يسمّيه.">
        <Rules rows={[
          ['الدرس', WHY['feed.lessonId']],
          ['طول النص', WHY['feed.contentAr'].replace('320', String(CARD_CHARS))],
          ['مفهوم البطاقة', 'بلا مفهوم لا تصل البطاقة إلى الطالب. ولتعود مراجعةً بعد الدرس، اربط المفهوم بقسم.'],
        ]} />
      </Section>

      <Section id="before" title="5 · قبل الإرسال" intro="لوحة «جاهزية الدرس» ترتّب النواقص بما تكلّفه الطالب.">
        <Rules rows={[
          ['لن يُحمَّل على الهاتف', 'قيمة لا يعرفها التطبيق. تمنع المادة كلها من التحميل.'],
          ['لن يراه الطالب', 'مكتوب، لكن التطبيق لن يعرضه في مكانه.'],
          ['أذكى لو أضفت', 'يظهر، لكن التطبيق يختار ويشرح ويجدول أضعف.'],
        ]} />
      </Section>

      <Section id="assistant" title="6 · مع مساعدك"
        intro="الأيقونة بجانب أزرار الإضافة تكتب لك طلباً تنسخه إلى أي مساعد ذكي تستعمله، ثم تعود برده إلى نفير.">
        <Rules rows={[
          ['ما يُرسل', 'نص الدرس ومفاهيمه وأسئلته، وقائمة المراجعة وملاحظات القائد. لا أسماء ولا تعليقات ولا ما يخصك.'],
          ['لصق الرد', 'زر «الصق الرد»، أو Ctrl+V في أي مكان من الدرس. غير رد نفير يُلصق كالمعتاد.'],
          ['المسودات', 'تبقى في هذا المتصفح وحده حتى تضيفها أو تتجاهلها. لا شيء يُحفظ قبل أن تقبله.'],
          ['أنت المسؤول', 'المساعد يخطئ: راجع الإجابة الصحيحة والأرقام والأسماء قبل الإضافة.'],
        ]} />
      </Section>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <p className="t-label text-fg flex-1 min-w-0">رأيت كل هذا على هاتف؟</p>
          <Button variant="secondary" onClick={() => setWalking(true)}>تابع درسك عند الطالب</Button>
        </div>
      </Card>

      <FollowYourLesson open={walking} onClose={() => setWalking(false)} lesson={lesson}
        blocks={stores.blocks.filter((b) => sectionIds.has(b.sectionId))}
        questions={stores.questions.filter((q) => recentId && q.lessonId === recentId)}
        feedItems={stores.feedItems.filter((f) => recentId && f.lessonId === recentId)}
        concepts={stores.concepts} />
    </div>
  );
}
