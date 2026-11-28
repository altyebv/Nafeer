import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { OG_SIZE, avatarImage, renderSiteCard } from '@/lib/og/render';

// Real rendering, no mocks: the point is that Pango finds the bundled fonts
// and the card comes out at the size chats expect.
describe('Open Graph cards', () => {
  it('draws the site card as a small 1200×630 JPEG', async () => {
    const img = await renderSiteCard();
    const meta = await sharp(img).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([OG_SIZE.width, OG_SIZE.height]);
    expect(img.length).toBeLessThan(300 * 1024);   // WhatsApp drops bigger previews
  }, 20000);

  it('falls back to initials when there is no photo', async () => {
    const a = await avatarImage({ photo: null, initials: 'س ق', size: 112 });
    expect(a.width).toBe(124);
    const meta = await sharp(a.data).metadata();
    expect(meta.width).toBe(124);
  }, 20000);
});
