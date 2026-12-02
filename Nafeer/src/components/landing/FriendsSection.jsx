'use client';
import { useEffect, useRef, useState } from 'react';
import { Eyebrow } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { useMotion, reveal } from '@/lib/gsap';
import { LandingSection } from './Section';

// ─── «أصدقاء بشير» ────────────────────────────────────────────────────────────
// People who believed in the idea and wanted to help, though they didn't join
// the team this time. They opted in from their status page (the rejection mail
// invites them) and agreed to be listed here. Shown only when the owner turns
// it on in site settings; /api/friends returns nothing while it is off.

export default function FriendsSection() {
  const ref = useRef(null);
  const [friends, setFriends] = useState(null);

  useEffect(() => {
    fetch('/api/friends')
      .then((r) => r.json())
      .then((d) => setFriends(d.visible ? d.friends || [] : []))
      .catch(() => setFriends([]));
  }, []);

  useMotion(ref, () => {
    reveal('.friends-header', { y: 30, duration: 0.8 });
    reveal('.friend-name', { trigger: '.friends-wall', y: 12, stagger: 0.02, duration: 0.5 });
  }, [friends]);

  if (!friends?.length) return null;

  return (
    <LandingSection ref={ref} id="friends" tone="sunken">
      <div className="friends-header mb-10 text-center">
        <Eyebrow as="p" className="mb-3">أصدقاء بشير</Eyebrow>
        <h2 className="text-3xl sm:text-4xl font-arabic font-bold mb-4 text-fg-strong">جزء من الحكاية</h2>
        <p className="read t-body sm:text-lg leading-loose max-w-xl mx-auto text-fg-muted">
          بشير يُبنى بأيدٍ أكثر من فريق المساهمين. هؤلاء آمنوا بالفكرة وعبّروا عن رغبتهم في المساهمة،
          ونحتفي بهم هنا — <span className="text-fg-accent">بالناس وللناس.</span>
        </p>
        <p className="t-caption text-fg-subtle mt-3"><span className="t-num">{formatNumber(friends.length)}</span> صديق</p>
      </div>

      <ul className="friends-wall flex flex-wrap justify-center gap-2.5">
        {friends.map((f, i) => (
          <li key={i} className="friend-name px-4 py-2 rounded-chip bg-raised border border-line t-label text-fg-strong">
            {f.name}
          </li>
        ))}
      </ul>
    </LandingSection>
  );
}
