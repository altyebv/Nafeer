import { describe, expect, it } from 'vitest';
import { Contributor } from '@/lib/models/Contributor';

describe('contributor usernames', () => {
  it('accepts Arabic-script letters outside the basic Arabic block', () => {
    const contributor = new Contributor({
      name: 'Contributor',
      email: 'contributor@example.com',
      username: 'ݣلال',
    });

    expect(contributor.validateSync()?.errors.username).toBeUndefined();
  });
});
