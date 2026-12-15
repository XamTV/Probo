import { formatSize } from './format';

/** Intl separates the number from its unit with a narrow no-break space. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

describe('formatSize', () => {
  it('prints sizes in the active locale', () => {
    expect(plain(formatSize(34.2 * 1024 * 1024, 'fr'))).toBe('34,2 Mo');
    expect(plain(formatSize(34.2 * 1024 * 1024, 'en'))).toBe('34.2 MB');
  });

  it('uses binary multiples, like the server ceilings', () => {
    // INGESTION_MAX_ARCHIVE_SIZE_MB=3072 is announced as 3 GB, not 3.2.
    expect(plain(formatSize(3072 * 1024 * 1024, 'en'))).toBe('3 GB');
    expect(plain(formatSize(20 * 1024 * 1024, 'fr'))).toBe('20 Mo');
  });

  it('keeps small entries in kilobytes', () => {
    expect(plain(formatSize(88 * 1024, 'en'))).toBe('88 kB');
  });

  it('prints an entry under a kilobyte in bytes, not as "0 ko"', () => {
    // A cron line slipped in with a "../" path weighs a few dozen bytes.
    expect(plain(formatSize(18, 'fr'))).toBe('18 o');
  });
});
