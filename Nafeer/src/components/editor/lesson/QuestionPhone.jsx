'use client';
import { Target, Dumbbell } from 'lucide-react';
import QuestionTryout from '@/components/editor/quizbank/QuestionTryout';

// ─── QuestionPhone (UI pass, canvas «Lesson · questions») ────────────────────
// The side column's phone on the lesson's questions step: the question the
// writer picked, as the student meets it — a checkpoint inside the lesson, or
// a practice question in a practice session — and it can be answered (the
// quiz bank's «جرّبه كطالب», nothing saved). Same frame as LessonPhone.

export default function QuestionPhone({ lesson, question, height = 'min(720px, 80dvh)' }) {
  const checkpoint = !!question?.isCheckpoint;
  return (
    <div
      className="relative flex flex-col overflow-hidden"
      style={{
        width: 'min(340px, calc(100vw - 2rem))',
        height,
        background: '#0e0c09',
        borderRadius: 'clamp(16px, 8vw, 40px)',
        border: '3px solid #2a2520',
        boxShadow: '0 0 0 1px #1a1713, 0 40px 80px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.04)',
      }}
    >
      <div className="flex items-center justify-between px-6 pt-4 pb-1 shrink-0">
        <span className="text-[11px] text-white/60 font-mono">10:35</span>
        <div className="w-20 h-5 rounded-full bg-black absolute top-2 left-1/2 -translate-x-1/2" />
        <span className="w-10" />
      </div>
      <div className="flex items-center gap-2 px-4 py-3 shrink-0 border-b" style={{ borderColor: '#1a1713' }}>
        <span className="text-white/60 text-sm" aria-hidden="true">←</span>
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-semibold truncate">{checkpoint ? lesson?.title : 'جلسة تدريب'}</p>
          <p className="text-white/40 text-[10px] truncate">{checkpoint ? 'داخل الدرس' : lesson?.title}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none px-4 py-4">
        {question ? (
          <div className="flex flex-col gap-3">
            <span className="inline-flex items-center gap-1.5 t-caption" style={{ color: checkpoint ? '#60a5fa' : '#d4891e' }}>
              {checkpoint ? <Target size={12} aria-hidden="true" /> : <Dumbbell size={12} aria-hidden="true" />}
              {checkpoint ? 'نقطة تحقق' : 'سؤال تدريب'}
            </span>
            <QuestionTryout key={question.id} question={question} />
          </div>
        ) : (
          <p className="pt-16 text-center t-label text-white/40">اختر سؤالاً من القائمة لتراه هنا.</p>
        )}
      </div>
    </div>
  );
}
