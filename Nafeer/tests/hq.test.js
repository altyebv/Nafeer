import { describe, it, expect } from 'vitest';
import { cleanHqLink } from '@/lib/hq';
import { isHqNewcomer } from '@/components/together/HqCard';

describe('«نفير HQ» link', () => {
  it('keeps a WhatsApp group invite, clears on empty, refuses anything else', () => {
    expect(cleanHqLink(' https://chat.whatsapp.com/AbCdEfGhIjKlMnOp ')).toBe('https://chat.whatsapp.com/AbCdEfGhIjKlMnOp');
    expect(cleanHqLink('https://chat.whatsapp.com/AbCdEfGhIjKlMnOp?mode=r_c')).toBe('https://chat.whatsapp.com/AbCdEfGhIjKlMnOp');
    expect(cleanHqLink('')).toBe('');
    expect(cleanHqLink('https://evil.example/chat.whatsapp.com/x')).toBeNull();
    expect(cleanHqLink('http://chat.whatsapp.com/AbCdEfGhIjKlMnOp')).toBeNull();
    expect(cleanHqLink('javascript:alert(1)')).toBeNull();
  });

  it('is a card for the first two weeks, then a line', () => {
    const now = Date.parse('2026-12-17T12:00:00Z');
    expect(isHqNewcomer(new Date(now - 3 * 86_400_000), now)).toBe(true);
    expect(isHqNewcomer(new Date(now - 20 * 86_400_000), now)).toBe(false);
    expect(isHqNewcomer(null, now)).toBe(false);
  });
});
