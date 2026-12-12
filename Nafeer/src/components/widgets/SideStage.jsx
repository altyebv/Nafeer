'use client';
import { useState } from 'react';
import { Button, Segmented } from '@/components/ui';
import { useWidgetStore } from '@/store/widgetStore';
import WidgetStage from '@/components/widgets/WidgetStage';

// The lesson editor's side column while a widget block is open (C5): the
// widget itself, live, with the theme and «من البداية». Closing the block
// gives the column back to the phone or readiness.
export default function SideStage() {
  const stage = useWidgetStore((s) => s.stage);
  const [dark, setDark] = useState(false);
  const [again, setAgain] = useState(0);
  if (!stage) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="t-label text-fg-strong truncate">{stage.title}</span>
        <Button size="sm" variant="ghost" onClick={() => setAgain((n) => n + 1)}>من البداية</Button>
      </div>
      <Segmented size="sm" label="السمة" value={dark ? 'dark' : 'light'} onChange={(v) => setDark(v === 'dark')}
        items={[{ id: 'light', label: 'فاتح' }, { id: 'dark', label: 'داكن' }]} />
      <WidgetStage source={stage.source} params={stage.params} dark={dark} reloadKey={again} title={stage.title}
        frameClassName="h-[calc(100dvh-22rem)] min-h-[24rem]" />
      <span className="t-caption text-fg-subtle">تعمل من ملفاتها كما في التطبيق، بلا شبكة. يتبع ما تغيّره في العنصر.</span>
    </div>
  );
}
