'use client';
import { MessageSquareText } from 'lucide-react';
import { cx } from '@/components/ui';
import { useGuide } from '@/components/editor/guide/useGuide';
import { placeKey, useAssistantStore } from '@/store/assistantStore';

// ─── The segment on an add button ─────────────────────────────────────────────
// «اكتبها مع مساعدك»: one icon beside the button that adds by hand, in its four
// places (canvas «Authoring help», compact boards). A dot means a copied
// request is still waiting for its reply. Only with the authoring guide on.

export default function AssistantButton({ lessonId, place, target, label = 'اكتبها مع مساعدك', className }) {
  const { on } = useGuide();
  const waiting = useAssistantStore((s) => !!s.pending[lessonId]?.[placeKey(place, target)]);
  const open = useAssistantStore((s) => s.openPanel);
  if (!on) return null;
  return (
    <button type="button" title={waiting ? `${label} · طلب ينتظر رده` : label} aria-label={label}
      onClick={() => open(lessonId, place, target)}
      className={cx('relative w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-control border border-line-strong text-fg-accent hover:bg-hover touch-target', className)}>
      <MessageSquareText size={16} strokeWidth={1.8} aria-hidden="true" />
      {waiting && <span aria-hidden="true" className="absolute top-1 end-1 w-[7px] h-[7px] rounded-full bg-accent" />}
    </button>
  );
}
