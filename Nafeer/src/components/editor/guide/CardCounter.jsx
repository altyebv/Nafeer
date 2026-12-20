'use client';
import { cardLength } from '@/lib/basheerRules';
import { cx } from '@/components/ui';

// The feed card's length, in the corner of its box (docs/authoring-guide.md
// G5): «287 / 320», then the pages a longer card is split into. Put it inside
// a `relative` box around the textarea, which keeps room with `pb-7`.
export default function CardCounter({ text }) {
  const { over, label } = cardLength(text);
  return (
    <span aria-live="polite" className={cx('pointer-events-none absolute bottom-2.5 end-5 t-caption tabular-nums', over ? 'text-warn' : 'text-fg-subtle')}>
      <bdi dir={over ? 'rtl' : 'ltr'}>{label}</bdi>
    </span>
  );
}
