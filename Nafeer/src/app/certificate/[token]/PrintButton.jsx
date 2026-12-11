'use client';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui';

// The certificate's «اطبع», hidden on paper.
export default function PrintButton() {
  return (
    <span className="print:hidden">
      <Button size="sm" icon={Printer} onClick={() => window.print()}>اطبع</Button>
    </span>
  );
}
