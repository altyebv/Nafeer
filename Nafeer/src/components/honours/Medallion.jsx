// ─── A medallion (docs/together.md C2) ────────────────────────────────────────
// One honour's picture in its frame (globals.css `.honour`): the art from
// public/honours/, the logo for founders. `lg` 96px on the profile, `md` 64px
// in dialogs, `sm` 28px beside words in lists. Seals from people carry the
// giver's first name on a band.

const SRC = { founder: '/logo.png' };
export const honourSrc = (art) => SRC[art] || `/honours/${art}.webp`;

const SIZE = { lg: 'size-24', md: 'size-16', sm: 'size-7' };

export function Medallion({ honour, size = 'lg', band = true }) {
  const small = size === 'sm';
  const cls = [
    'honour', SIZE[size] || SIZE.lg,
    honour.frame === 'service' && !small && 'honour-service',
    small && 'honour-small',
  ].filter(Boolean).join(' ');
  return (
    <span className={cls} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 512px webp from /public */}
      <img src={honourSrc(honour.art)} alt="" loading="lazy" decoding="async" />
      {band && !small && honour.frame === 'people' && honour.from && <span className="honour-band">{honour.from}</span>}
    </span>
  );
}
